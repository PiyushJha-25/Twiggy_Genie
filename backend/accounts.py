from decimal import Decimal
from functools import lru_cache
import unicodedata
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID

from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, HTTPException
from pydantic import (
    BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, SecretStr, StringConstraints,
    field_validator, model_validator,
)
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from identity import DB, Principal, issue, passwords, unauthorized
from database import settings
from models import ALLERGENS, DIETS, Address, Cart, CartItem, Profile, ProfileAllergen, Restaurant, User, normalize_allergens

router = APIRouter(prefix="/api")
Diet = Literal[*DIETS]


def canonical_label(label):
    if not isinstance(label, str):
        raise ValueError("Expected a catalogue allergen")
    return normalize_allergens([label])[0]


Allergen = Annotated[Literal[*ALLERGENS], BeforeValidator(canonical_label)]
City = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Budget = Annotated[Decimal, Field(gt=0, max_digits=9, decimal_places=2)]


def valid_name(value: str) -> str:
    name = " ".join(value.split())
    if not 2 <= len(name) <= 100 or not any(unicodedata.category(char).startswith("L") for char in name):
        raise ValueError("Enter a name with 2–100 characters and at least one letter")
    return name


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("budget", mode="before", check_fields=False)
    @classmethod
    def numeric_budget(cls, value):
        if type(value) not in (float, int):
            raise ValueError("Use a numeric rupee amount")
        return value

    @field_validator("allergens", check_fields=False)
    @classmethod
    def unique_labels(cls, labels):
        return sorted(set(labels))


class Preferences(Input):
    diet: Diet
    allergens: list[Allergen] = Field(max_length=len(ALLERGENS))
    city: City
    budget: Budget


class ProfileEdit(Input):
    confirm_cart: bool = False
    latitude: float | None = Field(default=None, ge=-90, le=90, strict=True)
    longitude: float | None = Field(default=None, ge=-180, le=180, strict=True)
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)] | None = None
    city: City | None = None
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)] | None = None
    diet: Diet | None = None
    allergens: list[Allergen] | None = Field(default=None, max_length=len(ALLERGENS))
    budget: Budget | None = None
    spice_level: int | None = Field(default=None, strict=True, ge=0, le=5)
    language: str | None = Field(default=None, pattern=r"^[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8}){0,2}$")

    @field_validator("full_name")
    @classmethod
    def name_rules(cls, value):
        return valid_name(value) if value is not None else value

    @model_validator(mode="after")
    def validate_changes(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Supply both delivery coordinates")
        if not self.model_fields_set or any(getattr(self, k) is None for k in self.model_fields_set):
            raise ValueError("Supply at least one non-null field")
        return self


class Credentials(Input):
    email: EmailStr
    password: SecretStr = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def canonical(cls, value):
        return value.lower()


class SignupCredentials(Credentials):
    full_name: str | None = None

    @field_validator("full_name")
    @classmethod
    def name_rules(cls, value):
        return valid_name(value) if value is not None else value

    @field_validator("password")
    @classmethod
    def strong_password(cls, value):
        raw = value.get_secret_value()
        if not (any(char.isupper() for char in raw) and any(char.islower() for char in raw)
                and any(char.isdigit() for char in raw) and any(not char.isalnum() for char in raw)):
            raise ValueError("Password needs uppercase, lowercase, number and special character")
        return value


class Token(BaseModel):
    token: str


class Identity(BaseModel):
    id: UUID
    email: str | None
    is_evaluation: bool


class ProfileView(BaseModel):
    latitude: float | None
    longitude: float | None
    full_name: str | None
    city: str | None
    address: str | None
    diet: Diet | None
    allergens: list[Allergen]
    budget: float | None
    spice_level: int | None
    language: str
    version: int


class AddressInput(Input):
    label: Literal["Home", "Work", "Other"]
    city: City
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    confirm_cart: bool = False


class AddressSelect(Input):
    confirm_cart: bool = False


class AddressView(BaseModel):
    id: UUID
    label: str
    city: str
    address: str | None
    selected: bool


def address_view(row: Address) -> AddressView:
    return AddressView(id=row.id, label=row.label, city=row.city,
                       address=row.delivery_address, selected=row.is_default)


def owned_address(db: DB, owner: UUID, address_id: UUID) -> Address:
    row = db.scalar(select(Address).where(Address.id == address_id, Address.user_id == owner))
    if row is None:
        raise HTTPException(404, "Address not found")
    return row


def supported_city(db: DB, city: str) -> None:
    if db.scalar(select(Restaurant.city).filter_by(city=city).limit(1)) is None:
        raise HTTPException(422, "Choose a city in the official catalogue")


def city_cart_guard(db: DB, owner: UUID, city: str, confirm: bool) -> None:
    current = db.scalar(select(Address).where(Address.user_id == owner, Address.is_default.is_(True)))
    if current and current.city != city and not confirm:
        has_items = db.scalar(select(CartItem.dish_id).join(Cart, Cart.id == CartItem.cart_id)
                              .where(Cart.user_id == owner).limit(1))
        if has_items:
            raise HTTPException(409, "Confirm the city change. Your existing cart will stay intact but may need editing.")


def update_preferences(db, profile, changes):
    address = db.scalar(select(Address).where(
        Address.user_id == profile.user_id, Address.is_default.is_(True)
    ))
    if "city" in changes:
        city = db.scalar(select(Restaurant.city).filter_by(city=changes["city"]).limit(1))
        if not city:
            raise HTTPException(422, "Choose a city in the official catalogue")
        if address is None:
            address = Address(user_id=profile.user_id, city=city)
            db.add(address)
        elif address.city != city:
            address.city = city
            address.delivery_address = None
    if address and ("address" in changes or address.delivery_address is None and "city" in changes):
        address.latitude = address.longitude = None
    if "latitude" in changes:
        if not address:
            raise HTTPException(422, "Supply a delivery city")
        address.latitude = changes["latitude"]
        address.longitude = changes["longitude"]
    if "address" in changes:
        if not address:
            raise HTTPException(422, "Supply a delivery city")
        address.delivery_address = changes["address"]
    if "budget" in changes:
        profile.budget_paise = int(changes["budget"] * 100)
    if "allergens" in changes:
        profile.exclusions = [ProfileAllergen(label=a) for a in changes["allergens"]]
    for key in ("diet", "full_name", "language", "spice_level"):
        if key in changes:
            setattr(profile, key, changes[key])
    return address


def view(profile, address):
    return ProfileView(
        latitude=address.latitude if address else None, longitude=address.longitude if address else None,
        full_name=profile.full_name, city=address.city if address else None,
        address=address.delivery_address if address else None, diet=profile.diet,
        allergens=sorted(a.label for a in profile.exclusions),
        budget=profile.budget_paise / 100 if profile.budget_paise else None,
        spice_level=profile.spice_level, language=profile.language, version=profile.version,
    )


def create_identity(db, user, preferences=None, full_name=None):
    user.profile = Profile(full_name=full_name)
    db.add(user)
    try:
        db.flush()
        if preferences:
            update_preferences(db, user.profile, preferences.model_dump())
        token = issue(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        if not user.is_evaluation and db.scalar(select(User.id).filter_by(email=user.email)):
            raise HTTPException(409, "Email already registered") from None
        raise
    return Token(token=token)


@router.post("/auth/signup", status_code=201)
def signup(body: SignupCredentials, db: DB) -> Token:
    hashed = passwords.hash(body.password.get_secret_value())
    return create_identity(db, User(email=body.email, password_hash=hashed, is_evaluation=False),
                           full_name=body.full_name)


@lru_cache(maxsize=1)
def unknown_user_hash():
    # Keep the Argon2 verification cost for missing accounts, too.
    return passwords.hash(token_urlsafe(32))


@router.post("/auth/login")
def login(body: Credentials, db: DB) -> Token:
    user = db.scalar(select(User).filter_by(email=body.email, is_evaluation=False))
    digest = user.password_hash if user else unknown_user_hash()
    try:
        passwords.verify(digest, body.password.get_secret_value())
    except (InvalidHashError, VerificationError):
        raise unauthorized() from None
    if not user:
        raise unauthorized()
    return Token(token=issue(user))


@router.get("/auth/me")
def me(user: Principal) -> Identity:
    return Identity(id=user.id, email=user.email, is_evaluation=user.is_evaluation)


@router.post("/profile/assistant")
def assistant_access(body: Credentials, user: Principal, db: DB):
    """Issue one profile-bound MCP credential only after password re-entry."""
    if user.is_evaluation or body.email != user.email:
        raise HTTPException(403, "Check your account credentials.")
    try:
        passwords.verify(user.password_hash, body.password.get_secret_value())
    except (InvalidHashError, VerificationError):
        raise HTTPException(403, "Check your password.") from None
    profile = db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update())
    return {"access": issue(user, mcp_version=profile.version), "minutes": settings.jwt_ttl_minutes}


@router.delete("/profile/assistant")
def revoke_assistants(user: Principal, db: DB):
    profile = db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update())
    profile.version += 1
    db.commit()
    return {"revoked": True}


@router.get("/profile")
def get_profile(user: Principal, db: DB) -> ProfileView:
    address = db.scalar(select(Address).filter_by(user_id=user.id, is_default=True))
    return view(user.profile, address)


@router.patch("/profile")
def patch_profile(body: ProfileEdit, user: Principal, db: DB) -> ProfileView:
    profile = db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update())
    if body.city is not None:
        city_cart_guard(db, user.id, body.city, body.confirm_cart)
    address = update_preferences(db, profile, body.model_dump(exclude_unset=True))
    profile.version += 1
    db.flush()
    result = view(profile, address)
    db.commit()
    return result


@router.get("/addresses")
def list_addresses(user: Principal, db: DB) -> list[AddressView]:
    rows = db.scalars(select(Address).where(Address.user_id == user.id)
                      .order_by(Address.created_at, Address.id)).all()
    return [address_view(row) for row in rows]


@router.post("/addresses", status_code=201)
def add_address(body: AddressInput, user: Principal, db: DB) -> AddressView:
    supported_city(db, body.city)
    first = db.scalar(select(Address.id).where(Address.user_id == user.id).limit(1)) is None
    row = Address(user_id=user.id, city=body.city, label=body.label,
                  delivery_address=body.address, is_default=first)
    db.add(row)
    if first:
        db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update()).version += 1
    db.commit()
    db.refresh(row)
    return address_view(row)


@router.patch("/addresses/{address_id}")
def edit_address(address_id: UUID, body: AddressInput, user: Principal, db: DB) -> AddressView:
    row = owned_address(db, user.id, address_id)
    supported_city(db, body.city)
    if row.is_default:
        city_cart_guard(db, user.id, body.city, body.confirm_cart)
    row.label, row.city, row.delivery_address = body.label, body.city, body.address
    row.latitude = row.longitude = None
    if row.is_default:
        db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update()).version += 1
    db.commit()
    return address_view(row)


@router.post("/addresses/{address_id}/select")
def select_address(address_id: UUID, body: AddressSelect, user: Principal, db: DB) -> AddressView:
    profile = db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update())
    row = owned_address(db, user.id, address_id)
    if row.is_default:
        return address_view(row)
    city_cart_guard(db, user.id, row.city, body.confirm_cart)
    old = db.scalar(select(Address).where(Address.user_id == user.id, Address.is_default.is_(True)))
    if old:
        old.is_default = False
        db.flush()
    row.is_default = True
    profile.version += 1
    db.commit()
    return address_view(row)


@router.delete("/addresses/{address_id}")
def delete_address(address_id: UUID, user: Principal, db: DB) -> dict:
    profile = db.scalar(select(Profile).filter_by(user_id=user.id).with_for_update())
    row = owned_address(db, user.id, address_id)
    was_default = row.is_default
    if was_default:
        replacement = db.scalar(select(Address).where(Address.user_id == user.id, Address.id != address_id)
                                .order_by(Address.created_at, Address.id).limit(1))
        city_cart_guard(db, user.id, replacement.city if replacement else "", False)
    db.delete(row)
    db.flush()
    if was_default:
        if replacement:
            replacement.is_default = True
        profile.version += 1
    db.commit()
    return {"deleted": True}


@router.post("/eval/token")
def evaluation(body: Preferences, db: DB) -> Token:
    return create_identity(db, User(is_evaluation=True), body)
