"""End-to-end Genie Squad security, safety, billing and checkout checks."""
import os
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

import test_foundation as fixtures
from models import (
    Order, OrderItem, Squad, SquadCartItem, SquadCheckoutConfirmation, SquadInvitation,
    SquadMember, SquadOrderAllocation, SquadOrderItem, User,
)

R001 = "R001"
R085 = "R085"
VEG_SAFE = "D0005"      # R001, jain-friendly, no listed allergens
VEG_SAFE_TWO = "D0008"  # R001, veg, no listed allergens
NONVEG_SAFE = "D0002"   # R001, nonveg, no listed allergens


class SquadChecks(fixtures.ApiFixture):
    def setUp(self):
        super().setUp()
        self.host = self.new_user("veg", 500, [], "Host One")
        self.member = self.new_user("veg", 500, [], "Member One")

    def request(self, path, body=None, *, method=None, actor=None, status=200, params=None):
        response = self.client.request(
            method or ("GET" if body is None else "POST"), "/api/" + path,
            json=body, params=params, headers=self.host if actor is None else actor,
        )
        self.assertEqual(response.status_code, status, f"{path} {response.text[:300]}")
        return response.json()

    def new_user(self, diet="veg", budget=500, allergens=None, name=None):
        auth = self.evaluate(diet=diet, budget=budget, allergens=allergens or [])
        if name:
            self.request("profile", {"full_name": name}, method="PATCH", actor=auth)
        return auth

    def create_squad(self, actor=None, name="Friday lunch"):
        return self.request("squads", {"name": name}, actor=actor or self.host, status=201)

    def join(self, token, actor, status=200):
        return self.request("squads/join", {"token": token}, actor=actor, status=status)

    def view(self, squad_id, actor=None):
        return self.request(f"squads/{squad_id}", actor=actor or self.host)

    def set_restaurant(self, squad_id, restaurant_id=R001, *, actor=None, version=None, approve=False, status=200):
        body = {"restaurant_id": restaurant_id, "approve_switch": approve}
        if version is not None:
            body["squad_version"] = version
        return self.request(f"squads/{squad_id}/restaurant", body, method="PUT",
                            actor=actor or self.host, status=status)

    def add(self, squad_id, dish_id, quantity=1, *, actor, version, status=200, **fields):
        return self.request(
            f"squads/{squad_id}/cart/items",
            {"dish_id": dish_id, "quantity": quantity, "squad_version": version, **fields},
            actor=actor, status=status,
        )

    def ready(self, squad_id, actor, version, value=True, status=200, **fields):
        return self.request(f"squads/{squad_id}/ready",
                            {"ready": value, "squad_version": version, **fields}, actor=actor, status=status)

    def mutate(self, model, key, **changes):
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            row = db.get(model, key)
            old = {name: getattr(row, name) for name in changes}
            db.execute(update(model).where(model.id == key).values(**changes))
            db.commit()
        return old

    def test_full_flow_attribution_bill_and_member_tracking(self):
        created = self.create_squad()
        squad = created["squad"]
        squad_id = squad["id"]
        self.assertEqual(squad["role"], "host")
        self.assertTrue(squad["is_host"])
        self.assertEqual(squad["version"], 1)
        self.assertEqual(len(squad["members"]), 1)
        token = created["invitation"]["token"]
        self.assertTrue(created["invitation"]["path"].startswith("/squad/join#"))
        self.assertEqual(created["invitation"]["uses"], 0)

        outsider = self.new_user("veg", name="Outsider")
        self.request(f"squads/{squad_id}", actor=outsider, status=404)

        joined = self.join(token, self.member)
        self.assertEqual(joined["role"], "member")
        self.assertEqual(len(joined["members"]), 2)
        self.assertNotEqual(joined["version"], squad["version"])
        self.assertEqual(self.join(token, self.member)["id"], squad_id)

        # Members only see their own effective rules and display names, never emails.
        self.assertNotIn("email", str(self.view(squad_id, self.member)))
        self.assertTrue(all(m["display_name"] in ("Host One", "Member One")
                            for m in self.view(squad_id, self.member)["members"]))

        current = self.view(squad_id)
        self.set_restaurant(squad_id, R001, version=current["version"])
        current = self.view(squad_id)
        self.add(squad_id, VEG_SAFE, actor=self.member, version=current["version"])
        current = self.view(squad_id)
        self.add(squad_id, VEG_SAFE_TWO, actor=self.host, version=current["version"])
        current = self.view(squad_id)

        self.assertEqual(current["cart"]["restaurant_id"], R001)
        self.assertEqual(current["cart"]["portions"], 2)
        self.assertEqual(len(current["cart"]["items"]), 2)
        by_member = {item["member_id"]: item for item in current["cart"]["items"]}
        host_member = next(m for m in current["members"] if m["role"] == "host")
        guest_member = next(m for m in current["members"] if m["role"] == "member")
        self.assertEqual(by_member[host_member["id"]]["dish_id"], VEG_SAFE_TWO)
        self.assertEqual(by_member[guest_member["id"]]["dish_id"], VEG_SAFE)
        self.assertTrue(by_member[host_member["id"]]["is_you"])
        self.assertFalse(by_member[guest_member["id"]]["is_you"])
        bill = current["bill"]
        self.assertEqual(bill["total_paise"], 28600 + 28600)
        self.assertEqual(sum(m["share_paise"] for m in bill["members"]), bill["total_paise"])
        self.assertEqual(bill["delivery_total_paise"], 0)
        self.assertTrue(bill["billing_simulated"])
        self.assertIn("cross-contact", current["allergen_notice"].lower())

        # Each member edits only their own lines.
        self.request(f"squads/{squad_id}/cart/items/{VEG_SAFE_TWO}",
                     {"quantity": 2, "squad_version": current["version"]},
                     method="PATCH", actor=self.member, status=404)
        self.request(f"squads/{squad_id}/cart/items/{VEG_SAFE}", {"squad_version": current["version"]},
                     method="DELETE", actor=self.host, status=404)
        self.request(f"squads/{squad_id}/restaurant",
                     {"restaurant_id": R085, "squad_version": current["version"]},
                     method="PUT", actor=self.member, status=403)
        self.request(f"squads/{squad_id}/invitations", actor=self.member, status=403)
        self.request(f"squads/{squad_id}/checkout/preview", {}, actor=self.member, status=403)

        current = self.view(squad_id)
        self.request("cart/items", {"dish_id": NONVEG_SAFE}, actor=self.member, status=409)
        self.assertFalse(self.request("cart", actor=self.member)["items"])
        self.assertFalse(self.request("cart", actor=self.host)["items"])

        current = self.view(squad_id)
        self.ready(squad_id, self.member, current["version"])
        current = self.view(squad_id)
        blocked = self.request(f"squads/{squad_id}/checkout/preview", {}, status=409)
        self.assertEqual(blocked["code"], "MEMBERS_NOT_READY")

        current = self.ready(squad_id, self.host, current["version"])
        self.assertTrue(all(m["ready"] for m in current["members"]))
        preview = self.request(f"squads/{squad_id}/checkout/preview", {})
        self.assertFalse(preview["requires_extra_approval"])
        self.assertEqual(preview["total_paise"], 57200)
        self.assertEqual(sum(m["share_paise"] for m in preview["members"]), 57200)
        self.assertTrue(preview["billing_simulated"])
        self.assertEqual(preview["destination"]["city"], "Bengaluru")

        # Any member edit after preview invalidates the confirmation.
        current = self.view(squad_id)
        over = self.request(f"squads/{squad_id}/cart/items/{VEG_SAFE}",
                            {"quantity": 2, "squad_version": current["version"]},
                            method="PATCH", actor=self.member, status=409)
        self.assertEqual(over["code"], "BUDGET_EXCEEDED")
        changed = self.request(f"squads/{squad_id}/cart/items/{VEG_SAFE}",
                               {"quantity": 2, "squad_version": current["version"],
                                "budget_approval": over["details"]["budget_approval"]},
                               method="PATCH", actor=self.member)
        self.assertEqual(changed["cart"]["total_paise"], 85800)
        stale = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"]}, status=409)
        self.assertIn(stale["code"], ("STALE_CONFIRMATION", "STALE_SQUAD"))
        self.assertEqual(self.view(squad_id)["order_id"], None)

        # Re-mark member ready and preview the revised total.
        current = self.view(squad_id)
        self.ready(squad_id, self.member, current["version"])
        preview = self.request(f"squads/{squad_id}/checkout/preview", {})
        self.assertEqual(preview["total_paise"], 85800)
        self.request(f"squads/{squad_id}/checkout/place",
                     {"confirmation_id": preview["confirmation_id"]}, actor=self.member, status=403)
        order = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"], "idempotency_key": "retry-key"})
        self.assertEqual(order["status"], "PLACED")
        self.assertEqual(order["total_paise"], 85800)
        self.assertEqual(len(order["allocations"]), 2)
        self.assertEqual(sum(a["share_paise"] for a in order["allocations"]), 85800)
        self.assertTrue(order["can_cancel"])
        self.assertNotIn("email", str(order))

        retry = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"], "idempotency_key": "retry-key"})
        self.assertEqual(retry["order_id"], order["order_id"])
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(Order).where(
                Order.squad_id == UUID(squad_id))), 1)
            self.assertEqual(db.scalar(select(func.count()).select_from(SquadOrderAllocation).where(
                SquadOrderAllocation.order_id == UUID(order["order_id"]))), 2)
            self.assertEqual(db.scalar(select(func.count()).select_from(SquadOrderItem).where(
                SquadOrderItem.order_id == UUID(order["order_id"]))), 2)
            order_row = db.scalar(select(Order).where(Order.id == UUID(order["order_id"])))
            self.assertEqual(order_row.confirmation_id, None)
            self.assertEqual(db.scalar(select(func.count()).select_from(OrderItem).where(
                OrderItem.order_id == order_row.id)), 2)
        self.assertNotIn("items", self.request(f"squads/{squad_id}/checkout/preview", {}, status=409))

        # Members can read the group order but cannot cancel it.
        member_order = self.request(f"squads/{squad_id}/order", actor=self.member)
        self.assertEqual(member_order["order_id"], order["order_id"])
        self.assertFalse(member_order["can_cancel"])
        self.request(f"squads/{squad_id}/order/cancel/preview", {}, actor=self.member, status=403)
        self.request(f"squads/{squad_id}/order/cancel",
                     {"confirmation_id": preview["confirmation_id"]}, actor=self.member, status=403)
        self.request(f"squads/{squad_id}/order", actor=outsider, status=404)

        # The host owns the order and uses the host-only cancellation confirmation flow.
        host_order = self.request(f"squads/{squad_id}/order")
        self.assertTrue(host_order["can_cancel"])
        cancel_preview = self.request(f"squads/{squad_id}/order/cancel/preview", {})
        self.assertEqual(cancel_preview["order_id"], order["order_id"])
        cancelled = self.request(f"squads/{squad_id}/order/cancel",
                                 {"confirmation_id": cancel_preview["confirmation_id"]})
        self.assertEqual(cancelled["status"], "CANCELLED")
        self.assertFalse(cancelled["can_cancel"])
        repeat_cancel = self.request(f"squads/{squad_id}/order/cancel",
                                     {"confirmation_id": cancel_preview["confirmation_id"]})
        self.assertEqual(repeat_cancel["status"], "CANCELLED")

        # A placed or closed squad rejects further edits and invitations.
        summary = self.request("squads", actor=self.member)
        self.assertEqual(summary[0]["status"], "placed")
        self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=409)
        self.request(f"squads/{squad_id}/cart/items",
                     {"dish_id": VEG_SAFE, "quantity": 1, "squad_version": 1},
                     actor=self.member, status=409)

    def test_budget_lock_profile_guards_and_tokens(self):
        member = self.new_user("veg", 300, [], "Budget Member")
        created = self.create_squad(actor=self.host)
        squad_id = created["squad"]["id"]
        token = created["invitation"]["token"]
        self.join(token, member)
        current = self.view(squad_id)
        self.set_restaurant(squad_id, R001, version=current["version"])

        current = self.view(squad_id)
        first = self.add(squad_id, VEG_SAFE, actor=member, version=current["version"])
        self.assertEqual(first["cart"]["total_paise"], 28600)
        current = self.view(squad_id)
        over = self.add(squad_id, VEG_SAFE, actor=member, version=current["version"], status=409)
        self.assertEqual(over["code"], "BUDGET_EXCEEDED")
        approval = over["details"]["budget_approval"]
        self.assertTrue(approval)
        self.assertEqual(over["details"]["proposed_total_paise"], 57200)
        self.assertEqual(over["details"]["budget_paise"], 30000)
        # The rejected over-budget edit did not change the cart.
        current = self.view(squad_id)
        self.assertEqual(current["cart"]["total_paise"], 28600)
        self.assertEqual(current["members"][1]["subtotal_paise"], 28600)

        # A token for another member, squad or profile binding is rejected.
        other = self.new_user("veg", 300, [], "Other Member")
        self.request(f"squads/{squad_id}/cart/items",
                     {"dish_id": VEG_SAFE, "quantity": 2, "squad_version": current["version"],
                      "budget_approval": approval}, actor=other, status=404)
        wrong = self.add(squad_id, VEG_SAFE, actor=member, version=current["version"],
                         budget_approval=approval.replace(approval[-1], "A" if approval[-1] != "A" else "B"),
                         status=409)
        self.assertIn(wrong["code"], ("INVALID_BUDGET_APPROVAL", "STALE_BUDGET_APPROVAL"))

        approved = self.add(squad_id, VEG_SAFE, actor=member, version=current["version"],
                            budget_approval=approval)
        member_view = next(m for m in approved["members"] if m["display_name"] == "Budget Member")
        self.assertTrue(member_view["over_budget"])
        self.assertTrue(member_view["budget_approved"])
        self.assertEqual(member_view["remaining_paise"], -27200)

        # Saved defaults stay authoritative: a lower saved cap invalidates the
        # old approval through a changed binding and blocks checkout.
        self.request("profile", {"budget": 250}, method="PATCH", actor=member)
        current = self.view(squad_id)
        member_view = next(m for m in current["members"] if m["display_name"] == "Budget Member")
        self.assertFalse(member_view["budget_approved"])
        self.assertIn("BUDGET_EXCEEDED", current["cart"]["problems"])
        current = self.view(squad_id)
        self.ready(squad_id, self.host, current["version"], status=409)
        current = self.view(squad_id)
        self.request(f"squads/{squad_id}/cart/items/{VEG_SAFE}",
                     {"quantity": 1, "squad_version": current["version"]},
                     method="PATCH", actor=member, status=409)
        self.assertEqual(self.view(squad_id)["cart"]["total_paise"], 57200)
        ready_denied = self.ready(squad_id, member, current["version"], status=409)
        self.assertEqual(ready_denied["code"], "BUDGET_EXCEEDED")
        self.ready(squad_id, member, current["version"], status=200,
                   budget_approval=ready_denied["details"]["budget_approval"])
        # Other members expose only effective squad rules, never saved defaults.
        member_current = self.view(squad_id, member)
        member_prefs = next(m for m in member_current["members"] if m["is_you"])["preferences"]
        host_prefs = next(m for m in member_current["members"] if not m["is_you"])["preferences"]
        self.assertEqual(member_prefs["saved_budget_paise"], 25000)
        self.assertIsNone(host_prefs["saved_budget_paise"])
        self.assertEqual(host_prefs["saved_allergens"], [])
        self.assertIsNone(host_prefs["saved_diet"])

        # A stricter saved diet can be set on the squad; a looser one cannot.
        current = self.view(squad_id)
        self.request(f"squads/{squad_id}/preferences",
                     {"diet": "jain", "squad_version": current["version"]},
                     method="PATCH", actor=member)
        current = self.view(squad_id)
        member_pref = next(m for m in current["members"] if m["display_name"] == "Budget Member")
        self.assertEqual(member_pref["preferences"]["diet"], "jain")
        self.request(f"squads/{squad_id}/preferences",
                     {"diet": "eggetarian", "squad_version": current["version"]},
                     method="PATCH", actor=member, status=422)
        self.request(f"squads/{squad_id}/preferences",
                     {"budget": 601, "squad_version": current["version"]},
                     method="PATCH", actor=member, status=422)
        # Raising the saved budget makes the same 2 portions fit again.
        self.request("profile", {"budget": 600}, method="PATCH", actor=member)
        current = self.view(squad_id)
        self.assertEqual(next(m for m in current["members"] if m["display_name"] == "Budget Member")
                         ["preferences"]["budget_paise"], 60000)
        self.assertFalse(next(m for m in current["members"] if m["display_name"] == "Budget Member")["ready"])

    def test_recommendations_do_not_relax_and_explain_conflicts(self):
        created = self.create_squad()
        squad_id = created["squad"]["id"]
        self.join(created["invitation"]["token"], self.member)
        result = self.request(f"squads/{squad_id}/recommendations")
        self.assertTrue(result["restaurants"])
        self.assertEqual(result["total"], len(result["restaurants"]))
        self.assertIn("cross-contact", result["allergen_notice"].lower())
        ids = [r["restaurant"]["id"] for r in result["restaurants"]]
        again = self.request(f"squads/{squad_id}/recommendations")
        self.assertEqual(ids, [r["restaurant"]["id"] for r in again["restaurants"]])
        self.assertEqual(len(ids), len(set(ids)))
        for rec in result["restaurants"]:
            self.assertTrue(rec["restaurant"]["is_open"])
            self.assertEqual(rec["restaurant"]["city"], "Bengaluru")
            self.assertEqual(len(rec["member_support"]), 2)
            for support in rec["member_support"]:
                self.assertGreaterEqual(support["budget_fit_count"], 1)
                self.assertTrue(support["top_dishes"])
                for dish in support["top_dishes"]:
                    self.assertTrue(dish["eligible"])
                    self.assertTrue(dish["within_budget"])
                    self.assertFalse(dish["conflicts"])

        # An impossible budget yields an explicit refusal, not relaxed results.
        tight = self.new_user("veg", 1, [], "Tight Budget")
        tight_squad = self.create_squad(actor=tight, name="Tight")
        blocked = self.request(f"squads/{tight_squad['squad']['id']}/recommendations", actor=tight)
        self.assertEqual(blocked["restaurants"], [])
        self.assertTrue(blocked["conflicts"])
        self.assertIn("will not relax", blocked["reason"].lower())
        self.assertTrue(all("NO_CHOICES_WITHIN_BUDGET" in c["reasons"] for c in blocked["conflicts"]))

    def test_invitation_revocation_expiry_limits_and_removal(self):
        created = self.create_squad()
        squad_id = created["squad"]["id"]
        invitation_id = created["invitation"]["id"]
        second = self.new_user("veg", name="Second Member")

        revoked = self.request(f"squads/{squad_id}/invitations/{invitation_id}/revoke", {},
                               actor=self.host)
        self.assertFalse(revoked["active"])
        self.assertEqual(self.join(created["invitation"]["token"], second, status=410)["code"],
                         "INVITATION_REVOKED")
        fresh = self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=201)
        joined = self.join(fresh["token"], self.member)
        self.assertEqual(len(joined["members"]), 2)
        removed_member = next(m for m in joined["members"] if m["role"] == "member")
        current = self.view(squad_id)
        self.set_restaurant(squad_id, R001, version=current["version"])
        self.add(squad_id, VEG_SAFE, actor=self.member, version=self.view(squad_id)["version"])
        self.assertTrue(self.view(squad_id)["cart"]["items"])

        after_remove = self.request(f"squads/{squad_id}/members/{removed_member['id']}/remove",
                                    {"squad_version": self.view(squad_id)["version"]}, actor=self.host)
        self.assertEqual(len(after_remove["members"]), 1)
        self.assertFalse(after_remove["cart"]["items"])
        self.request(f"squads/{squad_id}", actor=self.member, status=404)
        self.assertEqual(self.join(fresh["token"], self.member, status=403)["code"],
                         "MEMBERSHIP_REVOKED")

        # A fresh invite can be exhausted after the configured number of uses.
        invite = self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=201)
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            db.execute(update(SquadInvitation).where(SquadInvitation.id == UUID(invite["id"]))
                       .values(max_uses=1, uses=0))
            db.commit()
        third = self.new_user("veg", name="Third")
        fourth = self.new_user("veg", name="Fourth")
        self.join(invite["token"], third)
        self.assertEqual(self.join(invite["token"], fourth, status=410)["code"], "INVITATION_EXHAUSTED")

        # Expired invitations are rejected without exposing the squad.
        expired = self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=201)
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            row = db.get(SquadInvitation, UUID(expired["id"]))
            row.created_at = row.created_at.replace(year=row.created_at.year - 1)
            row.expires_at = row.expires_at.replace(year=row.expires_at.year - 1)
            db.commit()
        fifth = self.new_user("veg", name="Fifth")
        self.assertEqual(self.join(expired["token"], fifth, status=410)["code"], "INVITATION_EXPIRED")

        # Host cannot leave; members can leave and disappear from the squad.
        self.assertEqual(self.request(f"squads/{squad_id}/leave", {"squad_version": self.view(squad_id)["version"]},
                                      actor=self.host, status=409)["code"], "HOST_CANNOT_LEAVE")
        left = self.request(f"squads/{squad_id}/leave", {"squad_version": self.view(squad_id)["version"]},
                            actor=third)
        self.assertTrue(left["left"])
        self.request(f"squads/{squad_id}", actor=third, status=404)

        with patch("commerce.squads.MAX_SQUAD_MEMBERS", 1):
            full = self.new_user("veg", name="Full")
            full_token = self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=201)
            self.assertEqual(self.join(full_token["token"], full, status=409)["code"], "SQUAD_FULL")

    def test_restaurant_switch_and_close_behaviour(self):
        created = self.create_squad()
        squad_id = created["squad"]["id"]
        self.join(created["invitation"]["token"], self.member)
        current = self.view(squad_id)
        self.set_restaurant(squad_id, R001, version=current["version"])
        current = self.view(squad_id)
        self.add(squad_id, VEG_SAFE, actor=self.member, version=current["version"])
        current = self.view(squad_id)
        refused = self.set_restaurant(squad_id, R085, version=current["version"], status=409)
        self.assertEqual(refused["code"], "SQUAD_SWITCH_REQUIRED")
        self.assertEqual(refused["details"]["current_restaurant_id"], R001)
        unchanged = self.view(squad_id)
        self.assertEqual(unchanged["cart"]["restaurant_id"], R001)
        self.assertEqual(len(unchanged["cart"]["items"]), 1)

        current = unchanged
        self.set_restaurant(squad_id, R085, version=current["version"], approve=True)
        switched = self.view(squad_id)
        self.assertEqual(switched["cart"]["restaurant_id"], R085)
        self.assertFalse(switched["cart"]["items"])
        self.assertTrue(all(not m["ready"] for m in switched["members"]))
        self.assertGreater(switched["version"], current["version"])

        self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=201)
        closed = self.request(f"squads/{squad_id}/close",
                              {"squad_version": self.view(squad_id)["version"]}, actor=self.host)
        self.assertEqual(closed["status"], "closed")
        self.assertFalse(closed["can_close"])
        self.request(f"squads/{squad_id}/close",
                     {"squad_version": closed["version"]}, actor=self.host, status=409)
        listed = self.request(f"squads/{squad_id}/invitations", actor=self.host)
        self.assertTrue(all(not row["active"] for row in listed))
        self.request(f"squads/{squad_id}/invitations", {}, actor=self.host, status=409)
        self.assertEqual(self.join(created["invitation"]["token"], self.new_user(), status=410)["code"],
                         "INVITATION_REVOKED")

    def test_high_value_challenge_single_use_and_retry(self):
        host = self.new_user("nonveg", 5000, [], "Big Host")
        created = self.create_squad(actor=host, name="Big order")
        squad_id = created["squad"]["id"]
        current = self.view(squad_id, host)
        self.set_restaurant(squad_id, R001, actor=host, version=current["version"])
        current = self.view(squad_id, host)
        # 6 x 343 = 2058 rupees, above the extra approval threshold.
        added = self.add(squad_id, "D0014", quantity=6, actor=host, version=current["version"])
        self.assertEqual(added["cart"]["total_paise"], 205800)
        current = self.ready(squad_id, host, added["version"])
        preview = self.request(f"squads/{squad_id}/checkout/preview", {}, actor=host)
        self.assertTrue(preview["requires_extra_approval"])
        self.assertEqual(preview["total_paise"], 205800)
        first = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"]}, actor=host)
        self.assertEqual(first["code"], "EXTRA_APPROVAL_REQUIRED")
        wrong = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"], "challenge_id": "wrong"},
                             actor=host, status=409)
        self.assertEqual(wrong["code"], "INVALID_CHALLENGE")
        self.assertEqual(self.view(squad_id, host)["order_id"], None)
        placed = self.request(f"squads/{squad_id}/checkout/place",
                              {"confirmation_id": preview["confirmation_id"],
                               "challenge_id": first["challenge_id"]}, actor=host)
        self.assertEqual(placed["status"], "PLACED")
        self.assertEqual(placed["total_paise"], 205800)
        retry = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"]}, actor=host)
        self.assertEqual(retry["order_id"], placed["order_id"])
        again = self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": str(uuid4())}, actor=host, status=409)
        self.assertEqual(again["code"], "SQUAD_ALREADY_PLACED")
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(Order).where(
                Order.squad_id == UUID(squad_id))), 1)
            self.assertEqual(db.scalar(select(func.count()).select_from(SquadOrderAllocation).where(
                SquadOrderAllocation.order_id == UUID(placed["order_id"]))), 1)
            confirmation = db.get(SquadCheckoutConfirmation, UUID(preview["confirmation_id"]))
            self.assertIsNotNone(confirmation.consumed_at)

    def test_confirmation_expiry_and_squad_full_rollback(self):
        created = self.create_squad()
        squad_id = created["squad"]["id"]
        current = self.view(squad_id)
        self.set_restaurant(squad_id, R001, version=current["version"])
        current = self.view(squad_id)
        self.add(squad_id, VEG_SAFE, actor=self.host, version=current["version"])
        current = self.view(squad_id)
        self.ready(squad_id, self.host, current["version"])
        preview = self.request(f"squads/{squad_id}/checkout/preview", {})
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            row = db.get(SquadCheckoutConfirmation, UUID(preview["confirmation_id"]))
            row.created_at = row.created_at.replace(year=row.created_at.year - 1)
            row.expires_at = row.expires_at.replace(year=row.expires_at.year - 1)
            db.commit()
        expired = self.request(f"squads/{squad_id}/checkout/place",
                               {"confirmation_id": preview["confirmation_id"]}, status=410)
        self.assertEqual(expired["code"], "CONFIRMATION_EXPIRED")
        self.assertEqual(self.view(squad_id)["order_id"], None)

        # A failed placement after consumption rolls back confirmations and writes.
        preview = self.request(f"squads/{squad_id}/checkout/preview", {})
        with patch("commerce.squads.SquadService.record_status", side_effect=RuntimeError("isolated")):
            with self.assertRaisesRegex(RuntimeError, "isolated"):
                self.request(f"squads/{squad_id}/checkout/place",
                             {"confirmation_id": preview["confirmation_id"]})
        self.assertEqual(self.view(squad_id)["order_id"], None)
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            confirmation = db.get(SquadCheckoutConfirmation, UUID(preview["confirmation_id"]))
            self.assertIsNone(confirmation.consumed_at)
        placed = self.request(f"squads/{squad_id}/checkout/place",
                              {"confirmation_id": preview["confirmation_id"]})
        self.assertEqual(placed["status"], "PLACED")


class LocalSquad(fixtures.LocalDatabase, SquadChecks, unittest.TestCase):
    pass


@unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Requires isolated schema on PostgreSQL")
class PostgresSquad(fixtures.PostgresDatabase, SquadChecks, unittest.TestCase):
    pass


@unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Requires isolated schema on PostgreSQL")
class PostgresSquadMigration(unittest.TestCase):
    def test_0004_upgrade_preserves_existing_personal_order(self):
        from alembic import command
        from alembic.config import Config
        from sqlalchemy import event, text
        from sqlalchemy.schema import CreateSchema, DropSchema

        from database import build_engine
        from seed import seed

        engine = build_engine(migrations=True)
        self.addCleanup(engine.dispose)
        schema = "test_squad_migration_" + uuid4().hex
        with engine.begin() as conn:
            conn.execute(CreateSchema(schema))

        def cleanup():
            with engine.begin() as conn:
                conn.execute(DropSchema(schema, cascade=True))

        self.addCleanup(cleanup)

        @event.listens_for(engine, "begin")
        def isolate(conn):
            conn.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
            conn.exec_driver_sql("SET LOCAL lock_timeout = '15s'")
            if conn.exec_driver_sql("SELECT current_schema()").scalar_one() != schema:
                raise RuntimeError("Refusing to use a non-test schema")

        config = Config(str(Path(__file__).with_name("alembic.ini")))
        with engine.begin() as conn:
            config.attributes["connection"] = conn
            command.upgrade(config, "0003_genie")

        with engine.begin() as conn:
            seed(conn)
            dish = conn.execute(text(
                "SELECT d.id, d.restaurant_id, d.name, d.price_paise "
                "FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id "
                "WHERE r.is_open AND r.city = 'Bengaluru' ORDER BY d.id LIMIT 1"
            )).mappings().one()
            user_id, address_id, cart_id = uuid4(), uuid4(), uuid4()
            confirmation_id, order_id, event_id = uuid4(), uuid4(), uuid4()
            amount = dish["price_paise"] + 2000
            conn.execute(text("INSERT INTO users (id, is_evaluation) VALUES (:id, true)"),
                         {"id": user_id})
            conn.execute(text(
                "INSERT INTO user_profiles (user_id, full_name, diet, budget_paise, language, version) "
                "VALUES (:user_id, 'Legacy Tester', 'veg', 50000, 'en', 1)"
            ), {"user_id": user_id})
            conn.execute(text(
                "INSERT INTO delivery_addresses (id, user_id, city, delivery_address, is_default) "
                "VALUES (:id, :user_id, 'Bengaluru', 'Legacy address', true)"
            ), {"id": address_id, "user_id": user_id})
            conn.execute(text(
                "INSERT INTO carts (id, user_id, version) VALUES (:id, :user_id, 1)"
            ), {"id": cart_id, "user_id": user_id})
            conn.execute(text(
                "INSERT INTO cart_items (cart_id, dish_id, quantity) VALUES (:cart_id, :dish_id, 1)"
            ), {"cart_id": cart_id, "dish_id": dish["id"]})
            conn.execute(text(
                "INSERT INTO order_confirmations "
                "(id, user_id, cart_id, cart_version, profile_version, snapshot_hash, amount_paise, "
                "expires_at, consumed_at, requires_extra_approval) "
                "VALUES (:id, :user_id, :cart_id, 1, 1, :hash, :amount, "
                "now() + interval '5 minutes', now(), false)"
            ), {"id": confirmation_id, "user_id": user_id, "cart_id": cart_id,
                "hash": "a" * 64, "amount": amount})
            conn.execute(text(
                "INSERT INTO orders "
                "(id, user_id, restaurant_id, confirmation_id, placement_key, address_snapshot, "
                "total_paise, status) "
                "VALUES (:id, :user_id, :restaurant_id, :confirmation_id, 'legacy-personal-key', "
                "'Legacy address', :amount, 'PLACED')"
            ), {"id": order_id, "user_id": user_id, "restaurant_id": dish["restaurant_id"],
                "confirmation_id": confirmation_id, "amount": amount})
            conn.execute(text(
                "INSERT INTO order_items "
                "(order_id, dish_id, name_snapshot, unit_price_paise, quantity) "
                "VALUES (:order_id, :dish_id, :name, :price, 1)"
            ), {"order_id": order_id, "dish_id": dish["id"], "name": dish["name"],
                "price": dish["price_paise"]})
            conn.execute(text(
                "INSERT INTO order_status_events (id, order_id, status) VALUES (:id, :order_id, 'PLACED')"
            ), {"id": event_id, "order_id": order_id})

        with engine.begin() as conn:
            config.attributes["connection"] = conn
            command.upgrade(config, "0004_squad")
            self.assertEqual(
                conn.execute(text("SELECT version_num FROM twiggy_alembic_version")).scalar_one(),
                "0004_squad",
            )
            legacy = conn.execute(text(
                "SELECT id, user_id, restaurant_id, confirmation_id, squad_id, squad_confirmation_id, "
                "placement_key, address_snapshot, total_paise, status FROM orders WHERE id = :id"
            ), {"id": order_id}).mappings().one()
            self.assertEqual(legacy["id"], order_id)
            self.assertEqual(legacy["user_id"], user_id)
            self.assertEqual(legacy["confirmation_id"], confirmation_id)
            self.assertIsNone(legacy["squad_id"])
            self.assertIsNone(legacy["squad_confirmation_id"])
            self.assertEqual(legacy["placement_key"], "legacy-personal-key")
            self.assertEqual(legacy["address_snapshot"], "Legacy address")
            self.assertEqual(legacy["total_paise"], amount)
            self.assertEqual(legacy["status"], "PLACED")
            self.assertEqual(conn.execute(text(
                "SELECT count(*) FROM order_items WHERE order_id = :id"
            ), {"id": order_id}).scalar_one(), 1)
            self.assertEqual(conn.execute(text(
                "SELECT count(*) FROM order_status_events WHERE order_id = :id"
            ), {"id": order_id}).scalar_one(), 1)
            definition = conn.execute(text(
                "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE conrelid = 'squad_checkout_confirmations'::regclass "
                "AND conname = 'ck_squad_checkout_confirmations_amount'"
            )).scalar_one()
            self.assertRegex(
                definition,
                r"amount_paise\s*>\s*0\s*\)*\s*AND\s*\(*\s*squad_version\s*>\s*0",
            )
            self.assertNotIn("0AND", definition)
            self.assertEqual(conn.execute(text(
                "SELECT count(*) FROM information_schema.tables "
                "WHERE table_schema = :schema AND table_name IN ("
                "'squads', 'squad_members', 'squad_invitations', 'squad_cart_items', "
                "'squad_checkout_confirmations', 'squad_cancel_confirmations', "
                "'squad_order_allocations', 'squad_order_items')"
            ), {"schema": schema}).scalar_one(), 8)
