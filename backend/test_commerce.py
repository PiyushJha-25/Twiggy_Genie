"""End-to-end service and HTTP checks against the official catalogue."""
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

import test_foundation as fixtures
from commerce import orders
from database import settings
from models import STATUSES, Dish, Order, OrderItem, Restaurant
from seed import read

RESTAURANTS = {r["id"]: r for r in read("restaurants")}
DISHES = {d["id"]: d for d in read("dishes")}
CITY = fixtures.EXAMPLE["city"]
OPEN = [r for r in RESTAURANTS.values() if r["is_open"] and r["city"] == CITY]
CLOSED = next(r for r in RESTAURANTS.values() if not r["is_open"] and r["city"] == CITY)
FIRST = OPEN[0]


def dish(store, predicate=lambda d: True):
    return next(d for d in DISHES.values() if d["restaurant_id"] == store["id"] and predicate(d))


ONE = dish(FIRST)
TWO = dish(FIRST, lambda d: d["id"] != ONE["id"])
OTHER = dish(OPEN[1])
EXAMPLE = {"diet": "nonveg", "allergens": [], "budget": 5000}


class CommerceChecks(fixtures.ApiFixture):
    def setUp(self):
        super().setUp()
        self.auth = self.evaluate(**EXAMPLE)

    def test_search_typo_suggestions_and_safe_alternatives(self):
        self.auth = self.evaluate(diet="nonveg", allergens=[], city="Mumbai", budget=5000)
        exact = self.request("restaurants", params={"q": "  CHICKEN   BIRYANI  ", "limit": 100})
        self.assertGreater(exact["matched_dishes"], 0)
        typo = self.request("restaurants", params={"q": "chiken birynai", "limit": 100})
        self.assertEqual(typo["matched_dishes"], 0)
        self.assertTrue(any("chicken biryani" in name.casefold() for name in typo["suggestions"]))
        self.assertEqual(self.request("restaurants", params={"q": "!!!"})["suggestions"], [])
        self.assertGreater(self.request("restaurants", params={"q": "idli"})["matched_dishes"], 0)
        self.auth = self.evaluate(diet="veg", allergens=[], city="Pune", budget=400)
        unavailable = self.request("restaurants", params={"q": "paneer biryani"})
        self.assertEqual(unavailable["matched_dishes"], 0)
        self.assertTrue(any("paneer" in name.casefold() for name in unavailable["alternatives"]))

    def request(self, path, body=None, *, method=None, actor=None, status=200, params=None):
        response = self.client.request(method or ("GET" if body is None else "POST"),
                                       "/api/" + path, json=body, params=params,
                                       headers=self.auth if actor is None else actor)
        self.assertEqual(response.status_code, status, f"{path} {response.text[:200]}")
        return response.json()

    def add(self, item=ONE, quantity=1, status=200, **fields):
        return self.request("cart/items", {"dish_id": item["id"], "quantity": quantity, **fields}, status=status)

    def preview(self):
        return self.request("orders/preview", {})

    def place(self, preview, **kwargs):
        return self.request("orders/place", {"confirmation_id": preview["confirmation_id"]}, **kwargs)

    def order(self):
        self.add()
        return self.place(self.preview())

    def mutate(self, model, key, **changes):
        # Only mutate the isolated copy, restoring it even after a failing assertion.
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            row = db.get(model, key)
            old = {name: getattr(row, name) for name in changes}
            db.execute(update(model).where(model.id == key).values(**changes))
            db.commit()
        return old

    def test_search_matching_rows(self):
        query = dict(cuisine=FIRST["cuisine"], dish_name=ONE["name"],
                     restaurant_name=FIRST["name"], min_rating=FIRST["rating"],
                     min_price_paise=ONE["price"] * 100, max_price_paise=ONE["price"] * 100,
                     spice_level=ONE["spice_level"], sort="price")
        result = self.request("restaurants", params=query)
        self.assertTrue(result["total"])
        match = next(x for x in result["restaurants"] if x["id"] == FIRST["id"])
        self.assertEqual(match["city"], CITY)
        self.assertIn(ONE["id"], [x["dish_id"] for x in match["matching_dishes"]])
        for row in match["matching_dishes"]:
            self.assertIn(ONE["name"].lower(), row["name"].lower())
            self.assertEqual(row["price_paise"], ONE["price"] * 100)
            self.assertEqual(row["spice_level"], ONE["spice_level"])
            self.assertGreaterEqual(row["eta"]["minutes"], row["eta"]["prep_minutes"])
        for change in [dict(city="Atlantis"), dict(cuisine="absent"), dict(min_rating=5),
                       dict(max_eta_minutes=1), dict(min_price_paise=0, max_price_paise=1)]:
            self.assertEqual(self.request("restaurants", params={**query, **change})["total"], 0)
        page = self.request("restaurants", params={"limit": 1, "offset": 1})
        self.assertEqual(len(page["restaurants"]), 1)
        self.assertNotEqual(page["restaurants"][0]["id"], self.request("restaurants")["restaurants"][0]["id"])
        self.request("restaurants", actor={}, status=401)
        self.request("restaurants", params={"user_id": str(uuid4())}, status=422)

    def test_unified_catalogue_search(self):
        def search(**params):
            return self.request("restaurants", params=params)

        partial = search(q="tAdKa cAfE", city="Bengaluru")
        self.assertIn("R073", [row["id"] for row in partial["restaurants"]])
        self.assertEqual(partial["matched_restaurants"], partial["total"])
        full = search(q="Tadka Cafe 73")
        self.assertEqual([row["id"] for row in full["restaurants"]], ["R073"])
        dosa = search(q="MaSaLa DoSa", limit=50)
        self.assertTrue(dosa["restaurants"])
        self.assertTrue(all(
            "masala dosa" in dish["name"].lower()
            for row in dosa["restaurants"] for dish in row["matching_dishes"]
        ))
        cuisine = search(q="south indian", city="Bengaluru")
        self.assertTrue(cuisine["restaurants"])
        self.assertTrue(all(row["cuisine"] == "South Indian" for row in cuisine["restaurants"]))
        missing = search(q="zzzzzzzzzzzzzzz")
        self.assertEqual((missing["total"], missing["matched_restaurants"], missing["restaurants"]), (0, 0, []))
        hidden = search(q="Tadka Cafe 73", max_price_paise=1)
        self.assertEqual((hidden["total"], hidden["matched_restaurants"], hidden["restaurants"]), (0, 1, []))
        self.assertTrue(search(q="Tadka Cafe 73", include_incompatible=True)["restaurants"])

    def test_advanced_discovery_filters_and_counts(self):
        all_rows = self.request("restaurants", params={"limit": 100})
        self.assertEqual(all_rows["matched_dishes"], sum(len(row["matching_dishes"]) for row in all_rows["restaurants"]))
        pure = self.request("restaurants", params={"pure_veg": True, "limit": 100})
        for row in pure["restaurants"]:
            self.assertTrue(row["matching_dishes"])
            self.assertTrue(all(item["veg_type"] == "veg" for item in row["matching_dishes"]))
            self.assertFalse(any(d["veg_type"] != "veg" for d in DISHES.values() if d["restaurant_id"] == row["id"]))
        spicy = self.request("restaurants", params={"min_spice_level": 4, "limit": 100})
        self.assertTrue(all(item["spice_level"] >= 4 for row in spicy["restaurants"] for item in row["matching_dishes"]))
        quick = self.request("restaurants", params={"min_rating": 4, "min_dish_rating": 4,
                                                    "max_eta_minutes": 30, "max_price_paise": 30000,
                                                    "limit": 100})
        self.assertTrue(all(row["rating"] >= 4 and all(
            item["rating"] >= 4 and item["eta"]["minutes"] <= 30 and item["price_paise"] <= 30000
            for item in row["matching_dishes"]) for row in quick["restaurants"]))
        pricey = self.request("restaurants", params={"sort": "price_desc", "limit": 100})
        prices = [max(item["price_paise"] for item in row["matching_dishes"]) for row in pricey["restaurants"]]
        self.assertEqual(prices, sorted(prices, reverse=True))
        self.request("restaurants", params={"pure_veg": "maybe"}, status=422)

    def test_menu_safety_and_untrusted_descriptions(self):
        who = self.evaluate(diet="veg", allergens=["peanut"], budget=1000)
        path = f"restaurants/{FIRST['id']}/menu"
        data = self.request(path, actor=who, params={"diet": "nonveg", "allergens": ["Tree Nuts"]})
        self.assertTrue(data["dishes"])
        for row in data["dishes"]:
            self.assertEqual(row["veg_type"], "veg")
            self.assertFalse(set(row["listed_allergens"]) & {"peanut", "tree_nut"})
        full = self.request(path, actor=who, params={"include_incompatible": True, "limit": 50})
        self.assertEqual(full["total"], 25)
        self.assertTrue(any(not row["compatible"] for row in full["dishes"]))
        self.assertTrue(all(not row["eligible"] for row in full["dishes"] if not row["compatible"]))
        hostile = next(r for r in RESTAURANTS.values() if len(r["description"]) > 100)
        details = self.request("restaurants/" + hostile["id"])
        self.assertEqual(details["id"], hostile["id"])
        self.assertNotIn("description", details)
        self.assertEqual(self.request("orders"), [])

    def test_closed(self):
        result = self.request("restaurants", params={"is_open": False})
        self.assertTrue(result["total"])
        self.assertTrue(all(not x["is_open"] for x in result["restaurants"]))
        menu = self.request(f"restaurants/{CLOSED['id']}/menu")
        self.assertTrue(menu["dishes"])
        self.assertTrue(all(not x["eligible"] and not x["available"] for x in menu["dishes"]))
        self.assertEqual(self.add(dish(CLOSED), status=409)["code"], "RESTAURANT_CLOSED")
        self.assertEqual(self.request("cart")["items"], [])

    def test_saved_and_additional_restrictions(self):
        meat = next(d for d in DISHES.values() if d["veg_type"] == "nonveg" and
                    RESTAURANTS[d["restaurant_id"]] in OPEN)
        peanut = next(d for d in DISHES.values() if "peanut" in d["allergens"] and
                      RESTAURANTS[d["restaurant_id"]] in OPEN)
        self.auth = self.evaluate(diet="veg", allergens=[])
        self.assertEqual(self.add(meat, diet="nonveg", status=409)["code"], "DIET_CONFLICT")
        self.auth = self.evaluate(diet="nonveg", allergens=["peanut"])
        self.assertEqual(self.add(peanut, status=409)["code"], "ALLERGEN_CONFLICT")
        self.auth = self.evaluate(**EXAMPLE)
        self.assertEqual(self.add(peanut, allergens=["PEANUTS"], status=409)["code"], "ALLERGEN_CONFLICT")
        safe = dish(RESTAURANTS[peanut["restaurant_id"]], lambda d: "peanut" not in d["allergens"])
        self.add(safe, allergens=["peanut"])
        self.request("cart/replace", {"old_dish_id": safe["id"], "dish_id": peanut["id"]}, status=409)
        self.assertEqual(self.request("cart")["items"][0]["dish_id"], safe["id"])

    def test_cart_edits_and_switch(self):
        for invalid in (0, -1, True, 1.2, 51):
            self.add(quantity=invalid, status=422)
        cart = self.add()
        other = self.evaluate(**EXAMPLE)
        self.assertFalse(self.request("cart", actor=other)["items"])
        self.request("cart/items/" + ONE["id"], method="DELETE", actor=other, status=404)
        changed = self.request("cart/items/" + ONE["id"], {"quantity": 2}, method="PATCH")
        self.assertEqual(changed["total_paise"], ONE["price"] * 200)
        self.assertGreater(changed["version"], cart["version"])
        self.add(OTHER, status=409)
        self.add(OTHER, status=409, approve_switch=True, cart_version=cart["version"])
        self.assertEqual(self.request("cart"), changed)
        switched = self.add(OTHER, approve_switch=True, cart_version=changed["version"])
        self.assertEqual(switched["restaurant_id"], OTHER["restaurant_id"])
        self.assertFalse(self.request("cart/items/" + OTHER["id"], method="DELETE")["items"])
        self.add()
        replaced = self.request("cart/replace", {"old_dish_id": ONE["id"], "dish_id": TWO["id"]})
        self.assertEqual(replaced["items"][0]["dish_id"], TWO["id"])
        self.assertEqual(self.request("cart", method="DELETE")["total_paise"], 0)

    def test_delivery_pin_and_multi_dish(self):
        self.request("profile", {"latitude": FIRST["lat"]}, method="PATCH", status=422)
        self.assertEqual(self.add()["eta"]["basis"], "city_centre")
        self.request("profile", {"latitude": FIRST["lat"], "longitude": FIRST["lng"],
                                 "address": "Test destination"}, method="PATCH")
        eta = self.add(TWO, 2)["eta"]
        self.assertEqual(eta["basis"], "saved_coordinates")
        self.assertEqual(eta["travel_minutes"], 0)
        self.assertEqual(eta["minutes"], max(d["prep_minutes"] for d in [ONE, TWO]))

    def test_limit_and_scoped_approval(self):
        cap = ONE["price"] * 100
        saved = self.add(budget_paise=cap)
        self.assertEqual(saved["remaining_paise"], 0)
        failure = self.add(status=409)
        info = failure["details"]
        self.assertEqual(info["proposed_total_paise"], 2 * cap)
        self.assertEqual(info["excess_paise"], cap)
        self.assertEqual(self.request("cart"), saved)
        self.add(quantity=2, budget_approval=info["budget_approval"], status=409)
        self.assertEqual(self.add(budget_approval=info["budget_approval"])["total_paise"], 2 * cap)
        self.assertEqual(self.preview()["cart"]["budget_paise"], 2 * cap)
        self.add(budget_approval=info["budget_approval"], status=409)
        self.assertEqual(self.request("profile")["budget"], EXAMPLE["budget"])

    def test_high_value_and_independent_budget(self):
        biryani = next(d for d in DISHES.values() if "paneer biryani" in d["name"].lower() and
                       d["price"] > 200 and RESTAURANTS[d["restaurant_id"]]["is_open"])
        store = RESTAURANTS[biryani["restaurant_id"]]
        self.auth = self.evaluate(city=store["city"], diet="veg", allergens=[], budget=400)
        proposal = self.add(biryani, 10, status=409)["details"]
        self.assertEqual(proposal["excess_paise"], biryani["price"] * 1000 - 40000)
        self.assertFalse(self.request("cart")["items"])
        self.add(biryani, 10, budget_approval=proposal["budget_approval"])
        preview = self.preview()
        self.assertTrue(preview["requires_extra_approval"])
        challenge = self.place(preview)
        self.assertEqual(challenge["confirmation_id"], preview["confirmation_id"])
        self.assertFalse(self.request("orders"))
        self.assertEqual(self.request("profile")["budget"], 400)
        self.request("orders/place", {"confirmation_id": preview["confirmation_id"],
                                      "challenge_id": "incorrect"}, status=409)
        self.place(preview, status=409)
        order = self.request("orders/place", {"confirmation_id": preview["confirmation_id"],
                                              "challenge_id": challenge["challenge_id"]})
        self.assertEqual(order["total_paise"], biryani["price"] * 1000)
        self.place(preview, status=409)

    def test_amount_boundary_and_changed_price(self):
        self.add(quantity=10)
        price = {"price_paise": 20000}
        previous = self.mutate(Dish, ONE["id"], **price)
        self.addCleanup(self.mutate, Dish, ONE["id"], **previous)
        preview = self.preview()
        self.assertFalse(preview["requires_extra_approval"])
        self.mutate(Dish, ONE["id"], price_paise=20001)
        self.place(preview, status=409)
        self.assertTrue(self.preview()["requires_extra_approval"])
        self.mutate(Dish, ONE["id"], **price)
        self.assertEqual(self.place(self.preview())["total_paise"], 200000)

    def test_confirmation_and_isolation(self):
        self.request("orders/preview", {}, status=422)
        self.request("orders/place", {}, status=422)
        self.request("orders/place", {"confirmation_id": str(uuid4())}, status=404)
        self.add()
        preview = self.preview()
        self.assertFalse(self.request("orders"))
        stranger = self.evaluate(**EXAMPLE)
        self.place(preview, actor=stranger, status=404)
        latest = self.preview()
        self.place(preview, status=409)
        order = self.place(latest)
        self.assertFalse(self.request("cart")["items"])
        self.place(latest, status=409)
        self.assertEqual(len(self.request("orders")), 1)
        path = "orders/" + order["order_id"]
        self.request(path, actor=stranger, status=404)
        self.request(path + "/cancel", {}, actor=stranger, status=404)
        self.request(path + "/reorder", {}, actor=stranger, status=404)
        self.assertEqual(self.request("orders", actor=stranger), [])

    def test_stale_cart_profile_expiry_and_closure(self):
        self.add()
        preview = self.preview()
        self.add()
        self.place(preview, status=409)
        preview = self.preview()
        self.request("profile", {"address": "New delivery pin"}, method="PATCH")
        self.place(preview, status=409)
        instant = datetime.now(timezone.utc)
        with patch("commerce.orders.now", return_value=instant):
            preview = self.preview()
        with patch("commerce.orders.now", return_value=instant + timedelta(minutes=5)):
            self.place(preview, status=410)
        previous = self.mutate(Restaurant, FIRST["id"], is_open=False)
        self.addCleanup(self.mutate, Restaurant, FIRST["id"], **previous)
        self.request("orders/preview", {}, status=409)
        self.place(preview, status=409)
        self.assertEqual(self.request("orders"), [])

    def test_reorder_and_new_exclusions(self):
        restricted = next(d for d in DISHES.values() if d["allergens"] and d["restaurant_id"] == FIRST["id"])
        self.add(restricted)
        url = "orders/" + self.place(self.preview())["order_id"] + "/reorder"
        self.request(url, {})
        self.assertEqual(len(self.request("orders")), 1)
        self.request("profile", {"allergens": restricted["allergens"]}, method="PATCH")
        self.request("orders/preview", {}, status=409)
        self.request("cart/items/" + restricted["id"], {"quantity": 2}, method="PATCH", status=409)
        self.request("cart", method="DELETE")
        self.request(url, {}, status=409)
        self.assertEqual(self.request("cart")["items"], [])

    def test_retry_key_and_snapshot(self):
        self.add()
        body = {"confirmation_id": self.preview()["confirmation_id"], "idempotency_key": "one-request"}
        receipt = self.request("orders/place", body)
        self.assertEqual(self.request("orders/place", body)["order_id"], receipt["order_id"])
        self.assertEqual(len(self.request("orders")), 1)
        self.add()
        self.request("orders/place", {**body, "confirmation_id": self.preview()["confirmation_id"]}, status=409)
        self.assertEqual(receipt["items"][0]["unit_price_paise"], ONE["price"] * 100)

    def test_cancellation_and_history(self):
        start = datetime.now(timezone.utc)
        with patch.object(settings, "order_stage_seconds", (5, 6, 7, 8)), patch("commerce.orders.now", return_value=start):
            first = self.order()
            second = self.order()
            third = self.order()
        def path(order):
            return "orders/" + order["order_id"]
        with patch("commerce.orders.now", return_value=start + timedelta(seconds=5)):
            cancelled = self.request(path(first) + "/cancel", {})
            self.assertEqual(cancelled["status"], STATUSES[-1])
            self.assertEqual(len(cancelled["history"]), 3)
        with patch("commerce.orders.now", return_value=start + timedelta(seconds=11)):
            self.request(path(second) + "/cancel", {}, status=409)
            self.assertEqual(self.request(path(second))["status"], STATUSES[2])
        with patch("commerce.orders.now", return_value=start + timedelta(seconds=27)):
            for _ in range(2):
                events = self.request(path(third) + "/history")
                self.assertEqual([e["status"] for e in events], list(STATUSES[:5]))
            self.assertEqual(self.request(path(first))["status"], STATUSES[-1])
            self.assertEqual(len(self.request("orders?scope=past")), 3)
            self.assertFalse(self.request("orders?scope=current"))

    def test_egg_classification_overrides_missing_label(self):
        egg = next(d for d in DISHES.values() if d["veg_type"] == "egg" and
                   RESTAURANTS[d["restaurant_id"]] in OPEN)
        from models import DishAllergen
        self.auth = self.evaluate(diet="nonveg", allergens=["EGGS"], budget=5000)
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            entry = db.get(DishAllergen, (egg["id"], "egg"))
            if entry:
                db.delete(entry)
                db.commit()
                self.addCleanup(self.restore_egg_label, egg["id"])
        denied = self.add(egg, status=409)
        self.assertEqual(denied["code"], "ALLERGEN_CONFLICT")

    def restore_egg_label(self, dish_id):
        from models import DishAllergen
        with Session(self.db, join_transaction_mode="create_savepoint") as db:
            db.add(DishAllergen(dish_id=dish_id, label="egg"))
            db.commit()

    def test_checkout_revalidates_allergens_and_address(self):
        food = dish(FIRST, lambda d: bool(d["allergens"]))
        self.add(food)
        preview = self.preview()
        self.request("profile", {"allergens": food["allergens"]}, method="PATCH")
        self.place(preview, status=409)
        self.assertEqual(self.request("orders"), [])
        self.assertEqual(self.request("cart")["items"][0]["quantity"], 1)
        self.request("profile", {"allergens": []}, method="PATCH")
        preview = self.preview()
        self.request("profile", {"address": "New street"}, method="PATCH")
        self.place(preview, status=409)
        self.assertEqual(self.request("orders"), [])

    def test_closed_after_valid_preview(self):
        self.add()
        preview = self.preview()
        previous = self.mutate(Restaurant, FIRST["id"], is_open=False)
        self.addCleanup(self.mutate, Restaurant, FIRST["id"], **previous)
        self.assertEqual(self.place(preview, status=409)["code"], "RESTAURANT_CLOSED")
        self.assertEqual(self.request("cart")["total_paise"], ONE["price"] * 100)
        self.assertFalse(self.request("orders"))

    def test_atomic_failure_after_consumption(self):
        self.add()
        preview = self.preview()
        with patch.object(orders.Commerce, "record_status", side_effect=RuntimeError("isolated failure")):
            with self.assertRaisesRegex(RuntimeError, "isolated failure"):
                self.place(preview)
        self.assertEqual(self.request("orders"), [])
        self.assertEqual(self.request("cart")["version"], preview["cart"]["version"])
        self.assertEqual(self.place(preview)["status"], STATUSES[0])

    def test_reorder_uses_current_cap_and_prices(self):
        order = self.order()
        path = "orders/" + order["order_id"] + "/reorder"
        self.request("profile", {"budget": 1}, method="PATCH")
        self.request(path, {}, status=409)
        self.assertFalse(self.request("cart")["items"])
        self.request("profile", {"budget": 1000}, method="PATCH")
        previous = self.mutate(Dish, ONE["id"], price_paise=ONE["price"] * 100 + 1)
        self.addCleanup(self.mutate, Dish, ONE["id"], **previous)
        self.assertEqual(self.request(path, {})["total_paise"], order["total_paise"] + 1)
        self.assertEqual(self.request("orders/" + order["order_id"])["total_paise"], order["total_paise"])
        self.assertEqual(len(self.request("orders")), 1)

    def test_reorder_preview_revalidates_and_explains(self):
        order = self.order()
        path = "orders/" + order["order_id"] + "/reorder-preview"
        preview = self.request(path)
        self.assertEqual(preview["restaurant_id"], FIRST["id"])
        self.assertFalse(preview["cart_has_items"])
        self.assertFalse(preview["requires_switch"])
        self.assertTrue(preview["can_reorder"])
        self.assertFalse(preview["price_changed"])
        self.assertEqual(preview["current_total_paise"], order["total_paise"])
        self.assertEqual(preview["items"][0]["previous_unit_price_paise"], ONE["price"] * 100)

        old_price = self.mutate(Dish, ONE["id"], price_paise=ONE["price"] * 100 + 1)
        self.addCleanup(self.mutate, Dish, ONE["id"], **old_price)
        changed = self.request(path)
        self.assertTrue(changed["price_changed"])
        self.assertTrue(changed["items"][0]["price_changed"])
        self.assertEqual(changed["items"][0]["current_unit_price_paise"], ONE["price"] * 100 + 1)
        self.assertIn("PRICE_CHANGED", changed["items"][0]["reasons"])
        self.assertEqual(changed["current_total_paise"], order["total_paise"] + 1)

        self.add(OTHER)
        switched = self.request(path)
        self.assertTrue(switched["cart_has_items"])
        self.assertTrue(switched["requires_switch"])
        self.assertEqual(switched["current_restaurant_id"], OTHER["restaurant_id"])
        self.assertEqual(switched["current_total_paise"], order["total_paise"] + 1)

        self.request("profile", {"budget": 1}, method="PATCH")
        budget = self.request(path)
        self.assertTrue(budget["budget_approval_required"])
        self.assertLess(budget["remaining_paise"], 0)
        self.assertTrue(budget["can_reorder"])
        self.request("profile", {"budget": 5000}, method="PATCH")

        self.mutate(Restaurant, FIRST["id"], is_open=False)
        self.addCleanup(self.mutate, Restaurant, FIRST["id"], is_open=True)
        closed = self.request(path)
        self.assertFalse(closed["can_reorder"])
        self.assertIn("RESTAURANT_CLOSED", closed["blocking_problems"])
        self.assertFalse(closed["items"][0]["available"])
        self.assertIn("RESTAURANT_CLOSED", closed["items"][0]["reasons"])
        self.mutate(Restaurant, FIRST["id"], is_open=True)

        other = self.evaluate(**EXAMPLE)
        self.request(path, actor=other, status=404)

    def test_reorder_preview_reports_restrictions_and_replaces_after_confirmation(self):
        restricted = next(d for d in DISHES.values() if d["allergens"] and d["restaurant_id"] == FIRST["id"])
        self.request("cart", method="DELETE")
        self.add(restricted)
        order = self.place(self.preview())
        path = "orders/" + order["order_id"] + "/reorder-preview"
        self.request("profile", {"allergens": restricted["allergens"]}, method="PATCH")
        blocked = self.request(path)
        self.assertFalse(blocked["can_reorder"])
        self.assertIn("ALLERGEN_CONFLICT", blocked["blocking_problems"])
        self.assertFalse(blocked["items"][0]["compatible"])
        self.assertIn("ALLERGEN_CONFLICT", blocked["items"][0]["reasons"])
        self.request("profile", {"allergens": []}, method="PATCH")
        ready = self.request(path)
        self.assertTrue(ready["can_reorder"])
        self.add(OTHER)
        switched = self.request(path)
        self.assertTrue(switched["requires_switch"])
        cart = self.request("orders/" + order["order_id"] + "/reorder", {
            "cart_version": switched["cart_version"], "approve_switch": True,
        })
        self.assertEqual(cart["restaurant_id"], FIRST["id"])
        self.assertEqual(cart["items"][0]["dish_id"], restricted["id"])
        self.assertEqual(len(self.request("orders")), 1)

    def test_history_status_filters_and_validation(self):
        start = datetime.now(timezone.utc)
        with patch.object(settings, "order_stage_seconds", (5, 6, 7, 8)), patch("commerce.orders.now", return_value=start):
            delivered = self.order()
            cancelled = self.order()
            self.assertEqual(self.request("orders/" + cancelled["order_id"] + "/cancel", {})["status"], STATUSES[-1])
        with patch("commerce.orders.now", return_value=start + timedelta(seconds=20)):
            active = self.order()
        with patch("commerce.orders.now", return_value=start + timedelta(seconds=27)):
            delivered_rows = self.request("orders", params={"scope": "past", "status": "DELIVERED"})
            cancelled_rows = self.request("orders", params={"scope": "past", "status": "CANCELLED"})
            active_rows = self.request("orders", params={"scope": "current"})
            self.assertEqual([row["order_id"] for row in delivered_rows], [delivered["order_id"]])
            self.assertEqual([row["order_id"] for row in cancelled_rows], [cancelled["order_id"]])
            self.assertEqual([row["order_id"] for row in active_rows], [active["order_id"]])
            self.request("orders", params={"scope": "past", "status": "BOGUS"}, status=422)

    def test_an_address_is_required_for_regular_accounts(self):
        account = self.request("auth/signup", {"email": f"{uuid4().hex}@example.org",
                                               "password": uuid4().hex}, status=201)
        self.auth = fixtures.headers(account["token"])
        self.request("profile", {**EXAMPLE, "city": CITY}, method="PATCH")
        self.add()
        self.request("orders/preview", {}, status=422)
        self.request("profile", {"address": "Sample apartment"}, method="PATCH")
        self.assertEqual(self.preview()["cart"]["destination"]["address"], "Sample apartment")

    def test_checked_lower_limit_and_user_specific_approval(self):
        cap = ONE["price"] * 100
        self.add(budget_paise=cap)
        offer = self.add(status=409)["details"]
        other = self.evaluate(**EXAMPLE)
        self.request("cart/items", {"dish_id": ONE["id"], "quantity": 2,
                                   "budget_paise": cap, "budget_approval": offer["budget_approval"]},
                     actor=other, status=409)
        self.assertEqual(self.request("cart", actor=other)["items"], [])
        self.request("profile", {"budget": 1}, method="PATCH")
        self.request("orders/preview", {}, status=409)
        self.add(budget_approval=offer["budget_approval"], status=409)
        self.assertEqual(self.request("cart")["total_paise"], cap)

    def test_immediate_cancel(self):
        order = self.order()
        path = "orders/" + order["order_id"] + "/cancel"
        first = self.request(path, {})
        self.assertEqual(first["status"], STATUSES[-1])
        self.assertEqual(self.request(path, {}), first)


class LocalCommerce(fixtures.LocalDatabase, CommerceChecks, unittest.TestCase):
    pass


@unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Requires isolated schema on PostgreSQL")
class PostgresCommerce(fixtures.PostgresDatabase, CommerceChecks, unittest.TestCase):
    pass
