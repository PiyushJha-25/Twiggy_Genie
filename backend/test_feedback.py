"""Focused feedback checks against isolated SQLite and official catalogue records."""
import unittest
from uuid import UUID

from sqlalchemy.orm import Session

import test_foundation as fixtures
from models import Order
from test_commerce import ONE


class FeedbackChecks(fixtures.LocalDatabase, fixtures.ApiFixture, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.auth = self.evaluate(diet="nonveg", allergens=[], budget=5000)

    def request(self, path, body=None, method="GET", actor=None):
        return self.client.request(method, "/api/" + path, json=body,
                                   headers=actor or self.auth)

    def delivered(self, mark=True):
        add = self.request("cart/items", {"dish_id": ONE["id"], "quantity": 1}, "POST")
        self.assertEqual(add.status_code, 200)
        preview = self.request("orders/preview", {}, "POST").json()
        placed = self.request("orders/place", {"confirmation_id": preview["confirmation_id"]}, "POST")
        self.assertEqual(placed.status_code, 200)
        order = placed.json()
        if mark:
            with Session(self.db, join_transaction_mode="create_savepoint") as db:
                db.get(Order, UUID(order["order_id"])).status = "DELIVERED"
                db.commit()
        return order

    def payload(self, order):
        return {"overall": 5, "food": 4, "delivery": 5,
                "dish_ratings": {item["dish_id"]: 5 for item in order["items"]},
                "tags": ["Great Taste"], "review": "Tasty meal"}

    def test_submission_edit_aggregate_and_reminder(self):
        order = self.delivered()
        reminder = self.request("feedback/reminder").json()["order"]
        self.assertEqual(reminder["order_id"], order["order_id"])
        path = "orders/" + order["order_id"] + "/feedback"
        self.assertEqual(self.request(path, self.payload(order), "POST").status_code, 201)
        self.assertIsNone(self.request("feedback/reminder").json()["order"])
        self.assertEqual(self.request(path, self.payload(order), "POST").status_code, 409)
        changed = {**self.payload(order), "overall": 2, "review": "<b>late</b>", "tags": ["Late Delivery"]}
        self.assertEqual(self.request(path, changed, "PATCH").status_code, 200)
        self.assertEqual(self.request(path).json()["overall"], 2)
        reviews = self.request("restaurants/" + order["restaurant_id"] + "/reviews").json()
        self.assertEqual(reviews["count"], sum(reviews["distribution"].values()))
        self.assertEqual(reviews["average"], round(sum(int(score) * count for score, count
                         in reviews["distribution"].items()) / reviews["count"], 2))
        self.assertTrue(any(review["review"] == "<b>late</b>" for review in reviews["reviews"]))
        self.assertTrue(all("user_id" not in review for review in reviews["reviews"]))
        taste = self.request("feedback/taste").json()
        self.assertEqual(taste["dish_scores"][order["items"][0]["dish_id"]], 5)
        self.assertEqual(taste["restaurant_scores"][order["restaurant_id"]], 4)
        other = self.evaluate(diet="veg", allergens=[], budget=500)
        self.assertEqual(self.request("feedback/taste", actor=other).json(), {"dish_scores": {}, "restaurant_scores": {}})

    def test_validation_and_ownership(self):
        order = self.delivered()
        path = "orders/" + order["order_id"] + "/feedback"
        other = self.evaluate(diet="veg", allergens=[], budget=500)
        self.assertEqual(self.request(path, self.payload(order), "POST", other).status_code, 404)
        for change in ({"overall": 0}, {"dish_ratings": {"D9999": 5}},
                       {"tags": ["Great Taste", "Great Taste"]}, {"review": "x" * 1001}):
            self.assertEqual(self.request(path, {**self.payload(order), **change}, "POST").status_code, 422)
        self.assertEqual(self.request(path).status_code, 200)
        self.assertIsNone(self.request(path).json())

    def test_dismiss_and_undelivered(self):
        pending = self.delivered(mark=False)
        self.assertEqual(self.request("orders/" + pending["order_id"] + "/feedback",
                                      self.payload(pending), "POST").status_code, 409)
        order = self.delivered()
        path = "orders/" + order["order_id"] + "/feedback"
        self.assertEqual(self.request(path + "/dismiss", {}, "POST").status_code, 200)
        self.assertIsNone(self.request("feedback/reminder").json()["order"])
        self.assertEqual(self.request(path, self.payload(order), "POST").status_code, 201)
