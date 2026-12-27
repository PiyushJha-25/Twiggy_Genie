"""Validated contracts for persistent Genie Squad group ordering."""
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator, model_validator,
)

from commerce.contracts import DishId, DishInfo, ETA, Event, Input, Quantity, RestaurantId, RestaurantInfo, Secret, Status
from models import ALLERGENS, DIETS, normalize_allergens

Diet = Literal[*DIETS]
SquadStatus = Literal["open", "placed", "closed"]
SquadRole = Literal["host", "member"]
CheckoutStage = Literal["collecting", "reviewing", "placed"]
SquadName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
SquadVersion = Annotated[int, Field(strict=True, ge=1)]
Budget = Annotated[Decimal, Field(gt=0, max_digits=9, decimal_places=2)]
InvitationToken = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{32,128}$")]
ALLERGEN_NOTICE = (
    "Allergen checks use catalogue labels and egg classification. Cross-contact and unlisted "
    "ingredients are possible; confirm with the restaurant."
)


def canonical_label(label):
    if not isinstance(label, str):
        raise ValueError("Expected a catalogue allergen")
    return normalize_allergens([label])[0]


Allergen = Annotated[Literal[*ALLERGENS], BeforeValidator(canonical_label)]


class SquadInput(Input):
    @field_validator("budget", mode="before", check_fields=False)
    @classmethod
    def numeric_budget(cls, value):
        if value is None:
            return None
        if type(value) not in (float, int):
            raise ValueError("Use a numeric rupee amount")
        return value

    @field_validator("extra_allergens", "allergens", check_fields=False)
    @classmethod
    def unique_labels(cls, labels):
        return sorted(set(labels))


class SquadCreate(SquadInput):
    name: SquadName


class SquadJoin(SquadInput):
    token: InvitationToken


class SquadPreferenceEdit(SquadInput):
    diet: Diet | None = None
    extra_allergens: list[Allergen] = Field(default_factory=list, max_length=len(ALLERGENS))
    budget: Budget | None = None
    spice_level: int | None = Field(default=None, strict=True, ge=0, le=5)
    squad_version: SquadVersion | None = None


class SquadReady(SquadInput):
    ready: bool = Field(strict=True)
    squad_version: SquadVersion | None = None
    budget_approval: Secret | None = None


class SquadVersionBody(SquadInput):
    squad_version: SquadVersion | None = None


class SquadRestaurant(SquadInput):
    restaurant_id: RestaurantId
    approve_switch: bool = Field(default=False, strict=True)
    squad_version: SquadVersion | None = None


class SquadAdd(SquadInput):
    dish_id: DishId
    quantity: Quantity = 1
    squad_version: SquadVersion
    budget_approval: Secret | None = None


class SquadChange(SquadInput):
    quantity: Quantity
    squad_version: SquadVersion
    budget_approval: Secret | None = None


class SquadRemove(SquadInput):
    squad_version: SquadVersion


class SquadPlace(SquadInput):
    confirmation_id: UUID | None = None
    challenge_id: Secret | None = None
    idempotency_key: str | None = Field(None, pattern=r"^[a-zA-Z0-9_-]{1,80}$")


class SquadCancel(SquadInput):
    confirmation_id: UUID


class SquadPreferencesView(BaseModel):
    diet: Diet
    allergens: list[str]
    budget_paise: int
    spice_level: int | None
    saved_diet: Diet | None
    saved_allergens: list[str]
    saved_budget_paise: int | None
    saved_spice_level: int | None
    override_diet: Diet | None
    extra_allergens: list[str]
    override_budget_paise: int | None
    override_spice_level: int | None


class SquadMemberView(BaseModel):
    id: UUID
    display_name: str
    role: SquadRole
    is_you: bool
    ready: bool
    has_items: bool
    preferences: SquadPreferencesView
    subtotal_paise: int
    remaining_paise: int
    over_budget: bool
    budget_approved: bool


class SquadItemView(DishInfo):
    quantity: int
    subtotal_paise: int
    member_id: UUID
    member_name: str
    is_you: bool


class SquadBillItemView(BaseModel):
    dish_id: str
    name: str
    unit_price_paise: int
    quantity: int
    subtotal_paise: int


class SquadBillMemberView(BaseModel):
    member_id: UUID
    display_name: str
    is_you: bool
    items: list[SquadBillItemView]
    subtotal_paise: int
    delivery_share_paise: int
    share_paise: int
    budget_paise: int
    remaining_paise: int
    over_budget: bool
    budget_approved: bool


class SquadBillView(BaseModel):
    members: list[SquadBillMemberView]
    total_paise: int
    delivery_total_paise: int
    billing_simulated: bool = True


class SquadCartView(BaseModel):
    restaurant_id: str | None
    destination_city: str
    items: list[SquadItemView]
    total_paise: int
    portions: int
    eta: ETA | None
    problems: list[str]


class SquadView(BaseModel):
    id: UUID
    name: SquadName
    status: SquadStatus
    city: str
    version: int
    role: SquadRole
    is_host: bool
    checkout_stage: CheckoutStage
    restaurant: RestaurantInfo | None
    members: list[SquadMemberView]
    cart: SquadCartView
    bill: SquadBillView
    order_id: UUID | None
    can_leave: bool
    can_close: bool
    can_checkout: bool
    allergen_notice: str


class SquadSummary(BaseModel):
    id: UUID
    name: SquadName
    status: SquadStatus
    city: str
    role: SquadRole
    is_host: bool
    member_count: int
    ready_count: int
    restaurant_id: str | None
    restaurant_name: str | None
    order_id: UUID | None
    checkout_stage: CheckoutStage
    updated_at: datetime


class SquadMemberSupport(BaseModel):
    member_id: UUID
    display_name: str
    is_you: bool
    eligible_count: int
    budget_fit_count: int
    top_dishes: list[DishInfo]


class SquadRecommendation(BaseModel):
    restaurant: RestaurantInfo
    why: list[str]
    eta_minutes: int
    variety_count: int
    member_support: list[SquadMemberSupport]


class SquadConflict(BaseModel):
    member_id: UUID
    display_name: str
    is_you: bool
    reasons: list[str]


class SquadRecommendations(BaseModel):
    restaurants: list[SquadRecommendation]
    total: int
    conflicts: list[SquadConflict]
    reason: str | None
    allergen_notice: str


class SquadMenuView(BaseModel):
    restaurant: RestaurantInfo
    dishes: list[DishInfo]
    total: int
    member_budget_paise: int
    member_remaining_paise: int
    allergen_notice: str


class SquadDestination(BaseModel):
    city: str
    address: str | None


class SquadCheckoutPreview(BaseModel):
    confirmation_id: UUID
    expires_at: datetime
    requires_extra_approval: bool
    squad_version: int
    restaurant: RestaurantInfo
    destination: SquadDestination
    members: list[SquadBillMemberView]
    total_paise: int
    delivery_total_paise: int
    eta: ETA
    billing_simulated: bool = True
    allergen_notice: str


class SquadCancelPreview(BaseModel):
    confirmation_id: UUID
    expires_at: datetime
    order_id: UUID
    status: Status


class SquadOrderItemView(BaseModel):
    dish_id: str
    name: str
    unit_price_paise: int
    quantity: int
    subtotal_paise: int


class SquadOrderAllocationView(BaseModel):
    member_id: UUID
    display_name: str
    is_you: bool
    items: list[SquadOrderItemView]
    subtotal_paise: int
    delivery_share_paise: int
    share_paise: int
    budget_paise: int


class SquadOrderView(BaseModel):
    order_id: UUID
    restaurant_id: str
    restaurant: RestaurantInfo
    status: Status
    destination: SquadDestination
    total_paise: int
    allocations: list[SquadOrderAllocationView]
    history: list[Event]
    can_cancel: bool
    eta: ETA | None
    billing_simulated: bool = True
    allergen_notice: str


class InvitationView(BaseModel):
    id: UUID
    expires_at: datetime
    revoked_at: datetime | None
    uses: int
    max_uses: int
    active: bool
    created_at: datetime


class InvitationCreated(InvitationView):
    token: str
    path: str


class SquadCreated(BaseModel):
    squad: SquadView
    invitation: InvitationCreated


class SquadLeft(BaseModel):
    left: bool = True
