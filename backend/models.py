from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import JSON
from sqlalchemy import (
    Boolean, CheckConstraint, DateTime, Float, ForeignKey, ForeignKeyConstraint,
    Index, Integer, String, Text, UniqueConstraint, Uuid, func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

DIETS = ("veg", "jain", "eggetarian", "nonveg")
ALLERGENS = ("dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut")
STATUSES = ("PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED")


def normalize_allergens(labels: list[str]) -> list[str]:
    aliases = {"peanuts": "peanut", "eggs": "egg", "tree_nuts": "tree_nut",
               "milk": "dairy", "soya": "soy"}
    normalized = set()
    for label in labels:
        value = "_".join(label.casefold().strip().replace("-", " ").split())
        value = aliases.get(value, value)
        if value not in ALLERGENS:
            raise ValueError("Unsupported allergen label")
        normalized.add(value)
    return sorted(normalized)


class Base(DeclarativeBase):
    pass


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Entity(Timestamps, Base):
    __abstract__ = True
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)


class User(Entity):
    __tablename__ = "users"
    email: Mapped[str | None] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str | None] = mapped_column(Text)
    is_evaluation: Mapped[bool] = mapped_column(default=False)
    profile: Mapped["Profile"] = relationship(back_populates="user")
    addresses: Mapped[list["Address"]] = relationship()
    __table_args__ = (
        CheckConstraint("(is_evaluation AND email IS NULL AND password_hash IS NULL) OR "
                        "(NOT is_evaluation AND email IS NOT NULL AND password_hash IS NOT NULL)"),
        CheckConstraint("email = lower(email)"),
    )


class Conversation(Timestamps, Base):
    __tablename__ = "genie_conversations"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(default=0)
    history: Mapped[list] = mapped_column(JSON, default=list)
    memory: Mapped[dict] = mapped_column(JSON, default=dict)
    pending: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    busy_until: Mapped[int] = mapped_column(default=0)


class Profile(Timestamps, Base):
    __tablename__ = "user_profiles"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    user: Mapped[User] = relationship(back_populates="profile")
    full_name: Mapped[str | None] = mapped_column(String(100))
    diet: Mapped[str | None] = mapped_column(String(16))
    budget_paise: Mapped[int | None]
    spice_level: Mapped[int | None]
    language: Mapped[str] = mapped_column(String(32), default="en")
    version: Mapped[int] = mapped_column(default=1)
    exclusions: Mapped[list["ProfileAllergen"]] = relationship(cascade="all, delete-orphan")
    __table_args__ = (
        CheckConstraint(f"diet IN {DIETS}"),
        CheckConstraint("budget_paise > 0 AND version > 0"),
        CheckConstraint("spice_level BETWEEN 0 AND 5"),
    )


class Address(Entity):
    __tablename__ = "delivery_addresses"
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    city: Mapped[str] = mapped_column(String(80))
    label: Mapped[str] = mapped_column(String(8), default="Home")
    delivery_address: Mapped[str | None] = mapped_column(String(500))
    is_default: Mapped[bool] = mapped_column(default=True)
    __table_args__ = (
        Index("one_default_address", "user_id", unique=True,
              postgresql_where=is_default.is_(True), sqlite_where=is_default.is_(True)),
    )


class ProfileAllergen(Timestamps, Base):
    __tablename__ = "profile_allergens"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("user_profiles.user_id"), primary_key=True)
    label: Mapped[str] = mapped_column(String(32), primary_key=True)
    __table_args__ = (CheckConstraint(f"label IN {ALLERGENS}"),)


class Restaurant(Timestamps, Base):
    __tablename__ = "restaurants"
    id: Mapped[str] = mapped_column(String(4), primary_key=True)
    name: Mapped[str] = mapped_column(index=True)
    city: Mapped[str] = mapped_column(index=True)
    cuisine: Mapped[str] = mapped_column(index=True)
    description: Mapped[str] = mapped_column(Text)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    rating: Mapped[float]
    open_hours: Mapped[str]
    is_open: Mapped[bool]
    price_band: Mapped[int]
    __table_args__ = (
        CheckConstraint("lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180"),
        CheckConstraint("rating BETWEEN 0 AND 5 AND price_band BETWEEN 1 AND 4"),
    )


class Dish(Timestamps, Base):
    __tablename__ = "dishes"
    id: Mapped[str] = mapped_column(String(5), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(index=True)
    veg_type: Mapped[str]
    jain_friendly: Mapped[bool]
    spice_level: Mapped[int]
    price_paise: Mapped[int] = mapped_column(index=True)
    prep_minutes: Mapped[int]
    rating: Mapped[float]
    allergens: Mapped[list["DishAllergen"]] = relationship()

    def compatible_with_diet(self, diet: str) -> bool:
        """Map source classifications to saved preferences. Unknown values fail closed."""
        if diet == "jain":
            return self.veg_type == "veg" and self.jain_friendly is True
        if diet == "veg":
            return self.veg_type == "veg"
        if diet == "eggetarian":
            return self.veg_type in ("veg", "egg")
        return diet == "nonveg" and self.veg_type in ("veg", "egg", "nonveg")

    __table_args__ = (
        CheckConstraint("veg_type IN ('veg', 'egg', 'nonveg')"),
        CheckConstraint("NOT jain_friendly OR veg_type = 'veg'"),
        CheckConstraint("spice_level BETWEEN 0 AND 5 AND rating BETWEEN 0 AND 5"),
        CheckConstraint("price_paise > 0 AND prep_minutes > 0"),
    )


class DishAllergen(Timestamps, Base):
    __tablename__ = "dish_allergens"
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"), primary_key=True)
    label: Mapped[str] = mapped_column(String(32), primary_key=True, index=True)
    __table_args__ = (CheckConstraint(f"label IN {ALLERGENS}"),)


class Cart(Entity):
    __tablename__ = "carts"
    restrictions: Mapped[dict | None] = mapped_column(JSON)
    approval_hash: Mapped[str | None] = mapped_column(String(64))
    latest_preview: Mapped[UUID | None] = mapped_column(Uuid)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), unique=True)
    version: Mapped[int] = mapped_column(default=1)
    __table_args__ = (UniqueConstraint("id", "user_id"), CheckConstraint("version > 0"))


class CartItem(Timestamps, Base):
    __tablename__ = "cart_items"
    cart_id: Mapped[UUID] = mapped_column(ForeignKey("carts.id"), primary_key=True)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"), primary_key=True)
    quantity: Mapped[int]
    __table_args__ = (CheckConstraint("quantity > 0"),)


class OrderConfirmation(Entity):
    __tablename__ = "order_confirmations"
    challenge_hash: Mapped[str | None] = mapped_column(String(64))
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    cart_id: Mapped[UUID]
    cart_version: Mapped[int]
    profile_version: Mapped[int]
    snapshot_hash: Mapped[str] = mapped_column(String(64))
    amount_paise: Mapped[int]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    requires_extra_approval: Mapped[bool]
    extra_approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        ForeignKeyConstraint(["cart_id", "user_id"], ["carts.id", "carts.user_id"]),
        UniqueConstraint("id", "user_id"),
        Index("confirmation_owner_cart", "user_id", "cart_id"),
        CheckConstraint("amount_paise > 0 AND cart_version > 0 AND profile_version > 0"),
        CheckConstraint("requires_extra_approval = (amount_paise > 200000)"),
        CheckConstraint("expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)"),
    )


class Order(Entity):
    __tablename__ = "orders"
    simulation: Mapped[dict | None] = mapped_column(JSON)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    confirmation_id: Mapped[UUID | None] = mapped_column(unique=True)
    squad_id: Mapped[UUID | None] = mapped_column(ForeignKey("squads.id", name="fk_orders_squad_id"))
    squad_confirmation_id: Mapped[UUID | None]
    placement_key: Mapped[str] = mapped_column(String(100))
    address_snapshot: Mapped[str]
    total_paise: Mapped[int]
    status: Mapped[str]
    __table_args__ = (
        ForeignKeyConstraint(["confirmation_id", "user_id"],
                             ["order_confirmations.id", "order_confirmations.user_id"]),
        ForeignKeyConstraint(["squad_confirmation_id", "squad_id"],
                             ["squad_checkout_confirmations.id", "squad_checkout_confirmations.squad_id"],
                             name="fk_orders_squad_confirmation"),
        UniqueConstraint("user_id", "placement_key"),
        UniqueConstraint("squad_id", name="uq_orders_squad_id"),
        UniqueConstraint("squad_confirmation_id", name="uq_orders_squad_confirmation_id"),
        CheckConstraint(
            "(confirmation_id IS NOT NULL AND squad_confirmation_id IS NULL AND squad_id IS NULL) OR "
            "(confirmation_id IS NULL AND squad_confirmation_id IS NOT NULL AND squad_id IS NOT NULL)",
            name="ck_orders_confirmation_kind",
        ),
        CheckConstraint(f"status IN {STATUSES}"),
        CheckConstraint("total_paise > 0"),
    )


class OrderItem(Timestamps, Base):
    __tablename__ = "order_items"
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), primary_key=True)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"), primary_key=True)
    name_snapshot: Mapped[str]
    unit_price_paise: Mapped[int]
    quantity: Mapped[int]
    __table_args__ = (CheckConstraint("unit_price_paise > 0 AND quantity > 0"),)


class OrderStatusEvent(Entity):
    __tablename__ = "order_status_events"
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    status: Mapped[str]
    __table_args__ = (CheckConstraint(f"status IN {STATUSES}"), UniqueConstraint("order_id", "status"))


class OrderFeedback(Timestamps, Base):
    __tablename__ = "order_feedback"
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    overall: Mapped[int | None]
    food: Mapped[int | None]
    delivery: Mapped[int | None]
    dish_ratings: Mapped[dict] = mapped_column(JSON, default=dict)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    review: Mapped[str | None] = mapped_column(String(1000))
    dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("(overall IS NULL AND food IS NULL AND delivery IS NULL) OR "
                        "(overall BETWEEN 1 AND 5 AND food BETWEEN 1 AND 5 AND delivery BETWEEN 1 AND 5)",
                        name="ck_order_feedback_scores"),
    )


SQUAD_STATUSES = ("open", "placed", "closed")
SQUAD_ROLES = ("host", "member")
SQUAD_MEMBER_STATUSES = ("active", "left", "removed")
SQUAD_CHECKOUT_STAGES = ("collecting", "reviewing", "placed")


class Squad(Entity):
    __tablename__ = "squads"
    name: Mapped[str] = mapped_column(String(80))
    host_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    city: Mapped[str] = mapped_column(String(80))
    restaurant_id: Mapped[str | None] = mapped_column(ForeignKey("restaurants.id"))
    status: Mapped[str] = mapped_column(String(16), default="open")
    version: Mapped[int] = mapped_column(default=1)
    checkout_stage: Mapped[str] = mapped_column(String(16), default="collecting")
    latest_confirmation_id: Mapped[UUID | None]
    __table_args__ = (
        CheckConstraint(f"status IN {SQUAD_STATUSES}", name="ck_squads_status"),
        CheckConstraint(f"checkout_stage IN {SQUAD_CHECKOUT_STAGES}", name="ck_squads_checkout_stage"),
        CheckConstraint("version > 0", name="ck_squads_version"),
    )


class SquadMember(Entity):
    __tablename__ = "squad_members"
    squad_id: Mapped[UUID] = mapped_column(ForeignKey("squads.id"), index=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    role: Mapped[str] = mapped_column(String(16), default="member")
    status: Mapped[str] = mapped_column(String(16), default="active")
    diet: Mapped[str | None] = mapped_column(String(16))
    extra_allergens: Mapped[list | None] = mapped_column(JSON)
    budget_paise: Mapped[int | None]
    spice_level: Mapped[int | None]
    ready: Mapped[bool] = mapped_column(default=False)
    approval_hash: Mapped[str | None] = mapped_column(String(64))
    __table_args__ = (
        UniqueConstraint("squad_id", "user_id", name="uq_squad_members_squad_user"),
        UniqueConstraint("squad_id", "id", name="uq_squad_members_squad_id"),
        CheckConstraint(f"role IN {SQUAD_ROLES}", name="ck_squad_members_role"),
        CheckConstraint(f"status IN {SQUAD_MEMBER_STATUSES}", name="ck_squad_members_status"),
        CheckConstraint(f"diet IS NULL OR diet IN {DIETS}", name="ck_squad_members_diet"),
        CheckConstraint("budget_paise IS NULL OR budget_paise > 0", name="ck_squad_members_budget"),
        CheckConstraint("spice_level IS NULL OR spice_level BETWEEN 0 AND 5", name="ck_squad_members_spice"),
    )


class SquadInvitation(Entity):
    __tablename__ = "squad_invitations"
    squad_id: Mapped[UUID] = mapped_column(ForeignKey("squads.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    uses: Mapped[int] = mapped_column(default=0)
    max_uses: Mapped[int] = mapped_column(default=20)
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="ck_squad_invitations_expiry"),
        CheckConstraint("uses >= 0 AND uses <= max_uses AND max_uses > 0 AND max_uses <= 50",
                        name="ck_squad_invitations_uses"),
    )


class SquadCartItem(Timestamps, Base):
    __tablename__ = "squad_cart_items"
    squad_id: Mapped[UUID] = mapped_column(ForeignKey("squads.id"), primary_key=True)
    member_id: Mapped[UUID] = mapped_column(primary_key=True)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"), primary_key=True)
    quantity: Mapped[int]
    __table_args__ = (
        ForeignKeyConstraint(["squad_id", "member_id"], ["squad_members.squad_id", "squad_members.id"],
                             name="fk_squad_cart_items_member"),
        CheckConstraint("quantity > 0 AND quantity <= 50", name="ck_squad_cart_items_quantity"),
    )


class SquadCheckoutConfirmation(Entity):
    __tablename__ = "squad_checkout_confirmations"
    squad_id: Mapped[UUID] = mapped_column(ForeignKey("squads.id"), index=True)
    host_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    squad_version: Mapped[int]
    snapshot_hash: Mapped[str] = mapped_column(String(64))
    amount_paise: Mapped[int]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    requires_extra_approval: Mapped[bool]
    challenge_hash: Mapped[str | None] = mapped_column(String(64))
    extra_approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("id", "squad_id", name="uq_squad_checkout_confirmations_id_squad"),
        CheckConstraint("amount_paise > 0 AND squad_version > 0",
                        name="ck_squad_checkout_confirmations_amount"),
        CheckConstraint("requires_extra_approval = (amount_paise > 200000)",
                        name="ck_squad_checkout_confirmations_extra"),
        CheckConstraint("expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)",
                        name="ck_squad_checkout_confirmations_expiry"),
    )


class SquadCancelConfirmation(Entity):
    __tablename__ = "squad_cancel_confirmations"
    squad_id: Mapped[UUID] = mapped_column(ForeignKey("squads.id"), index=True)
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    host_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    order_status: Mapped[str] = mapped_column(String(16))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint(f"order_status IN {STATUSES}", name="ck_squad_cancel_confirmations_status"),
        CheckConstraint("expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)",
                        name="ck_squad_cancel_confirmations_expiry"),
    )


class SquadOrderAllocation(Timestamps, Base):
    __tablename__ = "squad_order_allocations"
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), primary_key=True)
    member_id: Mapped[UUID] = mapped_column(ForeignKey("squad_members.id"), primary_key=True)
    display_name_snapshot: Mapped[str] = mapped_column(String(100))
    subtotal_paise: Mapped[int]
    delivery_share_paise: Mapped[int] = mapped_column(default=0)
    share_paise: Mapped[int]
    budget_paise: Mapped[int]
    __table_args__ = (
        CheckConstraint("subtotal_paise > 0 AND delivery_share_paise >= 0 AND share_paise > 0",
                        name="ck_squad_allocations_amounts"),
        CheckConstraint("budget_paise > 0", name="ck_squad_allocations_budget"),
        CheckConstraint("share_paise = subtotal_paise + delivery_share_paise",
                        name="ck_squad_allocations_sum"),
    )


class SquadOrderItem(Entity):
    __tablename__ = "squad_order_items"
    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    member_id: Mapped[UUID] = mapped_column(ForeignKey("squad_members.id"), index=True)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"))
    name_snapshot: Mapped[str]
    unit_price_paise: Mapped[int]
    quantity: Mapped[int]
    subtotal_paise: Mapped[int]
    __table_args__ = (
        UniqueConstraint("order_id", "member_id", "dish_id", name="uq_squad_order_items_member_dish"),
        CheckConstraint("unit_price_paise > 0 AND quantity > 0", name="ck_squad_order_items_amounts"),
        CheckConstraint("subtotal_paise = unit_price_paise * quantity", name="ck_squad_order_items_sum"),
    )
