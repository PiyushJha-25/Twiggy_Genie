"""Explicit NVIDIA-to-SDK order test in disposable memory, independent of application DB."""
import argparse
import json
import logging
from pathlib import Path
import sys
from time import perf_counter
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import test_foundation as fixtures
from database import settings


class ConnectedAgent(fixtures.LocalDatabase, fixtures.ApiFixture, unittest.TestCase):
    def runTest(self):
        self.auth = self.evaluate(budget=500, diet="veg", allergens=["peanut"])
        self.revision = 0
        self.review = None
        self.model = settings.nvidia_model
        self.started = perf_counter()
        results = self.turn("Show me cheap vegetarian dishes below Rs 300 without peanuts.")
        options = [r["dish"] for r in results["recommendation"]]
        self.assertTrue(options)
        self.assertTrue(all(r["price_paise"] <= 30000 and r["veg_type"] == "veg" and
                            "peanut" not in r["listed_allergens"] for r in options))
        self.turn("Pehla wala ek plate cart mein add karo.")
        self.check_review("edit")
        edit = self.review["summary"]["edit"]
        self.assertEqual((edit["dish_id"], edit["quantity"], edit["action"]), (options[0]["dish_id"], 1, "add"))
        self.assertEqual(self.review["summary"]["current"], [])
        self.accept("edit")
        self.assertEqual(self.frames["cart"][0]["items"][0]["quantity"], 1)
        self.turn("Show my checkout preview.")
        self.check_review("checkout")
        cart = self.review["summary"]["cart"]
        self.assertEqual([(line["dish_id"], line["quantity"]) for line in cart["items"]],
                         [(options[0]["dish_id"], 1)])
        self.assertEqual(cart["total_paise"], options[0]["price_paise"])
        self.accept("checkout")
        self.assertEqual(self.frames["order"][0]["items"][0]["dish_id"], options[0]["dish_id"])
        placed = self.frames["order"][0]["order_id"]
        self.turn("Mera order track karo")
        self.assertTrue(self.frames["order"])
        self.assertEqual(self.frames["order"][0]["order_id"], placed)
        self.turn("Please cancel this order")
        self.check_review("cancel")
        self.assertEqual(self.review["summary"]["order_id"], placed)
        self.accept("cancel")
        self.assertEqual(self.frames["order"][0]["status"], "CANCELLED")
        print(self.model, "simulated journey PASS", round(perf_counter()-self.started, 2), "seconds")

    def turn(self, message=None):
        data = {"revision": self.revision}
        if message:
            data["message"] = message
        else:
            data.update(decision="approve", nonce=self.review["nonce"])
        start = perf_counter()
        response = self.client.post("/api/genie/stream", json=data, headers=self.auth)
        self.assertEqual(response.status_code, 200)
        self.frames = {}
        for frame in response.text.split("\n\n"):
            if frame.startswith("event: "):
                event, raw = frame.split("\ndata: ")
                self.frames.setdefault(event[7:], []).append(json.loads(raw))
        end = self.frames["done"][0]
        self.revision = end["revision"]
        self.review = self.frames.get("confirmation", [None])[0]
        trace = [row["name"] for row in self.frames.get("tool_call", [])]
        code = self.frames.get("error", [{}])[0].get("code", "OK")
        route = self.frames.get("planned", [{}])[0]
        review = self.review["kind"] if self.review else "none"
        print(self.model, "turn", self.revision, round(perf_counter()-start, 2), "seconds", trace, code,
              "route", route.get("source", "decision"), route.get("intent", "-"),
              "options", route.get("option_count", 0), "selector", route.get("has_selection"), "review", review,
              "diagnostic", self.frames.get("plan_error", []))
        if message:
            self.assertFalse(set(trace).intersection({"add_to_cart", "place_order", "cancel_order"}))
        self.assertTrue(end["ok"])
        return self.frames

    def check_review(self, kind):
        self.assertIsNotNone(self.review, "Expected a review, but this turn returned none")
        self.assertEqual(self.review["kind"], kind)

    def accept(self, kind):
        self.check_review(kind)
        self.turn()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", required=True,
                        help="Use free NVIDIA quota and authorize the isolated simulated order and cancellation")
    parser.parse_args()
    logging.disable(logging.CRITICAL)
    success = True
    with patch.object(settings, "nvidia_enable_fallback", False):
        outcome = unittest.TestResult()
        unittest.TestSuite([ConnectedAgent()]).run(outcome)
        if not outcome.wasSuccessful() or not outcome.testsRun:
            print(settings.nvidia_model, "journey FAILED")
            # Keep request bodies, authorization headers and review references out of reports.
            for _, report in outcome.failures + outcome.errors:
                lines = [line.strip() for line in report.splitlines() if 'in runTest' in line]
                print("Failure location:", lines[-1].split(", in")[0] if lines else "fixture/transport",
                      "assertion" if "AssertionError:" in report else "exception")
            success = False
    sys.exit(0 if success else 1)
