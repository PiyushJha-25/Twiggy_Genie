"""Persistent group ordering with per-member safety, bills and secure checkout."""
from dataclasses import dataclass
from datetime import timedelta
import hashlib
import hmac
import secrets
from uuid import UUID

import jwt
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from database import settings, signing_key
from models import (
    ALLERGENS, Address, Dish, Order, OrderItem, OrderStatusEvent, Profile, Restaurant,
    Squad, SquadCancelConfirmation, SquadCartItem, SquadCheckoutConfirmation, SquadInvitation,
    SquadMember, SquadOrderAllocation, SquadOrderItem, normalize_allergens,
)
from .basket import digest, now, transaction
from .catalogue import describe, estimate, inspect_dish_policy, stricter
from .contracts import Challenge, CommerceError, Destination, DishInfo, Event, RestaurantInfo
from .orders import CANCELLED, CONFIRMATION_TTL, STAGES, Commerce, utc
from .squad_contracts import (
    ALLERGEN_NOTICE, InvitationCreated, InvitationView, SquadAdd, SquadBillItemView,
    SquadBillMemberView, SquadBillView, SquadCancel, SquadCancelPreview, SquadCartView,
    SquadChange, SquadCheckoutPreview, SquadConflict, SquadCreate, SquadCreated, SquadDestination,
    SquadItemView, SquadJoin, SquadLeft, SquadMemberSupport, SquadMemberView, SquadMenuView,
    SquadOrderAllocationView, SquadOrderItemView, SquadOrderView, SquadPlace,
    SquadPreferenceEdit, SquadPreferencesView, SquadReady, SquadRecommendation, SquadRecommendations,
    SquadRemove, SquadRestaurant, SquadSummary, SquadVersionBody, SquadView,
)

INVITATION_TTL = timedelta(hours=24)
INVITATION_USES = 20
MAX_SQUAD_MEMBERS = 12
MAX_MEMBER_PORTIONS = 50
MAX_SQUAD_PORTIONS = 150
MAX_OPEN_SQUADS = 10
MAX_ACTIVE_INVITATIONS = 10
BUDGET_AUDIENCE = "squad-budget"
BUDGET_TTL_SECONDS = 300


@dataclass(frozen=True)
class MemberPolicy:
    diet: str
    allergens: frozenset[str]
    budget_paise: int
    spice_level: int | None


@dataclass
class CheckoutContext:
    store: Restaurant
    destination: Destination
    eta: object
    bill: SquadBillView
    total_paise: int
    snapshot_hash: str


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class SquadService(Commerce):
    """Per authenticated request. Ownership, roles and readiness come from the database."""

    def _profile(self, user_id):
        return self.db.scalar(
            select(Profile).filter_by(user_id=user_id)
            .options(selectinload(Profile.exclusions)).execution_options(populate_existing=True)
        )

    def _profiles(self, members):
        ids = {m.user_id for m in members}
        rows = self.db.scalars(
            select(Profile).where(Profile.user_id.in_(ids))
            .options(selectinload(Profile.exclusions)).execution_options(populate_existing=True)
        ).all()
        return {row.user_id: row for row in rows}

    @staticmethod
    def _saved_allergens(profile):
        return sorted(entry.label for entry in profile.exclusions)

    @staticmethod
    def _display_name(profile, role):
        if profile and profile.full_name and profile.full_name.strip():
            return profile.full_name.strip()[:100]
        return "Host" if role == "host" else "Member"

    def _policy(self, profile, member):
        if profile is None or not profile.diet or not profile.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Complete your saved diet and spending limit first.", 422)
        saved_allergens = self._saved_allergens(profile)
        diet = stricter(profile.diet, member.diet)
        allergens = set(saved_allergens).union(
            normalize_allergens(list(member.extra_allergens or []))
        )
        cap = profile.budget_paise
        if member.budget_paise is not None:
            cap = min(cap, member.budget_paise)
        spice = member.spice_level if member.spice_level is not None else profile.spice_level
        return MemberPolicy(diet=diet, allergens=frozenset(allergens), budget_paise=cap, spice_level=spice)

    def _preferences_view(self, profile, member):
        if profile is None or not profile.diet or not profile.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Complete your saved diet and spending limit first.", 422)
        policy = self._policy(profile, member)
        return SquadPreferencesView(
            diet=policy.diet, allergens=sorted(policy.allergens),
            budget_paise=policy.budget_paise, spice_level=policy.spice_level,
            saved_diet=profile.diet, saved_allergens=self._saved_allergens(profile),
            saved_budget_paise=profile.budget_paise, saved_spice_level=profile.spice_level,
            override_diet=member.diet,
            extra_allergens=sorted(member.extra_allergens or []),
            override_budget_paise=member.budget_paise,
            override_spice_level=member.spice_level,
        )

    @staticmethod
    def _effective_preferences_view(policy):
        return SquadPreferencesView(
            diet=policy.diet, allergens=sorted(policy.allergens),
            budget_paise=policy.budget_paise, spice_level=policy.spice_level,
            saved_diet=None, saved_allergens=[], saved_budget_paise=None, saved_spice_level=None,
            override_diet=None, extra_allergens=[], override_budget_paise=None, override_spice_level=None,
        )

    def _squad(self, squad_id, lock=False):
        query = select(Squad).filter_by(id=squad_id)
        if lock:
            query = query.with_for_update()
        squad = self.db.scalar(query.execution_options(populate_existing=True))
        if not squad:
            raise CommerceError("SQUAD_NOT_FOUND", "Squad not found.", 404)
        return squad

    def _membership(self, squad, lock=False):
        query = select(SquadMember).filter_by(squad_id=squad.id, user_id=self.user.id, status="active")
        if lock:
            query = query.with_for_update()
        member = self.db.scalar(query.execution_options(populate_existing=True))
        if not member:
            raise CommerceError("SQUAD_NOT_FOUND", "Squad not found.", 404)
        return member

    def _host(self, squad):
        member = self._membership(squad)
        if member.role != "host" or squad.host_id != self.user.id:
            raise CommerceError("HOST_ONLY", "Only the squad host can do that.", 403)
        return member

    @staticmethod
    def _require_open(squad):
        if squad.status == "closed":
            raise CommerceError("SQUAD_CLOSED", "This squad is closed.", 409)
        if squad.status == "placed":
            raise CommerceError("SQUAD_ALREADY_PLACED", "This squad has already placed its order.", 409)

    @staticmethod
    def _check_version(squad, version):
        if version is not None and version != squad.version:
            raise CommerceError("STALE_SQUAD", "Refresh the squad before continuing.", 409,
                                squad_version=squad.version)

    @staticmethod
    def _touch(squad):
        squad.version += 1
        squad.checkout_stage = "collecting"
        squad.latest_confirmation_id = None

    def _members(self, squad, active_only=True, lock=False):
        query = select(SquadMember).filter_by(squad_id=squad.id)
        if active_only:
            query = query.where(SquadMember.status == "active")
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        rows = list(self.db.scalars(query).all())
        return sorted(rows, key=lambda row: (row.role != "host", str(row.id)))

    def _items(self, squad_id):
        rows = self.db.scalars(select(SquadCartItem).filter_by(squad_id=squad_id).order_by(SquadCartItem.dish_id)).all()
        result = {}
        for row in rows:
            result.setdefault(row.member_id, {})[row.dish_id] = row.quantity
        return result

    def _member_items(self, squad_id, member_id):
        rows = self.db.scalars(
            select(SquadCartItem).filter_by(squad_id=squad_id, member_id=member_id).order_by(SquadCartItem.dish_id)
        ).all()
        return {row.dish_id: row.quantity for row in rows}

    def _dishes(self, dish_ids, lock=False):
        ids = sorted(set(dish_ids))
        if not ids:
            return {}
        query = select(Dish).where(Dish.id.in_(ids)).options(selectinload(Dish.allergens))
        if lock:
            query = query.with_for_update(read=True)
        rows = self.db.scalars(query.execution_options(populate_existing=True)).all()
        if len(rows) != len(ids):
            raise CommerceError("DISH_NOT_FOUND", "Dish unavailable in this catalogue.", 404)
        return {row.id: row for row in rows}

    def _squad_destination(self, squad):
        address = self.db.scalar(select(Address).filter_by(
            user_id=squad.host_id, is_default=True
        ).execution_options(populate_existing=True))
        lat = lng = None
        if address and address.city == squad.city:
            lat, lng = address.latitude, address.longitude
        return Destination(city=squad.city, address=None, latitude=lat, longitude=lng)

    def _checkout_destination(self, squad):
        address = self.db.scalar(select(Address).filter_by(
            user_id=squad.host_id, is_default=True
        ).execution_options(populate_existing=True))
        if not address or address.city != squad.city:
            raise CommerceError("DELIVERY_CITY_MISMATCH", "The host delivery city no longer matches this squad.", 409)
        if not self.user.is_evaluation and not address.delivery_address:
            raise CommerceError("ADDRESS_REQUIRED", "Save a delivery address before checkout.", 422)
        return Destination(
            city=squad.city, address=address.delivery_address,
            latitude=address.latitude, longitude=address.longitude,
        )

    def _binding(self, squad, member, lines, policy):
        return digest([
            str(squad.id), str(member.id), squad.restaurant_id,
            sorted((dish_id, quantity) for dish_id, quantity in lines.items()),
            policy.diet, sorted(policy.allergens), policy.budget_paise,
        ])

    @staticmethod
    def _approved(member, binding):
        return bool(member.approval_hash) and hmac.compare_digest(member.approval_hash, binding)

    def _budget_token(self, squad, member, binding):
        return jwt.encode(
            {"aud": BUDGET_AUDIENCE, "uid": str(self.user.id), "sid": str(squad.id),
             "mid": str(member.id), "binding": binding, "exp": int(now().timestamp()) + BUDGET_TTL_SECONDS},
            signing_key(), algorithm="HS256",
        )

    def _check_budget(self, squad, member, lines, policy, subtotal, approval=None):
        binding = self._binding(squad, member, lines, policy)
        if subtotal <= policy.budget_paise:
            member.approval_hash = None
            return
        if self._approved(member, binding):
            return
        if approval:
            try:
                claims = jwt.decode(
                    approval, signing_key(), algorithms=["HS256"], audience=BUDGET_AUDIENCE,
                    options={"require": ["exp", "uid", "sid", "mid", "binding"]},
                )
            except jwt.InvalidTokenError:
                raise CommerceError("INVALID_BUDGET_APPROVAL", "Review the current squad share again.") from None
            if (claims["uid"] != str(self.user.id) or claims["sid"] != str(squad.id) or
                    claims["mid"] != str(member.id) or claims["binding"] != binding):
                raise CommerceError("STALE_BUDGET_APPROVAL", "Review the revised squad share again.")
            member.approval_hash = binding
            return
        raise CommerceError(
            "BUDGET_EXCEEDED",
            "Choose a smaller squad share or explicitly approve this exact amount by resubmitting with budget_approval.",
            409, proposed_total_paise=subtotal, budget_paise=policy.budget_paise,
            excess_paise=subtotal - policy.budget_paise, squad_version=squad.version,
            member_id=str(member.id), budget_approval=self._budget_token(squad, member, binding),
        )

    def _validate_lines(self, squad, store, policies, items_map, members, destination, lock=False):
        dish_ids = {dish_id for lines in items_map.values() for dish_id in lines}
        dishes = self._dishes(dish_ids, lock=lock)
        if not store.is_open:
            raise CommerceError("RESTAURANT_CLOSED", "This restaurant is closed. Choose another restaurant.", 409)
        if store.city != squad.city:
            raise CommerceError("DELIVERY_CITY_MISMATCH", "Restaurant is outside the squad delivery city.", 409)
        for member in members:
            lines = items_map.get(member.id, {})
            policy = policies[member.id]
            for dish_id in sorted(lines):
                dish = dishes[dish_id]
                if dish.restaurant_id != store.id:
                    raise CommerceError("WRONG_RESTAURANT", "Every squad dish must come from one restaurant.", 409)
                info = inspect_dish_policy(
                    store, dish, diet=policy.diet, allergens=policy.allergens,
                    budget_paise=policy.budget_paise, destination=destination,
                )
                if info.conflicts:
                    raise CommerceError(info.conflicts[0], "A selected dish conflicts with that member's food rules.",
                                        409, dish_id=dish_id, problems=info.conflicts)
                if not info.eligible:
                    code = "RESTAURANT_CLOSED" if not store.is_open else "DELIVERY_CITY_MISMATCH"
                    raise CommerceError(code, "A selected dish is no longer available for delivery.", 409, dish_id=dish_id)
        return dishes

    def _active_order(self, squad_id):
        return self.db.scalar(
            select(Order).filter_by(squad_id=squad_id).execution_options(populate_existing=True)
        )

    def _latest_reviewing_confirmation(self, squad):
        if not squad.latest_confirmation_id:
            return None
        confirmation = self.db.get(SquadCheckoutConfirmation, squad.latest_confirmation_id)
        if (confirmation and confirmation.squad_id == squad.id and confirmation.consumed_at is None
                and utc(confirmation.expires_at) > now()):
            return confirmation
        return None

    def list_squads(self):
        rows = self.db.execute(
            select(Squad, SquadMember).join(SquadMember, SquadMember.squad_id == Squad.id)
            .where(SquadMember.user_id == self.user.id, SquadMember.status == "active")
            .order_by(Squad.updated_at.desc(), Squad.id).limit(30)
        ).all()
        result = []
        for squad, membership in rows:
            members = self._members(squad)
            store = self.db.get(Restaurant, squad.restaurant_id) if squad.restaurant_id else None
            order = self._active_order(squad.id)
            stage = squad.checkout_stage if squad.status != "placed" else "placed"
            if stage == "reviewing" and not self._latest_reviewing_confirmation(squad):
                stage = "collecting"
            result.append(SquadSummary(
                id=squad.id, name=squad.name, status=squad.status, city=squad.city,
                role=membership.role, is_host=membership.role == "host",
                member_count=len(members), ready_count=sum(1 for m in members if m.ready),
                restaurant_id=squad.restaurant_id, restaurant_name=store.name if store else None,
                order_id=order.id if order else None, checkout_stage=stage, updated_at=squad.updated_at,
            ))
        result.sort(key=lambda row: (row.status != "open", -row.updated_at.timestamp(), str(row.id)))
        return result[:20]

    def _invitation_view(self, invitation):
        active = (
            invitation.revoked_at is None and utc(invitation.expires_at) > now()
            and invitation.uses < invitation.max_uses
        )
        return InvitationView(
            id=invitation.id, expires_at=invitation.expires_at, revoked_at=invitation.revoked_at,
            uses=invitation.uses, max_uses=invitation.max_uses, active=active, created_at=invitation.created_at,
        )

    def _issue_invitation(self, squad):
        token = secrets.token_urlsafe(32)
        invitation = SquadInvitation(
            squad_id=squad.id, token_hash=token_hash(token), expires_at=now() + INVITATION_TTL,
            uses=0, max_uses=INVITATION_USES,
        )
        self.db.add(invitation)
        self.db.flush()
        view = self._invitation_view(invitation)
        return InvitationCreated(
            **view.model_dump(), token=token,
            path="/squad/join#" + token,
        )

    @transaction
    def create_squad(self, body: SquadCreate) -> SquadCreated:
        profile = self._profile(self.user.id)
        if profile is None or not profile.diet or not profile.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Set your diet and spending limit before creating a squad.", 422)
        address = self.db.scalar(select(Address).filter_by(user_id=self.user.id, is_default=True)
                                 .execution_options(populate_existing=True))
        if not address:
            raise CommerceError("CITY_REQUIRED", "Save a delivery city before creating a squad.", 422)
        if not self.user.is_evaluation and not address.delivery_address:
            raise CommerceError("ADDRESS_REQUIRED", "Save a delivery address before creating a squad.", 422)
        open_count = self.db.scalar(
            select(func.count()).select_from(Squad).where(Squad.host_id == self.user.id, Squad.status == "open")
        )
        if open_count >= MAX_OPEN_SQUADS:
            raise CommerceError("SQUAD_LIMIT", "Close an existing squad before creating another.", 409)
        squad = Squad(name=body.name, host_id=self.user.id, city=address.city, status="open",
                      version=1, checkout_stage="collecting")
        self.db.add(squad)
        self.db.flush()
        host = SquadMember(squad_id=squad.id, user_id=self.user.id, role="host", status="active", ready=False)
        self.db.add(host)
        self.db.flush()
        invitation = self._issue_invitation(squad)
        self.db.flush()
        return SquadCreated(squad=self._view(squad), invitation=invitation)

    @transaction
    def join_squad(self, body: SquadJoin) -> SquadView:
        lookup = self.db.scalar(select(SquadInvitation).filter_by(token_hash=token_hash(body.token)))
        if not lookup:
            raise CommerceError("INVITATION_INVALID", "This invitation link is not valid.", 404)
        squad = self._squad(lookup.squad_id, lock=True)
        invitation = self.db.scalar(
            select(SquadInvitation).filter_by(id=lookup.id, squad_id=squad.id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if not invitation or invitation.token_hash != token_hash(body.token):
            raise CommerceError("INVITATION_INVALID", "This invitation link is not valid.", 404)
        if invitation.revoked_at:
            raise CommerceError("INVITATION_REVOKED", "This invitation has been revoked.", 410)
        if utc(invitation.expires_at) <= now():
            raise CommerceError("INVITATION_EXPIRED", "This invitation has expired. Ask the host for a new link.", 410)
        if invitation.uses >= invitation.max_uses:
            raise CommerceError("INVITATION_EXHAUSTED", "This invitation has been used too many times.", 410)
        self._require_open(squad)
        existing = self.db.scalar(
            select(SquadMember).filter_by(squad_id=squad.id, user_id=self.user.id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if existing:
            if existing.status == "active":
                return self._view(squad)
            raise CommerceError("MEMBERSHIP_REVOKED", "You cannot rejoin this squad.", 403)
        if len(self._members(squad)) >= MAX_SQUAD_MEMBERS:
            raise CommerceError("SQUAD_FULL", "This squad already has the maximum number of members.", 409)
        profile = self._profile(self.user.id)
        if profile is None or not profile.diet or not profile.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Complete your saved diet and spending limit before joining.", 422)
        member = SquadMember(squad_id=squad.id, user_id=self.user.id, role="member", status="active", ready=False)
        self.db.add(member)
        invitation.uses += 1
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    def _view(self, squad):
        membership = self._membership(squad)
        members = self._members(squad)
        profiles = self._profiles(members)
        policies = {member.id: self._policy(profiles.get(member.user_id), member) for member in members}
        items_map = self._items(squad.id)
        dish_ids = {dish_id for lines in items_map.values() for dish_id in lines}
        dishes = self._dishes(dish_ids)
        store = self.store(squad.restaurant_id) if squad.restaurant_id else None
        destination = self._squad_destination(squad)
        item_views = []
        bill_members = []
        item_views_by_member = {}
        total = 0
        portions = 0
        problems = set()
        all_items_eligible = True
        for member in members:
            profile = profiles.get(member.user_id)
            policy = policies[member.id]
            lines = items_map.get(member.id, {})
            bill_items = []
            subtotal = 0
            member_views = []
            for dish_id in sorted(lines):
                dish = dishes[dish_id]
                quantity = lines[dish_id]
                info = inspect_dish_policy(
                    store, dish, diet=policy.diet, allergens=policy.allergens,
                    budget_paise=policy.budget_paise, destination=destination,
                ) if store else None
                if info is None:
                    raise CommerceError("RESTAURANT_REQUIRED", "The host has not chosen a restaurant yet.", 409)
                subtotal += info.price_paise * quantity
                portions += quantity
                if info.conflicts:
                    problems.update(info.conflicts)
                if not info.available:
                    problems.add("RESTAURANT_CLOSED")
                if not info.eligible:
                    all_items_eligible = False
                view = SquadItemView(
                    **info.model_dump(), quantity=quantity, subtotal_paise=info.price_paise * quantity,
                    member_id=member.id, member_name=self._display_name(profile, member.role),
                    is_you=member.user_id == self.user.id,
                )
                member_views.append(view)
                item_views.append(view)
                bill_items.append(SquadBillItemView(
                    dish_id=dish.id, name=dish.name, unit_price_paise=info.price_paise,
                    quantity=quantity, subtotal_paise=info.price_paise * quantity,
                ))
            binding = self._binding(squad, member, lines, policy)
            over_budget = subtotal > policy.budget_paise
            budget_approved = over_budget and self._approved(member, binding)
            if over_budget and not budget_approved:
                problems.add("BUDGET_EXCEEDED")
            bill_members.append(SquadBillMemberView(
                member_id=member.id, display_name=self._display_name(profile, member.role),
                is_you=member.user_id == self.user.id, items=bill_items, subtotal_paise=subtotal,
                delivery_share_paise=0, share_paise=subtotal, budget_paise=policy.budget_paise,
                remaining_paise=policy.budget_paise - subtotal, over_budget=over_budget,
                budget_approved=budget_approved,
            ))
            item_views_by_member[member.id] = member_views
        total = sum(member.subtotal_paise for member in bill_members)
        bill = SquadBillView(members=bill_members, total_paise=total, delivery_total_paise=0)
        eta = None
        if store and dish_ids:
            prep = max(dishes[dish_id].prep_minutes for dish_id in dish_ids)
            eta = estimate(store, destination, prep)
        cart = SquadCartView(
            restaurant_id=squad.restaurant_id, destination_city=squad.city, items=item_views,
            total_paise=total, portions=portions, eta=eta, problems=sorted(problems),
        )
        order = self._active_order(squad.id)
        stage = squad.checkout_stage if squad.status != "placed" else "placed"
        if stage == "reviewing" and not self._latest_reviewing_confirmation(squad):
            stage = "collecting"
        all_ready = bool(members) and all(member.ready for member in members)
        all_have_items = all(bool(items_map.get(member.id)) for member in members)
        can_checkout = (
            membership.role == "host" and squad.status == "open" and squad.restaurant_id is not None
            and order is None and all_ready and all_have_items and all_items_eligible
            and "BUDGET_EXCEEDED" not in problems and not problems
        )
        return SquadView(
            id=squad.id, name=squad.name, status=squad.status, city=squad.city, version=squad.version,
            role=membership.role, is_host=membership.role == "host", checkout_stage=stage,
            restaurant=describe(store) if store else None,
            members=[SquadMemberView(
                id=member.id, display_name=self._display_name(profiles.get(member.user_id), member.role),
                role=member.role, is_you=member.user_id == self.user.id, ready=member.ready,
                has_items=bool(items_map.get(member.id)),
                preferences=(
                    self._preferences_view(profiles.get(member.user_id), member)
                    if member.user_id == self.user.id
                    else self._effective_preferences_view(policies[member.id])
                ),
                subtotal_paise=next((b.subtotal_paise for b in bill_members if b.member_id == member.id), 0),
                remaining_paise=next((b.remaining_paise for b in bill_members if b.member_id == member.id), 0),
                over_budget=next((b.over_budget for b in bill_members if b.member_id == member.id), False),
                budget_approved=next((b.budget_approved for b in bill_members if b.member_id == member.id), False),
            ) for member in members],
            cart=cart, bill=bill, order_id=order.id if order else None,
            can_leave=membership.role != "host" and squad.status == "open",
            can_close=membership.role == "host" and squad.status == "open",
            can_checkout=can_checkout, allergen_notice=ALLERGEN_NOTICE,
        )

    @transaction
    def squad_view(self, squad_id: UUID) -> SquadView:
        squad = self._squad(squad_id)
        return self._view(squad)

    @transaction
    def update_preferences(self, squad_id: UUID, body: SquadPreferenceEdit) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad, lock=True)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        profile = self._profile(self.user.id)
        if profile is None or not profile.diet or not profile.budget_paise:
            raise CommerceError("PROFILE_INCOMPLETE", "Complete your saved diet and spending limit first.", 422)
        if body.diet is not None and stricter(profile.diet, body.diet) != body.diet:
            raise CommerceError("DIET_CONFLICT", "Squad diet cannot be less strict than your saved diet.", 422)
        if body.budget is not None:
            requested = int(body.budget * 100)
            if requested > profile.budget_paise:
                raise CommerceError("BUDGET_ABOVE_SAVED", "Squad budget cannot exceed your saved spending limit.", 422)
        member.diet = body.diet
        member.extra_allergens = list(body.extra_allergens) if body.extra_allergens else None
        member.budget_paise = int(body.budget * 100) if body.budget is not None else None
        member.spice_level = body.spice_level
        member.ready = False
        member.approval_hash = None
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    @transaction
    def mark_ready(self, squad_id: UUID, body: SquadReady) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        if member.ready == body.ready:
            return self._view(squad)
        if body.ready:
            if not squad.restaurant_id:
                raise CommerceError("RESTAURANT_REQUIRED", "Wait for the host to choose a restaurant.", 409)
            members = self._members(squad)
            policies = {m.id: self._policy(self._profile(m.user_id), m) for m in members}
            items_map = self._items(squad.id)
            lines = items_map.get(member.id, {})
            if not lines:
                raise CommerceError("EMPTY_SELECTION", "Choose at least one dish before marking ready.", 409)
            store = self.store(squad.restaurant_id)
            destination = self._squad_destination(squad)
            dishes = self._validate_lines(squad, store, policies, {member.id: lines}, [member], destination)
            policy = policies[member.id]
            subtotal = sum(dishes[dish_id].price_paise * quantity for dish_id, quantity in lines.items())
            self._check_budget(squad, member, lines, policy, subtotal, body.budget_approval)
        member.ready = body.ready
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    @transaction
    def leave_squad(self, squad_id: UUID, body: SquadVersionBody) -> SquadLeft:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        if member.role == "host":
            raise CommerceError("HOST_CANNOT_LEAVE", "Close the squad instead of leaving it.", 409)
        self.db.execute(delete(SquadCartItem).filter_by(squad_id=squad.id, member_id=member.id))
        member.status = "left"
        member.ready = False
        member.approval_hash = None
        self._touch(squad)
        self.db.flush()
        return SquadLeft()

    @transaction
    def remove_member(self, squad_id: UUID, member_id: UUID, body: SquadVersionBody) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        host = self._host(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        target = self.db.scalar(
            select(SquadMember).filter_by(id=member_id, squad_id=squad.id, status="active")
            .with_for_update().execution_options(populate_existing=True)
        )
        if not target:
            raise CommerceError("MEMBER_NOT_FOUND", "Member not found.", 404)
        if target.role == "host" or target.user_id == squad.host_id:
            raise CommerceError("CANNOT_REMOVE_HOST", "The host cannot be removed.", 409)
        self.db.execute(delete(SquadCartItem).filter_by(squad_id=squad.id, member_id=target.id))
        target.status = "removed"
        target.ready = False
        target.approval_hash = None
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    @transaction
    def close_squad(self, squad_id: UUID, body: SquadVersionBody) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        squad.status = "closed"
        self._touch(squad)
        self.db.execute(
            update(SquadInvitation).where(SquadInvitation.squad_id == squad.id, SquadInvitation.revoked_at.is_(None))
            .values(revoked_at=now())
        )
        self.db.flush()
        return self._view(squad)

    @transaction
    def list_invitations(self, squad_id: UUID) -> list[InvitationView]:
        squad = self._squad(squad_id)
        self._host(squad)
        rows = self.db.scalars(
            select(SquadInvitation).filter_by(squad_id=squad.id).order_by(SquadInvitation.created_at.desc())
        ).all()
        return [self._invitation_view(row) for row in rows]

    @transaction
    def create_invitation(self, squad_id: UUID) -> InvitationCreated:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        self._require_open(squad)
        active_count = sum(
            1 for row in self.db.scalars(select(SquadInvitation).filter_by(squad_id=squad.id)).all()
            if self._invitation_view(row).active
        )
        if active_count >= MAX_ACTIVE_INVITATIONS:
            raise CommerceError("INVITATION_LIMIT", "Revoke an old invitation before creating another.", 409)
        invitation = self._issue_invitation(squad)
        self.db.flush()
        return invitation

    @transaction
    def revoke_invitation(self, squad_id: UUID, invitation_id: UUID) -> InvitationView:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        invitation = self.db.scalar(
            select(SquadInvitation).filter_by(id=invitation_id, squad_id=squad.id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if not invitation:
            raise CommerceError("INVITATION_NOT_FOUND", "Invitation not found.", 404)
        if not invitation.revoked_at:
            invitation.revoked_at = now()
            self.db.flush()
        return self._invitation_view(invitation)

    @transaction
    def set_restaurant(self, squad_id: UUID, body: SquadRestaurant) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        store = self.store(body.restaurant_id)
        if store.city != squad.city:
            raise CommerceError("DELIVERY_CITY_MISMATCH", "Choose a restaurant in the squad delivery city.", 409)
        if not store.is_open:
            raise CommerceError("RESTAURANT_CLOSED", "That restaurant is closed right now.", 409)
        if squad.restaurant_id == store.id:
            return self._view(squad)
        existing_count = self.db.scalar(select(func.count()).select_from(SquadCartItem).filter_by(squad_id=squad.id))
        if existing_count and not body.approve_switch:
            raise CommerceError(
                "SQUAD_SWITCH_REQUIRED",
                "Changing restaurant removes existing squad selections. Review and approve this change.", 409,
                restaurant_id=store.id, current_restaurant_id=squad.restaurant_id,
                affected_items=existing_count, squad_version=squad.version,
            )
        if existing_count and body.squad_version is None:
            raise CommerceError("STALE_SQUAD", "Refresh the squad before changing restaurant.", 409,
                                squad_version=squad.version)
        if existing_count:
            self.db.execute(delete(SquadCartItem).filter_by(squad_id=squad.id))
            for member in self._members(squad):
                member.ready = False
                member.approval_hash = None
        squad.restaurant_id = store.id
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    def _write_member_lines(self, squad, member, proposed):
        self.db.execute(delete(SquadCartItem).filter_by(squad_id=squad.id, member_id=member.id))
        self.db.add_all(
            SquadCartItem(squad_id=squad.id, member_id=member.id, dish_id=dish_id, quantity=quantity)
            for dish_id, quantity in sorted(proposed.items())
        )

    def _member_cart_change(self, squad, member, proposed, body):
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        if sum(proposed.values()) > MAX_MEMBER_PORTIONS or any(q < 1 or q > 50 for q in proposed.values()):
            raise CommerceError("QUANTITY_LIMIT", "Use between one and 50 portions per member.", 422)
        current_map = self._items(squad.id)
        total_portions = sum(sum(lines.values()) for owner, lines in current_map.items() if owner != member.id)
        if total_portions + sum(proposed.values()) > MAX_SQUAD_PORTIONS:
            raise CommerceError("SQUAD_QUANTITY_LIMIT", "This squad cart is at its portion limit.", 409)
        if not squad.restaurant_id:
            raise CommerceError("RESTAURANT_REQUIRED", "Wait for the host to choose a restaurant.", 409)
        store = self.store(squad.restaurant_id)
        profile = self._profile(self.user.id)
        policy = self._policy(profile, member)
        destination = self._squad_destination(squad)
        dishes = self._validate_lines(squad, store, {member.id: policy}, {member.id: proposed}, [member], destination,
                                      lock=True)
        subtotal = sum(dishes[dish_id].price_paise * quantity for dish_id, quantity in proposed.items())
        self._check_budget(squad, member, proposed, policy, subtotal, body.budget_approval)
        member.ready = False
        self._write_member_lines(squad, member, proposed)
        self._touch(squad)
        self.db.flush()
        return self._view(squad)

    @transaction
    def add_item(self, squad_id: UUID, body: SquadAdd) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        proposed = self._member_items(squad.id, member.id)
        proposed[body.dish_id] = proposed.get(body.dish_id, 0) + body.quantity
        return self._member_cart_change(squad, member, proposed, body)

    @transaction
    def change_item(self, squad_id: UUID, dish_id: str, body: SquadChange) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        proposed = self._member_items(squad.id, member.id)
        if dish_id not in proposed:
            raise CommerceError("ITEM_NOT_FOUND", "This dish is not in your squad selection.", 404)
        proposed[dish_id] = body.quantity
        return self._member_cart_change(squad, member, proposed, body)

    @transaction
    def remove_item(self, squad_id: UUID, dish_id: str, body: SquadRemove) -> SquadView:
        squad = self._squad(squad_id, lock=True)
        member = self._membership(squad)
        self._require_open(squad)
        self._check_version(squad, body.squad_version)
        proposed = self._member_items(squad.id, member.id)
        if dish_id not in proposed:
            raise CommerceError("ITEM_NOT_FOUND", "This dish is not in your squad selection.", 404)
        del proposed[dish_id]
        share_body = SquadChange(quantity=1, squad_version=body.squad_version)
        return self._member_cart_change(squad, member, proposed, share_body)

    @staticmethod
    def _sort_dish_key(dish, member_dish_ids, policy):
        return (not dish.eligible, dish.spice_level != policy.spice_level, dish.price_paise,
                -dish.rating, dish.dish_id)

    def recommendations(self, squad_id: UUID) -> SquadRecommendations:
        squad = self._squad(squad_id)
        self._membership(squad)
        members = self._members(squad)
        if not members:
            raise CommerceError("SQUAD_NOT_FOUND", "Squad not found.", 404)
        profiles = self._profiles(members)
        policies = {member.id: self._policy(profiles.get(member.user_id), member) for member in members}
        destination = self._squad_destination(squad)
        stores = self.db.scalars(
            select(Restaurant).filter_by(city=squad.city, is_open=True).order_by(Restaurant.id)
        ).all()
        if not stores:
            return SquadRecommendations(
                restaurants=[], total=0, conflicts=[], allergen_notice=ALLERGEN_NOTICE,
                reason="No open restaurants are available in " + squad.city + " right now.",
            )
        dish_rows = self.db.scalars(
            select(Dish).where(Dish.restaurant_id.in_([store.id for store in stores]))
            .options(selectinload(Dish.allergens)).order_by(Dish.id)
        ).all()
        dishes_by_store = {}
        for dish in dish_rows:
            dishes_by_store.setdefault(dish.restaurant_id, []).append(dish)
        recommendations = []
        any_compatible = {member.id: False for member in members}
        any_budget_fit = {member.id: False for member in members}
        for store in stores:
            dishes = dishes_by_store.get(store.id, [])
            support = []
            qualified = True
            eligible_union = set()
            for member in members:
                policy = policies[member.id]
                eligible = []
                for dish in dishes:
                    info = inspect_dish_policy(
                        store, dish, diet=policy.diet, allergens=policy.allergens,
                        budget_paise=policy.budget_paise, destination=destination,
                    )
                    if info.eligible:
                        eligible.append((dish, info))
                fit = [(dish, info) for dish, info in eligible if info.within_budget]
                if eligible:
                    any_compatible[member.id] = True
                if fit:
                    any_budget_fit[member.id] = True
                if not fit:
                    qualified = False
                eligible_union.update(dish.id for dish, _ in fit)
                pick = sorted(fit, key=lambda pair: self._sort_dish_key(pair[1], None, policy))[:3]
                support.append(SquadMemberSupport(
                    member_id=member.id, display_name=self._display_name(profiles.get(member.user_id), member.role),
                    is_you=member.user_id == self.user.id, eligible_count=len(eligible),
                    budget_fit_count=len(fit), top_dishes=[info for _, info in pick],
                ))
            if not qualified:
                continue
            eta_minutes = max(item.eta.minutes for member_support in support for item in member_support.top_dishes)
            variety = len(eligible_union)
            why = [
                "Satisfies all " + str(len(members)) + " member" + ("" if len(members) == 1 else "s") +
                " with eligible choices inside each budget",
                "Rated " + str(store.rating) + "/5 · up to " + str(eta_minutes) + " min estimated delivery",
                str(variety) + " eligible dish option" + ("" if variety == 1 else "s") + " across the squad",
            ]
            recommendations.append(((
                -min(item.budget_fit_count for item in support),
                -variety,
                eta_minutes,
                -store.rating,
                -sum(
                    0 if policy.spice_level is None else min(abs(dish.spice_level - policy.spice_level)
                                                              for dish, _ in [
                                                                  (dish, info) for dish in dishes
                                                                  for info in [inspect_dish_policy(
                                                                      store, dish, diet=policy.diet,
                                                                      allergens=policy.allergens,
                                                                      budget_paise=policy.budget_paise,
                                                                      destination=destination,
                                                                  )]
                                                                  if info.eligible and info.within_budget
                                                              ] or [(None, None)])
                    for member in members for policy in [policies[member.id]]
                ),
                store.id,
            ), SquadRecommendation(
                restaurant=describe(store), why=why, eta_minutes=eta_minutes, variety_count=variety,
                member_support=support,
            )))
        recommendations.sort(key=lambda pair: pair[0])
        ranked = [item for _, item in recommendations[:12]]
        conflicts = []
        if not ranked:
            for member in members:
                reasons = []
                if not any_compatible[member.id]:
                    reasons.append("NO_COMPATIBLE_CHOICES")
                elif not any_budget_fit[member.id]:
                    reasons.append("NO_CHOICES_WITHIN_BUDGET")
                else:
                    reasons.append("NO_SHARED_RESTAURANT")
                conflicts.append(SquadConflict(
                    member_id=member.id, display_name=self._display_name(profiles.get(member.user_id), member.role),
                    is_you=member.user_id == self.user.id, reasons=reasons,
                ))
        return SquadRecommendations(
            restaurants=ranked, total=len(ranked), conflicts=conflicts, allergen_notice=ALLERGEN_NOTICE,
            reason=None if ranked else "No open restaurant satisfies every member's diet, allergen and budget limits. "
                                      "We will not relax those restrictions.",
        )

    def squad_menu(self, squad_id: UUID) -> SquadMenuView:
        squad = self._squad(squad_id)
        member = self._membership(squad)
        if not squad.restaurant_id:
            raise CommerceError("RESTAURANT_REQUIRED", "The host has not chosen a restaurant yet.", 409)
        store = self.store(squad.restaurant_id)
        profile = self._profile(self.user.id)
        policy = self._policy(profile, member)
        destination = self._squad_destination(squad)
        dishes = self.db.scalars(
            select(Dish).where(Dish.restaurant_id == store.id).options(selectinload(Dish.allergens)).order_by(Dish.id)
        ).all()
        views = []
        for dish in dishes:
            info = inspect_dish_policy(
                store, dish, diet=policy.diet, allergens=policy.allergens,
                budget_paise=policy.budget_paise, destination=destination,
            )
            views.append(info)
        views.sort(key=lambda item: self._sort_dish_key(item, None, policy))
        existing = self._member_items(squad.id, member.id)
        subtotal = 0
        if existing:
            dish_map = {dish.id: dish for dish in dishes}
            subtotal = sum(
                dish_map[dish_id].price_paise * quantity for dish_id, quantity in existing.items()
            )
        return SquadMenuView(
            restaurant=describe(store), dishes=views, total=len(views),
            member_budget_paise=policy.budget_paise,
            member_remaining_paise=policy.budget_paise - subtotal, allergen_notice=ALLERGEN_NOTICE,
        )

    def _checkout_context(self, squad, lock=False) -> CheckoutContext:
        self._require_open(squad)
        if not squad.restaurant_id:
            raise CommerceError("RESTAURANT_REQUIRED", "Choose a restaurant before checkout.", 409)
        store = self.store(squad.restaurant_id, lock=lock)
        if not store.is_open:
            raise CommerceError("RESTAURANT_CLOSED", "The selected restaurant is closed now.", 409)
        if store.city != squad.city:
            raise CommerceError("DELIVERY_CITY_MISMATCH", "The selected restaurant is outside the squad city.", 409)
        destination = self._checkout_destination(squad)
        members = self._members(squad)
        profiles = self._profiles(members)
        policies = {}
        for member in members:
            profile = profiles.get(member.user_id)
            if profile is None or not profile.diet or not profile.budget_paise:
                raise CommerceError("PROFILE_INCOMPLETE", "A member needs a saved diet and spending limit.", 422)
            policies[member.id] = self._policy(profile, member)
        items_map = self._items(squad.id)
        not_ready = [self._display_name(profiles.get(m.user_id), m.role) for m in members if not m.ready]
        if not_ready:
            raise CommerceError("MEMBERS_NOT_READY", "Every member must mark their selection ready first.", 409,
                                not_ready=not_ready)
        missing = [self._display_name(profiles.get(m.user_id), m.role) for m in members if not items_map.get(m.id)]
        if missing:
            raise CommerceError("EMPTY_SELECTION", "Every member needs at least one dish.", 409, members=missing)
        dishes = self._validate_lines(squad, store, policies, items_map, members, destination, lock=lock)
        bill_members = []
        member_roles = {member.id: member.role for member in members}
        total = 0
        for member in members:
            lines = items_map[member.id]
            policy = policies[member.id]
            items = []
            subtotal = 0
            for dish_id in sorted(lines):
                dish = dishes[dish_id]
                quantity = lines[dish_id]
                items.append(SquadBillItemView(
                    dish_id=dish.id, name=dish.name, unit_price_paise=dish.price_paise,
                    quantity=quantity, subtotal_paise=dish.price_paise * quantity,
                ))
                subtotal += dish.price_paise * quantity
            binding = self._binding(squad, member, lines, policy)
            over = subtotal > policy.budget_paise
            approved = over and self._approved(member, binding)
            if over and not approved:
                raise CommerceError(
                    "BUDGET_EXCEEDED",
                    "A member's squad share exceeds their budget. Ask them to edit it or approve it explicitly.",
                    409, member_id=str(member.id),
                    display_name=self._display_name(profiles.get(member.user_id), member.role),
                    proposed_total_paise=subtotal, budget_paise=policy.budget_paise,
                    excess_paise=subtotal - policy.budget_paise, squad_version=squad.version,
                )
            total += subtotal
            bill_members.append(SquadBillMemberView(
                member_id=member.id, display_name=self._display_name(profiles.get(member.user_id), member.role),
                is_you=member.user_id == self.user.id, items=items, subtotal_paise=subtotal,
                delivery_share_paise=0, share_paise=subtotal, budget_paise=policy.budget_paise,
                remaining_paise=policy.budget_paise - subtotal, over_budget=over, budget_approved=approved,
            ))
        if sum(member.share_paise for member in bill_members) != total:
            raise RuntimeError("Squad bill split mismatch")
        prep = max(dishes[dish_id].prep_minutes for dish_id in dishes)
        eta = estimate(store, destination, prep)
        bill = SquadBillView(members=bill_members, total_paise=total, delivery_total_paise=0)
        canonical = {
            "squad_id": str(squad.id), "squad_version": squad.version, "restaurant_id": store.id,
            "destination": destination.model_dump(mode="json"), "total_paise": total,
            "members": [
                {
                    "member_id": str(member.member_id), "role": member_roles[member.member_id],
                    "policy": {
                        "diet": policies[member.member_id].diet,
                        "allergens": sorted(policies[member.member_id].allergens),
                        "budget_paise": policies[member.member_id].budget_paise,
                    },
                    "subtotal_paise": member.subtotal_paise,
                    "budget_approved": member.budget_approved,
                    "items": [
                        {"dish_id": item.dish_id, "unit_price_paise": item.unit_price_paise,
                         "quantity": item.quantity, "subtotal_paise": item.subtotal_paise}
                        for item in member.items
                    ],
                }
                for member in bill_members
            ],
        }
        return CheckoutContext(store=store, destination=destination, eta=eta, bill=bill,
                               total_paise=total, snapshot_hash=digest(canonical))

    @transaction
    def preview_checkout(self, squad_id: UUID) -> SquadCheckoutPreview:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        self._require_open(squad)
        if self._active_order(squad.id):
            raise CommerceError("SQUAD_ALREADY_PLACED", "This squad already has an order.", 409)
        context = self._checkout_context(squad, lock=True)
        instant = now()
        confirmation = SquadCheckoutConfirmation(
            squad_id=squad.id, host_id=self.user.id, squad_version=squad.version,
            snapshot_hash=context.snapshot_hash, amount_paise=context.total_paise,
            created_at=instant, expires_at=instant + CONFIRMATION_TTL,
            requires_extra_approval=context.total_paise > 200000,
        )
        self.db.add(confirmation)
        self.db.flush()
        squad.latest_confirmation_id = confirmation.id
        squad.checkout_stage = "reviewing"
        self.db.flush()
        store_info = describe(context.store)
        return SquadCheckoutPreview(
            confirmation_id=confirmation.id, expires_at=confirmation.expires_at,
            requires_extra_approval=confirmation.requires_extra_approval, squad_version=squad.version,
            restaurant=store_info,
            destination=SquadDestination(city=context.destination.city, address=context.destination.address),
            members=context.bill.members, total_paise=context.total_paise,
            delivery_total_paise=0, eta=context.eta, billing_simulated=True,
            allergen_notice=ALLERGEN_NOTICE,
        )

    def _order_q(self, squad_id):
        return select(Order).filter_by(squad_id=squad_id).with_for_update().execution_options(populate_existing=True)

    @staticmethod
    def _order_key(body, confirmation_id):
        return "squad:" + (body.idempotency_key or str(confirmation_id))

    @transaction
    def place_checkout(self, squad_id: UUID, body: SquadPlace):
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        if body.confirmation_id is None:
            raise CommerceError("CONFIRMATION_REQUIRED", "Preview and explicitly confirm the group order first.", 422)
        existing = self.db.scalar(self._order_q(squad.id))
        if existing:
            if existing.squad_confirmation_id == body.confirmation_id:
                return self._squad_order_view(existing, squad, self._membership(squad))
            if body.idempotency_key and existing.placement_key == self._order_key(body, body.confirmation_id):
                raise CommerceError("KEY_CONFLICT", "This retry key belongs to another preview.", 409)
            raise CommerceError("SQUAD_ALREADY_PLACED", "This squad already has an order.", 409)
        self._require_open(squad)
        confirmation = self.db.scalar(
            select(SquadCheckoutConfirmation).filter_by(
                id=body.confirmation_id, squad_id=squad.id, host_id=self.user.id
            ).with_for_update().execution_options(populate_existing=True)
        )
        if not confirmation:
            raise CommerceError("INVALID_CONFIRMATION", "Preview the group order again.", 404)
        if confirmation.consumed_at:
            raise CommerceError("CONFIRMATION_USED", "This confirmation has already been used.")
        instant = now()
        if utc(confirmation.expires_at) <= instant:
            raise CommerceError("CONFIRMATION_EXPIRED", "Preview again for a fresh confirmation.", 410)
        if (confirmation.id != squad.latest_confirmation_id or confirmation.squad_version != squad.version):
            raise CommerceError("STALE_CONFIRMATION", "A member edit, restaurant change or profile change requires a new preview.")
        context = self._checkout_context(squad, lock=True)
        if context.total_paise != confirmation.amount_paise or context.snapshot_hash != confirmation.snapshot_hash:
            raise CommerceError("STALE_CONFIRMATION", "The selections, prices or destination changed. Preview again.")
        if confirmation.requires_extra_approval:
            if not confirmation.challenge_hash and not body.challenge_id:
                challenge = secrets.token_urlsafe(32)
                confirmation.challenge_hash = digest([str(confirmation.id), challenge])
                self.db.flush()
                return Challenge(
                    confirmation_id=confirmation.id, challenge_id=challenge,
                    amount_paise=context.total_paise, expires_at=utc(confirmation.expires_at),
                )
            if not body.challenge_id or not confirmation.challenge_hash or not hmac.compare_digest(
                confirmation.challenge_hash, digest([str(confirmation.id), body.challenge_id])
            ):
                raise CommerceError("INVALID_CHALLENGE", "Supply the second approval or request a new preview.")
            confirmation.extra_approved_at = instant
        elif body.challenge_id:
            raise CommerceError("UNEXPECTED_CHALLENGE", "Confirm the current ordinary preview.")
        claimed = self.db.scalar(
            update(SquadCheckoutConfirmation)
            .where(SquadCheckoutConfirmation.id == confirmation.id,
                   SquadCheckoutConfirmation.squad_id == squad.id,
                   SquadCheckoutConfirmation.consumed_at.is_(None),
                   SquadCheckoutConfirmation.expires_at > instant)
            .values(consumed_at=instant).returning(SquadCheckoutConfirmation.id)
            .execution_options(synchronize_session=False)
        )
        if claimed is None:
            raise CommerceError("CONFIRMATION_USED", "This confirmation was already consumed.")
        try:
            order = Order(
                user_id=self.user.id, restaurant_id=context.store.id, confirmation_id=None,
                squad_id=squad.id, squad_confirmation_id=confirmation.id,
                placement_key=self._order_key(body, confirmation.id),
                address_snapshot=context.destination.model_dump_json(),
                total_paise=context.total_paise, status=STAGES[0], created_at=instant,
                simulation={"seconds": list(settings.order_stage_seconds), "eta": context.eta.model_dump()},
            )
            self.db.add(order)
            self.db.flush()
            aggregated = {}
            for member_bill in context.bill.members:
                member = self.db.get(SquadMember, member_bill.member_id)
                self.db.add(SquadOrderAllocation(
                    order_id=order.id, member_id=member_bill.member_id,
                    display_name_snapshot=member_bill.display_name,
                    subtotal_paise=member_bill.subtotal_paise, delivery_share_paise=0,
                    share_paise=member_bill.share_paise, budget_paise=member_bill.budget_paise,
                ))
                for item in member_bill.items:
                    self.db.add(SquadOrderItem(
                        order_id=order.id, member_id=member_bill.member_id, dish_id=item.dish_id,
                        name_snapshot=item.name, unit_price_paise=item.unit_price_paise,
                        quantity=item.quantity, subtotal_paise=item.subtotal_paise,
                    ))
                    if item.dish_id not in aggregated:
                        aggregated[item.dish_id] = [item, 0]
                    aggregated[item.dish_id][1] += item.quantity
            self.db.add_all(
                OrderItem(order_id=order.id, dish_id=item.dish_id, name_snapshot=item.name,
                          unit_price_paise=item.unit_price_paise, quantity=quantity)
                for item, quantity in aggregated.values()
            )
            self.record_status(order, STAGES[0], instant)
            squad.status = "placed"
            squad.checkout_stage = "placed"
            squad.latest_confirmation_id = None
            squad.version += 1
            self.db.execute(
                update(SquadInvitation).where(SquadInvitation.squad_id == squad.id,
                                              SquadInvitation.revoked_at.is_(None))
                .values(revoked_at=instant)
            )
            self.db.flush()
        except IntegrityError:
            raise CommerceError("SQUAD_ALREADY_PLACED", "This squad already has an order.", 409) from None
        return self._squad_order_view(order, squad, self._membership(squad))

    @transaction
    def squad_order(self, squad_id: UUID) -> SquadOrderView:
        squad = self._squad(squad_id)
        membership = self._membership(squad)
        order = self.db.scalar(self._order_q(squad.id))
        if not order:
            raise CommerceError("ORDER_NOT_FOUND", "This squad has no order yet.", 404)
        self.reconcile(order, now())
        self.db.flush()
        return self._squad_order_view(order, squad, membership)

    def _squad_order_view(self, order, squad, membership):
        store = self.store(order.restaurant_id)
        history = self.db.scalars(
            select(OrderStatusEvent).filter_by(order_id=order.id).order_by(OrderStatusEvent.created_at)
        ).all()
        history.sort(key=lambda event: STAGES.index(event.status) if event.status in STAGES else len(STAGES))
        allocations = self.db.scalars(
            select(SquadOrderAllocation).filter_by(order_id=order.id)
            .order_by(SquadOrderAllocation.member_id)
        ).all()
        member_ids = {allocation.member_id for allocation in allocations}
        member_user_map = {}
        members = self._members(squad, active_only=False)
        for member in members:
            if member.id in member_ids:
                member_user_map[member.id] = member
        dest = Destination.model_validate_json(order.address_snapshot)
        is_host = membership.role == "host"
        allocation_views = []
        for allocation in allocations:
            items = self.db.scalars(
                select(SquadOrderItem).filter_by(order_id=order.id, member_id=allocation.member_id)
                .order_by(SquadOrderItem.dish_id)
            ).all()
            owner = member_user_map.get(allocation.member_id)
            allocation_views.append(SquadOrderAllocationView(
                member_id=allocation.member_id, display_name=allocation.display_name_snapshot,
                is_you=bool(owner and owner.user_id == self.user.id),
                items=[SquadOrderItemView(
                    dish_id=item.dish_id, name=item.name_snapshot, unit_price_paise=item.unit_price_paise,
                    quantity=item.quantity, subtotal_paise=item.subtotal_paise,
                ) for item in items],
                subtotal_paise=allocation.subtotal_paise,
                delivery_share_paise=allocation.delivery_share_paise,
                share_paise=allocation.share_paise, budget_paise=allocation.budget_paise,
            ))
        return SquadOrderView(
            order_id=order.id, restaurant_id=order.restaurant_id, restaurant=describe(store),
            status=order.status,
            destination=SquadDestination(city=dest.city, address=dest.address if is_host else None),
            total_paise=order.total_paise, allocations=allocation_views,
            history=[Event(status=event.status, at=utc(event.created_at)) for event in history],
            can_cancel=is_host and order.status in STAGES[:2],
            eta=(order.simulation or {}).get("eta"), billing_simulated=True,
            allergen_notice=ALLERGEN_NOTICE,
        )

    @transaction
    def preview_cancel(self, squad_id: UUID) -> SquadCancelPreview:
        squad = self._squad(squad_id, lock=True)
        self._host(squad)
        order = self.db.scalar(self._order_q(squad.id))
        if not order:
            raise CommerceError("ORDER_NOT_FOUND", "This squad has no order yet.", 404)
        instant = now()
        self.reconcile(order, instant)
        if order.status not in STAGES[:2]:
            raise CommerceError("TOO_LATE_TO_CANCEL", "Preparation has already begun.", 409, status_now=order.status)
        confirmation = SquadCancelConfirmation(
            squad_id=squad.id, order_id=order.id, host_id=self.user.id, order_status=order.status,
            created_at=instant, expires_at=instant + CONFIRMATION_TTL,
        )
        self.db.add(confirmation)
        self.db.flush()
        return SquadCancelPreview(
            confirmation_id=confirmation.id, expires_at=confirmation.expires_at,
            order_id=order.id, status=order.status,
        )

    @transaction
    def cancel_group_order(self, squad_id: UUID, body: SquadCancel) -> SquadOrderView:
        squad = self._squad(squad_id, lock=True)
        membership = self._host(squad)
        order = self.db.scalar(self._order_q(squad.id))
        if not order:
            raise CommerceError("ORDER_NOT_FOUND", "This squad has no order yet.", 404)
        instant = now()
        self.reconcile(order, instant)
        if order.status == CANCELLED:
            self.db.flush()
            return self._squad_order_view(order, squad, membership)
        confirmation = self.db.scalar(
            select(SquadCancelConfirmation).filter_by(
                id=body.confirmation_id, squad_id=squad.id, order_id=order.id, host_id=self.user.id
            ).with_for_update().execution_options(populate_existing=True)
        )
        if not confirmation:
            raise CommerceError("INVALID_CONFIRMATION", "Preview the cancellation again.", 404)
        if confirmation.consumed_at:
            raise CommerceError("CONFIRMATION_USED", "This cancellation confirmation was already used.")
        if utc(confirmation.expires_at) <= instant:
            raise CommerceError("CONFIRMATION_EXPIRED", "Preview the cancellation again.", 410)
        if confirmation.order_status != order.status:
            raise CommerceError("STALE_CONFIRMATION", "The order changed. Preview the cancellation again.")
        if order.status not in STAGES[:2]:
            raise CommerceError("TOO_LATE_TO_CANCEL", "Preparation has already begun.", 409, status_now=order.status)
        claimed = self.db.scalar(
            update(SquadCancelConfirmation)
            .where(SquadCancelConfirmation.id == confirmation.id,
                   SquadCancelConfirmation.squad_id == squad.id,
                   SquadCancelConfirmation.consumed_at.is_(None),
                   SquadCancelConfirmation.expires_at > instant)
            .values(consumed_at=instant).returning(SquadCancelConfirmation.id)
            .execution_options(synchronize_session=False)
        )
        if claimed is None:
            raise CommerceError("CONFIRMATION_USED", "This cancellation confirmation was already used.")
        self.record_status(order, CANCELLED, instant)
        self.db.flush()
        return self._squad_order_view(order, squad, membership)
