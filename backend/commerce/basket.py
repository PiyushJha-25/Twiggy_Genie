"""A single locked, versioned basket per principal. Money crosses this boundary in paise."""
import hashlib
import json
from datetime import datetime, timezone
from functools import wraps
from uuid import uuid5

import jwt
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from database import signing_key
from models import Cart, CartItem, Dish, Restaurant
from .catalogue import Catalogue, estimate, stricter
from .contracts import Add, CartView, Change, CommerceError, Edit, Line, Replace, Restrictions


def transaction(method):
    """Own the unit of work on a fresh request-scoped session, including auth's autobegin."""
    @wraps(method)
    def wrapped(self, *args, **kwargs):
        try:
            result = method(self, *args, **kwargs)
            self.db.commit()
            return result
        except Exception:
            self.db.rollback()
            raise
    return wrapped


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def now():
    return datetime.now(timezone.utc)


def minimum(*values):
    return min((value for value in values if value is not None), default=None)


class Basket(Catalogue):
    def lock_cart(self):
        # Serialise even the first cart creation and concurrent profile edits.
        self.load_profile(lock=True)
        self.cart = self.db.scalar(select(Cart).filter_by(user_id=self.user.id)
                                   .with_for_update().execution_options(populate_existing=True))
        if self.cart is None:
            # A rejected first addition rolls back the insert. Keep its proposal
            # bound to the same logical cart when the owner explicitly retries.
            self.cart = Cart(id=uuid5(self.user.id, "cart"), user_id=self.user.id)
            self.db.add(self.cart)
            self.db.flush()
        self.lines = dict(self.db.execute(select(CartItem.dish_id, CartItem.quantity)
                                         .filter_by(cart_id=self.cart.id)).all())
        self.rules = Restrictions.model_validate(self.cart.restrictions or {})

    def strengthen(self, change):
        return Restrictions(
            diet=stricter(self.rules.diet, change.diet),
            allergens=sorted(set(self.rules.allergens).union(change.allergens)),
            budget_paise=minimum(self.rules.budget_paise, change.budget_paise),
        )

    def quote(self, lines, rules):
        if sum(lines.values()) > 50 or any(q < 1 or q > 50 for q in lines.values()):
            raise CommerceError("QUANTITY_LIMIT", "Use between one and 50 portions in total.", 422)
        items = []
        store = None
        problems = []
        if lines:
            stmt = (select(Dish).where(Dish.id.in_(lines)).order_by(Dish.id)
                    .options(selectinload(Dish.allergens)).with_for_update(read=True)
                    .execution_options(populate_existing=True))
            dishes = self.db.scalars(stmt).all()
            if len(dishes) != len(lines):
                raise CommerceError("DISH_NOT_FOUND", "Dish unavailable in this catalogue.", 404)
            if len({d.restaurant_id for d in dishes}) != 1:
                raise CommerceError("MIXED_CART", "Select dishes from one restaurant.")
            store = self.store(dishes[0].restaurant_id, lock=True)
            if not store.is_open:
                problems.append("RESTAURANT_CLOSED")
            if not self.destination or self.destination.city != store.city:
                problems.append("DELIVERY_CITY_MISMATCH")
            for dish in dishes:
                info = self.inspect_dish(store, dish, rules)
                problems.extend(info.conflicts)
                qty = lines[dish.id]
                items.append(Line(**info.model_dump(), quantity=qty, subtotal_paise=dish.price_paise * qty))
        total = sum(i.subtotal_paise for i in items)
        cap = minimum(self.profile.budget_paise, rules.budget_paise)
        view = CartView(
            effective_diet=stricter(self.profile.diet, rules.diet),
            excluded_allergens=sorted(self.excluded.union(rules.allergens)),
            cart_id=self.cart.id, version=self.cart.version, profile_version=self.profile.version,
            restaurant_id=store.id if store else None, items=items, total_paise=total,
            budget_paise=cap, remaining_paise=None, usage_percent=None, destination=self.destination,
            eta=estimate(store, self.destination, max(i.eta.prep_minutes for i in items)) if store else None,
            restrictions=rules, problems=sorted(set(problems)),
        )
        if self.cart.approval_hash and self.fingerprint(view) == self.cart.approval_hash:
            cap = view.budget_paise = total
        if cap:
            view.remaining_paise = cap - total
            view.usage_percent = round(total * 100 / cap, 2)
            if total > cap:
                view.problems.append("BUDGET_EXCEEDED")
        return view

    def fingerprint(self, view):
        return digest([str(self.user.id), view.model_dump(mode="json", exclude={
            "remaining_paise", "usage_percent", "budget_paise", "problems",
        }), self.profile.diet, sorted(self.excluded), self.profile.budget_paise])

    def alternatives(self, view):
        if not self.destination:
            return []
        # Prefer a single-line substitution that keeps the other lines affordable.
        query = (select(Restaurant, Dish).join(Dish).options(selectinload(Dish.allergens))
                 .where(Restaurant.city == self.destination.city, Restaurant.is_open.is_(True))
                 .order_by(Dish.price_paise, Dish.id))
        if view.restaurant_id and "RESTAURANT_CLOSED" not in view.problems:
            query = query.where(Restaurant.id == view.restaurant_id)
        choices = []
        if view.budget_paise and view.problems == ["BUDGET_EXCEEDED"]:
            for line in view.items:
                other = view.total_paise - line.subtotal_paise
                portions = (view.budget_paise - other) // line.price_paise
                if 0 < portions < line.quantity:
                    choices.append(dict(dish_id=line.dish_id, quantity=portions,
                                        proposed_total_paise=other + portions * line.price_paise))
                    break
        for store, dish in self.db.execute(query):
            item = self.inspect_dish(store, dish, view.restrictions)
            if not item.eligible:
                continue
            for line in view.items:
                if line.dish_id == dish.id or (line.compatible and line.available and
                                               "BUDGET_EXCEEDED" not in view.problems):
                    continue
                amount = view.total_paise - line.subtotal_paise + line.quantity * item.price_paise
                if view.budget_paise and amount > view.budget_paise:
                    continue
                if "BUDGET_EXCEEDED" in view.problems and amount >= view.total_paise:
                    continue
                choices.append(dict(instead_of=line.dish_id, restaurant_id=store.id, dish_id=dish.id,
                                    name=dish.name, unit_price_paise=item.price_paise))
                break
            if len(choices) == 3:
                break
        return choices

    def validate(self, view, approval=None):
        if not view.items:
            raise CommerceError("EMPTY_CART", "Add an item before requesting checkout.", 422)
        if not view.problems:
            return False
        code = view.problems[0]
        if code != "BUDGET_EXCEEDED":
            raise CommerceError(code, "Review availability, delivery city and food restrictions.",
                                problems=view.problems, alternatives=self.alternatives(view))
        binding = self.fingerprint(view)
        if approval:
            try:
                claims = jwt.decode(approval, signing_key(), algorithms=["HS256"],
                                    audience="cart-budget", options={"require": ["exp", "basket"]})
            except jwt.InvalidTokenError:
                raise CommerceError("INVALID_BUDGET_APPROVAL", "Review the current total again.") from None
            if claims["basket"] != binding:
                raise CommerceError("STALE_BUDGET_APPROVAL", "Review the revised basket again.")
            return True
        grant = jwt.encode({"aud": "cart-budget", "basket": binding, "exp": int(now().timestamp()) + 300},
                           signing_key(), algorithm="HS256")
        raise CommerceError(
            code, "Choose a cheaper basket or explicitly approve this exact total by resubmitting with budget_approval.",
            proposed_total_paise=view.total_paise, excess_paise=-view.remaining_paise,
            budget_paise=view.budget_paise, cart_version=self.cart.version,
            alternatives=self.alternatives(view), budget_approval=grant,
        )

    def save_lines(self, lines, rules, approved=False):
        self.db.execute(delete(CartItem).filter_by(cart_id=self.cart.id))
        self.db.add_all(CartItem(cart_id=self.cart.id, dish_id=k, quantity=v) for k, v in lines.items())
        self.cart.version += 1
        self.cart.latest_preview = self.cart.approval_hash = None
        self.cart.restrictions = rules.model_dump() if lines else None
        self.db.flush()
        if approved:
            self.cart.approval_hash = self.fingerprint(self.quote(lines, rules))
        return self.quote(lines, rules)

    def edit(self, proposed, body, replace_all=False):
        if body.cart_version is not None and body.cart_version != self.cart.version:
            raise CommerceError("STALE_CART", "Refresh the cart and review the edit.")
        rules = self.strengthen(body)
        if replace_all and self.lines and (not body.approve_switch or body.cart_version is None):
            raise CommerceError("CART_REPLACEMENT_REQUIRED",
                                "Review the cart, then supply approve_switch and its cart_version.",
                                cart_version=self.cart.version)
        if body.budget_paise and self.profile.budget_paise and body.budget_paise > self.profile.budget_paise:
            raise CommerceError("INVALID_CAP", "Use a lower cap or approve a specific over-budget proposal.")
        view = self.quote(proposed, rules)
        approved = self.validate(view, body.budget_approval) if proposed else False
        return self.save_lines(proposed, rules, approved)

    @transaction
    def view_cart(self) -> CartView:
        self.lock_cart()
        return self.quote(self.lines, self.rules)

    def add(self, body, lines):
        dish = self.db.get(Dish, body.dish_id)
        if not dish:
            raise CommerceError("DISH_NOT_FOUND", "Unknown dish.", 404)
        switch = bool(self.lines and self.db.get(Dish, next(iter(self.lines))).restaurant_id != dish.restaurant_id)
        if switch:
            lines = {}
        lines[dish.id] = lines.get(dish.id, 0) + body.quantity
        return self.edit(lines, body, replace_all=switch)

    @transaction
    def add_to_cart(self, body: Add) -> CartView:
        self.lock_cart()
        if getattr(body, "profile_version", None) not in (None, self.profile.version):
            raise CommerceError("STALE_CART", "The profile changed. Review the edit again.")
        action = getattr(body, "action", "add")
        if action in ("set", "remove"):
            self.require_item(body.dish_id)
            lines = self.lines.copy()
            if action == "remove":
                del lines[body.dish_id]
            else:
                lines[body.dish_id] = body.quantity
            return self.edit(lines, body)
        if action == "replace":
            self.require_item(body.old_dish_id)
            lines = self.lines.copy()
            del lines[body.old_dish_id]
            return self.add(body, lines)
        return self.add(body, self.lines.copy())

    def require_item(self, dish_id):
        if dish_id not in self.lines:
            raise CommerceError("ITEM_NOT_FOUND", "This dish is not in your cart.", 404)

    @transaction
    def update_cart_item(self, dish_id: str, body: Change) -> CartView:
        self.lock_cart()
        self.require_item(dish_id)
        return self.edit({**self.lines, dish_id: body.quantity}, body)

    @transaction
    def replace_dish(self, body: Replace) -> CartView:
        self.lock_cart()
        self.require_item(body.old_dish_id)
        lines = self.lines.copy()
        del lines[body.old_dish_id]
        return self.add(body, lines)

    @transaction
    def remove_from_cart(self, dish_id: str) -> CartView:
        self.lock_cart()
        self.require_item(dish_id)
        del self.lines[dish_id]
        return self.edit(self.lines, Edit())

    @transaction
    def clear_cart(self) -> CartView:
        self.lock_cart()
        return self.save_lines({}, Restrictions())
