from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from models import DIETS, STATUSES, normalize_allergens

Diet = Literal[*DIETS]
Status = Literal[*STATUSES]
DishId = Annotated[str, Field(pattern=r"^D[0-9]{4}$")]
RestaurantId = Annotated[str, Field(pattern=r"^R[0-9]{3}$")]
QueryText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=50)]
Money = Annotated[int, Field(strict=True, gt=0, le=999999999)]
Secret = Annotated[str, Field(min_length=1, max_length=1024)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Restrictions(Input):
    diet: Diet | None = None
    allergens: list[str] = Field(default_factory=list, max_length=16)
    budget_paise: Money | None = None

    @field_validator("allergens")
    @classmethod
    def labels(cls, labels):
        return normalize_allergens(labels)


class Filters(Input):
    dish_name: QueryText | None = None
    diet: Diet | None = None
    allergens: list[str] = Field(default_factory=list, max_length=16)
    min_price_paise: int = Field(0, ge=0)
    max_price_paise: int | None = Field(None, ge=0)
    min_rating: float = Field(0, ge=0, le=5)
    min_dish_rating: float = Field(0, ge=0, le=5)
    spice_level: int | None = Field(None, ge=0, le=5)
    min_spice_level: int | None = Field(None, ge=0, le=5)
    jain_friendly: bool | None = None
    max_prep_minutes: int | None = Field(None, ge=1)
    max_eta_minutes: int | None = Field(None, ge=1)
    is_open: bool | None = True
    pure_veg: bool = False
    include_incompatible: bool = False
    offset: int = Field(0, ge=0)
    limit: int = Field(20, ge=1, le=100)
    sort: Literal["relevance", "rating", "price", "price_desc", "eta", "name"] = "relevance"

    @model_validator(mode="after")
    def bounds(self):
        if self.max_price_paise is not None and self.min_price_paise > self.max_price_paise:
            raise ValueError("Invalid price interval")
        self.allergens = Restrictions(allergens=self.allergens).allergens
        return self


class Search(Filters):
    city: QueryText | None = None
    restaurant_name: QueryText | None = None
    cuisine: QueryText | None = None


class ExploreSearch(Search):
    q: QueryText | None = None


class Menu(Filters):
    is_open: bool | None = None


class Edit(Restrictions):
    cart_version: int | None = Field(None, strict=True, ge=1)
    budget_approval: Secret | None = None
    approve_switch: bool = Field(False, strict=True)


class Add(Edit):
    dish_id: DishId
    quantity: Quantity = 1


class Change(Restrictions):
    quantity: Quantity
    budget_approval: Secret | None = None
    cart_version: int | None = Field(None, strict=True, ge=1)


class Replace(Add):
    old_dish_id: DishId


class CartOperation(Add):
    profile_version: int | None = Field(None, strict=True, ge=1)
    action: Literal["add", "set", "remove", "replace"] = "add"
    old_dish_id: DishId | None = None

    @model_validator(mode="after")
    def check_edit(self):
        if (self.action == "replace") != bool(self.old_dish_id):
            raise ValueError("Supply old_dish_id only for replacement.")
        if self.action == "remove" and self.quantity != 1:
            raise ValueError("Remove deletes one entire line.")
        return self


class Place(Input):
    confirmation_id: UUID | None = None
    challenge_id: Secret | None = None
    idempotency_key: str | None = Field(None, pattern=r"^[a-zA-Z0-9_-]{1,96}$")


class ETA(BaseModel):
    prep_minutes: int
    travel_minutes: int
    minutes: int
    distance_km: float
    basis: Literal["saved_coordinates", "city_centre"]
    estimated: bool = True


class RestaurantInfo(BaseModel):
    id: str
    name: str
    cuisine: str
    city: str
    rating: float
    price_band: int
    is_open: bool
    open_hours: str


class DishInfo(BaseModel):
    inferred_allergens: list[str]
    within_budget: bool | None
    dish_id: str
    name: str
    price_paise: int
    rating: float
    spice_level: int
    veg_type: str
    jain_friendly: bool
    listed_allergens: list[str]
    conflicts: list[str]
    compatible: bool
    available: bool
    eligible: bool
    eta: ETA


class Match(RestaurantInfo):
    matching_dishes: list[DishInfo]


class Results(BaseModel):
    restaurants: list[Match]
    total: int
    matched_dishes: int = 0
    reason: str | None = None


class ExploreResults(Results):
    matched_restaurants: int = 0
    suggestions: list[str] = Field(default_factory=list)
    alternatives: list[str] = Field(default_factory=list)


class MenuView(BaseModel):
    restaurant: RestaurantInfo
    dishes: list[DishInfo]
    total: int
    reason: str | None = None


class Line(DishInfo):
    quantity: int
    subtotal_paise: int


class Destination(BaseModel):
    city: str
    address: str | None
    latitude: float | None
    longitude: float | None


class CartView(BaseModel):
    effective_diet: Diet | None
    excluded_allergens: list[str]
    cart_id: UUID
    version: int
    profile_version: int
    restaurant_id: str | None
    items: list[Line]
    total_paise: int
    budget_paise: int | None
    remaining_paise: int | None
    usage_percent: float | None
    eta: ETA | None
    destination: Destination | None
    restrictions: Restrictions
    problems: list[str]


class Preview(BaseModel):
    cart: CartView
    confirmation_id: UUID
    expires_at: datetime
    requires_extra_approval: bool


class Event(BaseModel):
    status: Status
    at: datetime


class PurchasedItem(BaseModel):
    dish_id: str
    name: str
    unit_price_paise: int
    quantity: int


class OrderView(BaseModel):
    order_id: UUID
    restaurant_id: str
    total_paise: int
    status: Status
    destination: Destination
    items: list[PurchasedItem]
    history: list[Event]
    can_cancel: bool
    eta: ETA | None


class ReorderItemPreview(BaseModel):
    dish_id: str
    name: str
    quantity: int
    previous_unit_price_paise: int
    current_unit_price_paise: int | None
    price_changed: bool
    available: bool
    compatible: bool
    conflicts: list[str]
    reasons: list[str]


class ReorderPreview(BaseModel):
    order_id: UUID
    restaurant_id: str
    restaurant_name: str
    restaurant_city: str
    restaurant_open: bool
    current_restaurant_id: str | None
    cart_has_items: bool
    requires_switch: bool
    cart_version: int
    previous_total_paise: int
    current_total_paise: int | None
    budget_paise: int | None
    remaining_paise: int | None
    budget_approval_required: bool
    price_changed: bool
    can_reorder: bool
    blocking_problems: list[str]
    items: list[ReorderItemPreview]


class Challenge(BaseModel):
    code: Literal["EXTRA_APPROVAL_REQUIRED"] = "EXTRA_APPROVAL_REQUIRED"
    confirmation_id: UUID
    challenge_id: str
    amount_paise: int
    expires_at: datetime
    message: str = "Show the total and ask for separate explicit approval before resubmission."


class CommerceError(Exception):
    def __init__(self, code: str, message: str, status: int = 409, **details):
        super().__init__(message)
        self.code = code
        self.status = status
        self.details = details
