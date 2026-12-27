"""Server-issued confirmations and a lazy, durable simulated delivery timeline."""
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import selectinload

from database import settings
from models import (
    STATUSES, Dish, Order, OrderConfirmation, OrderItem, OrderStatusEvent,
)
from .basket import Basket, digest, minimum, now, transaction
from .contracts import (
    CartView, Challenge, CommerceError, Destination, Edit, Event, OrderView, Place, Preview, PurchasedItem,
    ReorderItemPreview, ReorderPreview, Restrictions,
)

STAGES = STATUSES[:5]
CANCELLED = STATUSES[-1]
CONFIRMATION_TTL = timedelta(minutes=5)


def utc(stamp):
    # SQLite test timestamps are naive UTC.
    return stamp.replace(tzinfo=timezone.utc) if stamp.tzinfo is None else stamp


class Commerce(Basket):
    """Create per authenticated request. All writes take their owner from the principal."""

    def checkout_cart(self):
        view = self.quote(self.lines, self.rules)
        self.validate(view)
        if not self.profile.diet or not view.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Set a diet and a spending limit before checkout.")
        if not self.user.is_evaluation and not view.destination.address:
            raise CommerceError("ADDRESS_REQUIRED", "Save a delivery address before checkout.", 422)
        return view

    @transaction
    def preview_order(self, body: Restrictions) -> Preview:
        self.lock_cart()
        tightened = self.strengthen(body)
        if tightened != self.rules:
            self.edit(self.lines, Edit(**body.model_dump()))
            self.rules = tightened
        view = self.checkout_cart()
        instant = now()
        preview = OrderConfirmation(
            user_id=self.user.id, cart_id=self.cart.id, cart_version=self.cart.version,
            profile_version=self.profile.version, snapshot_hash=self.fingerprint(view),
            amount_paise=view.total_paise, created_at=instant, expires_at=instant + CONFIRMATION_TTL,
            requires_extra_approval=view.total_paise > 200000,
        )
        self.db.add(preview)
        self.db.flush()
        self.cart.latest_preview = preview.id
        return Preview(cart=view, confirmation_id=preview.id, expires_at=preview.expires_at,
                       requires_extra_approval=preview.requires_extra_approval)

    def confirmation(self, body):
        preview = self.db.scalar(select(OrderConfirmation).filter_by(
            id=body.confirmation_id, user_id=self.user.id, cart_id=self.cart.id
        ).with_for_update().execution_options(populate_existing=True))
        if not preview:
            raise CommerceError("INVALID_CONFIRMATION", "Request a preview for your current cart.", 404)
        if preview.consumed_at:
            raise CommerceError("CONFIRMATION_USED", "This confirmation has already been used.")
        if utc(preview.expires_at) <= now():
            raise CommerceError("CONFIRMATION_EXPIRED", "Preview again to get a fresh confirmation.", 410)
        if (preview.id != self.cart.latest_preview or preview.cart_version != self.cart.version or
                preview.profile_version != self.profile.version):
            raise CommerceError("STALE_CONFIRMATION", "Cart, profile or latest preview changed.")
        return preview

    def write_order(self, preview, view, key, instant):
        order = Order(
            user_id=self.user.id, restaurant_id=view.restaurant_id, confirmation_id=preview.id,
            placement_key=key, address_snapshot=view.destination.model_dump_json(),
            total_paise=view.total_paise, status=STAGES[0], created_at=instant,
            simulation={"seconds": list(settings.order_stage_seconds), "eta": view.eta.model_dump()},
        )
        self.db.add(order)
        self.db.flush()
        self.db.add_all(OrderItem(
            order_id=order.id, dish_id=line.dish_id, name_snapshot=line.name,
            unit_price_paise=line.price_paise, quantity=line.quantity,
        ) for line in view.items)
        self.record_status(order, STAGES[0], instant)
        self.save_lines({}, Restrictions())
        self.db.flush()
        return self.summary(order)

    @transaction
    def place_order(self, body: Place) -> OrderView | Challenge:
        if body.confirmation_id is None:
            raise CommerceError("CONFIRMATION_REQUIRED", "Preview and explicitly confirm the order first.", 422)
        self.lock_cart()
        key = body.idempotency_key or str(body.confirmation_id)
        if body.idempotency_key:
            prior = self.db.scalar(select(Order).filter_by(user_id=self.user.id, placement_key=key)
                                   .with_for_update())
            if prior:
                if prior.confirmation_id != body.confirmation_id:
                    raise CommerceError("KEY_CONFLICT", "This retry key belongs to another preview.")
                return self.summary(prior)
        preview = self.confirmation(body)
        view = self.checkout_cart()
        if preview.amount_paise != view.total_paise or preview.snapshot_hash != self.fingerprint(view):
            raise CommerceError("STALE_CONFIRMATION", "The menu, total or destination changed. Preview again.")
        instant = now()
        if instant >= utc(preview.expires_at):
            raise CommerceError("CONFIRMATION_EXPIRED", "Preview again to get a fresh confirmation.", 410)
        if preview.requires_extra_approval:
            if not preview.challenge_hash and not body.challenge_id:
                challenge = secrets.token_urlsafe(32)
                preview.challenge_hash = digest([str(preview.id), challenge])
                return Challenge(confirmation_id=preview.id, challenge_id=challenge,
                                 amount_paise=view.total_paise, expires_at=utc(preview.expires_at))
            if not body.challenge_id or not preview.challenge_hash or not hmac.compare_digest(
                preview.challenge_hash, digest([str(preview.id), body.challenge_id])
            ):
                raise CommerceError("INVALID_CHALLENGE", "Supply the second approval or request a new preview.")
            preview.extra_approved_at = instant
        elif body.challenge_id:
            raise CommerceError("UNEXPECTED_CHALLENGE", "Confirm the current ordinary preview.")
        # Compare-and-set in the same transaction as the price snapshots and
        # cart deletion. Also protects test dialects without SELECT FOR UPDATE.
        claimed = self.db.scalar(
            update(OrderConfirmation)
            .where(OrderConfirmation.id == preview.id, OrderConfirmation.user_id == self.user.id,
                   OrderConfirmation.consumed_at.is_(None), OrderConfirmation.expires_at > instant)
            .values(consumed_at=instant).returning(OrderConfirmation.id)
            .execution_options(synchronize_session=False)
        )
        if claimed is None:
            raise CommerceError("CONFIRMATION_USED", "This confirmation was already consumed.")
        return self.write_order(preview, view, key, instant)

    def record_status(self, order, status, instant):
        order.status = status
        self.db.add(OrderStatusEvent(order_id=order.id, status=status, created_at=instant))

    def reconcile(self, order, instant):
        if order.status in (CANCELLED, STAGES[-1]):
            return
        at = utc(order.created_at)
        durations = (order.simulation or {}).get("seconds", settings.order_stage_seconds)
        for state, seconds in zip(STAGES[1:], durations, strict=True):
            at += timedelta(seconds=seconds)
            if at > instant:
                break
            if STAGES.index(state) > STAGES.index(order.status):
                self.record_status(order, state, at)
        self.db.flush()

    def owned_order(self, order_id):
        order = self.db.scalar(select(Order).filter_by(user_id=self.user.id, id=order_id)
                               .with_for_update().execution_options(populate_existing=True))
        if not order:
            raise CommerceError("ORDER_NOT_FOUND", "Order not found.", 404)
        return order

    def purchased_items(self, order):
        return self.db.scalars(select(OrderItem).filter_by(order_id=order.id).order_by(OrderItem.dish_id)).all()

    def summary(self, order):
        history = self.db.scalars(select(OrderStatusEvent).filter_by(order_id=order.id)
                                  .order_by(OrderStatusEvent.created_at)).all()
        # Cancellation can share the same timestamp as the previous transition.
        history.sort(key=lambda event: STATUSES.index(event.status))
        return OrderView(
            order_id=order.id, restaurant_id=order.restaurant_id, status=order.status,
            destination=Destination.model_validate_json(order.address_snapshot),
            total_paise=order.total_paise, can_cancel=order.status in STAGES[:2],
            eta=(order.simulation or {}).get("eta"),
            items=[PurchasedItem(dish_id=i.dish_id, name=i.name_snapshot,
                                 unit_price_paise=i.unit_price_paise, quantity=i.quantity)
                   for i in self.purchased_items(order)],
            history=[Event(status=e.status, at=utc(e.created_at)) for e in history],
        )

    @transaction
    def track_order(self, order_id: UUID) -> OrderView:
        order = self.owned_order(order_id)
        self.reconcile(order, now())
        return self.summary(order)

    @transaction
    def cancel_order(self, order_id: UUID) -> OrderView:
        order = self.owned_order(order_id)
        instant = now()
        self.reconcile(order, instant)
        if order.status in STAGES[:2]:
            self.record_status(order, CANCELLED, instant)
            self.db.flush()
        elif order.status != CANCELLED:
            # Keep the newly reconciled history even when cancellation is too late.
            self.db.commit()
            raise CommerceError("TOO_LATE_TO_CANCEL", "Preparation has already begun.", status_now=order.status)
        return self.summary(order)

    @transaction
    def order_history(self, scope: str, limit: int, offset: int,
                      status: str | None = None) -> list[OrderView]:
        terminal = (CANCELLED, STAGES[-1])
        query = select(Order).filter_by(user_id=self.user.id)
        active = self.db.scalars(query.where(Order.status.not_in(terminal))
                                 .order_by(Order.id).with_for_update()).all()
        instant = now()
        for order in active:
            self.reconcile(order, instant)
        if scope != "all":
            query = query.where(Order.status.in_(terminal) if scope == "past" else Order.status.not_in(terminal))
        if status:
            query = query.where(Order.status == status)
        page = query.order_by(Order.created_at.desc(), Order.id).offset(offset).limit(limit)
        return [self.summary(o) for o in self.db.scalars(page)]

    @transaction
    def preview_reorder(self, order_id: UUID) -> ReorderPreview:
        self.lock_cart()
        order = self.owned_order(order_id)
        store = self.store(order.restaurant_id)
        purchased = self.purchased_items(order)
        dish_ids = [i.dish_id for i in purchased]
        dishes = {}
        if dish_ids:
            dishes = {d.id: d for d in self.db.scalars(
                select(Dish).where(Dish.id.in_(dish_ids)).options(selectinload(Dish.allergens))
            ).all()}
        current_restaurant_id = None
        if self.lines:
            current_restaurant_id = self.db.scalar(
                select(Dish.restaurant_id).where(Dish.id.in_(list(self.lines))).limit(1)
            )
        city_matches = bool(self.destination and self.destination.city == store.city)
        blocking = set()
        if not store.is_open:
            blocking.add("RESTAURANT_CLOSED")
        if not city_matches:
            blocking.add("DELIVERY_CITY_MISMATCH")
        preview_items = []
        current_total = 0
        priced = True
        for item in purchased:
            dish = dishes.get(item.dish_id)
            reasons = set()
            conflicts = []
            if dish is None:
                current_price = None
                available = False
                compatible = False
                priced = False
                reasons.add("DISH_NOT_FOUND")
                blocking.add("DISH_NOT_FOUND")
            else:
                info = self.inspect_dish(store, dish, self.rules)
                current_price = info.price_paise
                conflicts = list(info.conflicts)
                compatible = info.compatible
                available = store.is_open and city_matches
                reasons.update(conflicts)
                blocking.update(conflicts)
                if not store.is_open:
                    reasons.add("RESTAURANT_CLOSED")
                if not city_matches:
                    reasons.add("DELIVERY_CITY_MISMATCH")
                if available and compatible:
                    current_total += current_price * item.quantity
            price_changed = current_price is not None and current_price != item.unit_price_paise
            if price_changed:
                reasons.add("PRICE_CHANGED")
            preview_items.append(ReorderItemPreview(
                dish_id=item.dish_id, name=item.name_snapshot, quantity=item.quantity,
                previous_unit_price_paise=item.unit_price_paise,
                current_unit_price_paise=current_price, price_changed=price_changed,
                available=available, compatible=compatible, conflicts=conflicts,
                reasons=sorted(reasons),
            ))
        total = current_total if priced and not blocking else None
        cap = minimum(self.profile.budget_paise, self.rules.budget_paise)
        remaining = cap - total if cap and total is not None else None
        return ReorderPreview(
            order_id=order.id, restaurant_id=store.id, restaurant_name=store.name,
            restaurant_city=store.city, restaurant_open=store.is_open,
            current_restaurant_id=current_restaurant_id, cart_has_items=bool(self.lines),
            requires_switch=bool(current_restaurant_id and current_restaurant_id != store.id),
            cart_version=self.cart.version, previous_total_paise=order.total_paise,
            current_total_paise=total, budget_paise=cap, remaining_paise=remaining,
            budget_approval_required=bool(remaining is not None and remaining < 0),
            price_changed=any(item.price_changed for item in preview_items),
            can_reorder=not blocking and priced, blocking_problems=sorted(blocking),
            items=preview_items,
        )

    @transaction
    def reorder(self, order_id: UUID, body: Edit) -> CartView:
        self.lock_cart()
        order = self.owned_order(order_id)
        lines = {i.dish_id: i.quantity for i in self.purchased_items(order)}
        return self.edit(lines, body, replace_all=True)
