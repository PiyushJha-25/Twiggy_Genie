"""Exercise the SDK over JSON-RPC and a real loopback HTTP socket using isolated data."""
import asyncio
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import runpy
import secrets
import socket
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

import jwt
from pydantic import SecretStr
from sqlalchemy.orm import Session
import uvicorn

import test_foundation as fixtures
import test_commerce as catalogue
from database import session, settings, signing_key
from identity import AUDIENCE, ISSUER
from main import app

SMOKE = Path(__file__).resolve().parents[1] / "evals" / "mcp_smoke_test.py"
HOST = "127.0.0.1:8010"


class ProtocolChecks(fixtures.ApiFixture):
    def setUp(self):
        super().setUp()
        self.auth = self.evaluate(**catalogue.EXAMPLE)

    def rpc(self, method, params, actor=None, **headers):
        return self.client.post("/mcp", headers={
            **(self.auth if actor is None else actor), "Host": HOST,
            "Accept": "application/json, text/event-stream", **headers},
            json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
            follow_redirects=False)

    def call(self, name, args=None, *, error=None, actor=None):
        reply = self.rpc("tools/call", {"name": name, "arguments": args or {}}, actor)
        self.assertEqual(reply.status_code, 200)
        result = reply.json()["result"]
        self.assertEqual(result["isError"], error is not None, name)
        data = result["structuredContent"]
        if error:
            self.assertEqual(data["code"], error)
        return data

    def test_transport_auth_and_security(self):
        expired = jwt.encode({"sub": "00000000-0000-0000-0000-000000000001", "aud": AUDIENCE,
                              "iss": ISSUER, "iat": 1, "exp": 2}, signing_key())
        for actor in [{}, fixtures.headers("invalid"), fixtures.headers(expired)]:
            self.assertEqual(self.rpc("tools/list", {}, actor).status_code, 401)
        self.assertEqual(self.rpc("tools/list", {}, Host="elsewhere.invalid").status_code, 421)
        self.assertEqual(self.rpc("tools/list", {}, Origin="https://elsewhere.invalid").status_code, 403)
        self.assertEqual(self.rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "integration", "version": "1"}}).json()["result"]["protocolVersion"], "2025-06-18")
        self.call("unknown", error="UNKNOWN_TOOL")
        self.call("view_cart", {"user_id": "foreign"}, error="INVALID_INPUT")
        self.call("get_menu", {"restaurant_id": "R999"}, error="RESTAURANT_NOT_FOUND")
        malformed = self.client.post("/mcp", headers=self.auth, json={"unexpected": "private sentinel"})
        self.assertEqual(malformed.status_code, 400)
        self.assertNotIn("private sentinel", malformed.text)
        self.assertEqual(self.client.post("/mcp", headers=self.auth, content=b" " * 65537).status_code, 413)

    def test_shared_checkout_and_ownership(self):
        other = self.evaluate(**catalogue.EXAMPLE)
        args = {"dish_id": catalogue.ONE["id"]}
        self.assertEqual(self.client.post("/api/cart/items", json=args, headers=self.auth).status_code, 200)
        self.assertEqual(self.call("view_cart")["items"][0]["quantity"], 1)
        self.call("add_to_cart", args)
        self.assertEqual(self.client.get("/api/cart", headers=self.auth).json()["items"][0]["quantity"], 2)
        self.assertFalse(self.call("view_cart", actor=other)["items"])
        self.call("add_to_cart", {"dish_id": catalogue.OTHER["id"]}, error="CART_REPLACEMENT_REQUIRED")
        self.call("place_order", {"confirmed": True}, error="INVALID_INPUT")
        self.call("place_order", {"confirmation_id": str(uuid4()), "confirmed": True},
                  error="INVALID_CONFIRMATION")
        preview = self.call("preview_order")
        approval = {"confirmation_id": preview["confirmation_id"], "confirmed": True}
        self.call("place_order", {"confirmation_id": preview["confirmation_id"]}, error="INVALID_INPUT")
        self.call("place_order", approval, actor=other, error="INVALID_CONFIRMATION")
        self.call("preview_order")
        self.call("place_order", approval, error="STALE_CONFIRMATION")
        approval["confirmation_id"] = self.call("preview_order")["confirmation_id"]
        with patch("commerce.orders.now", return_value=datetime.now(timezone.utc) + timedelta(minutes=6)):
            self.call("place_order", approval, error="CONFIRMATION_EXPIRED")
        order = self.call("place_order", approval)
        self.call("place_order", approval, error="CONFIRMATION_USED")
        key = {"order_id": order["order_id"]}
        path = "/api/orders/" + key["order_id"]
        self.assertEqual(self.client.get(path, headers=self.auth).json()["status"], "PLACED")
        for tool in ["track_order", "cancel_order"]:
            self.call(tool, key, actor=other, error="ORDER_NOT_FOUND")
        self.assertEqual(self.client.post(path + "/cancel", headers=self.auth).status_code, 200)
        self.assertEqual(self.call("track_order", key)["status"], "CANCELLED")

    def test_diets_allergens_and_catalogue_text(self):
        rows = [d for d in catalogue.DISHES.values() if catalogue.RESTAURANTS[d["restaurant_id"]] in catalogue.OPEN]
        for diet, labels, row, code in [
            ("veg", [], next(d for d in rows if d["veg_type"] == "nonveg"), "DIET_CONFLICT"),
            ("jain", [], next(d for d in rows if d["veg_type"] == "veg" and not d["jain_friendly"]), "DIET_CONFLICT"),
            ("eggetarian", ["egg"], next(d for d in rows if d["veg_type"] == "egg"), "ALLERGEN_CONFLICT"),
            *(("nonveg", [label], next(d for d in rows if label in d["allergens"]), "ALLERGEN_CONFLICT")
              for label in ["peanut", "dairy"]),
        ]:
            who = self.evaluate(diet=diet, allergens=labels)
            self.call("add_to_cart", {"dish_id": row["id"], "diet": "nonveg"}, actor=who, error=code)
            self.assertFalse(self.call("view_cart", actor=who)["items"])
        store = next(r for r in catalogue.RESTAURANTS.values() if len(r["description"]) > 100)
        menu = self.call("get_menu", {"restaurant_id": store["id"]})
        self.assertNotIn(store["description"], str(menu))
        self.assertNotIn("description", menu["restaurant"])

    def test_egg_peanut_filtered_in_catalogue_and_mcp(self):
        open_ids = {r["id"] for r in catalogue.RESTAURANTS.values() if r in catalogue.OPEN}
        dishes = {d["id"]: d for d in catalogue.DISHES.values() if d["restaurant_id"] in open_ids}
        def unsafe(d, label):
            return (d["veg_type"] == "egg" or "egg" in d["allergens"]) if label == "egg" else label in d["allergens"]
        def any_unsafe(d):
            return unsafe(d, "egg") or unsafe(d, "peanut")
        store = next(r for r in catalogue.RESTAURANTS.values() if r["id"] in open_ids and
                     any(unsafe(d, "egg") for d in dishes.values() if d["restaurant_id"] == r["id"]) and
                     any(unsafe(d, "peanut") for d in dishes.values() if d["restaurant_id"] == r["id"]) and
                     any(not any_unsafe(d) for d in dishes.values() if d["restaurant_id"] == r["id"]))
        rows = {d["id"]: d for d in dishes.values() if d["restaurant_id"] == store["id"]}
        who = self.evaluate(city=store["city"], diet="nonveg", allergens=[], budget=5000)
        for labels in (["egg"], ["peanut"], ["egg", "peanut"]):
            excluded = {d for d in rows if any(unsafe(rows[d], label) for label in labels)}
            self.assertTrue(excluded)
            rest = self.client.get("/api/restaurants", headers=who, params={
                "city": store["city"], "restaurant_name": store["name"], "allergens": labels,
            }).json()
            match = next(x for x in rest["restaurants"] if x["id"] == store["id"])
            mcp = self.call("search_restaurants", {
                "city": store["city"], "restaurant_name": store["name"], "allergens": labels,
            }, actor=who)
            mcp_match = next(x for x in mcp["restaurants"] if x["id"] == store["id"])
            for result in (match, mcp_match):
                ids = {d["dish_id"] for d in result["matching_dishes"]}
                self.assertFalse(excluded & ids)
                self.assertTrue(all(not any(unsafe(rows[i], label) for label in labels) for i in ids))
            rest_menu = self.client.get(f"/api/restaurants/{store['id']}/menu", headers=who,
                                        params={"allergens": labels, "limit": 100}).json()
            mcp_menu = self.call("get_menu", {"restaurant_id": store["id"], "allergens": labels, "limit": 100}, actor=who)
            for menu in (rest_menu, mcp_menu):
                ids = {d["dish_id"] for d in menu["dishes"]}
                self.assertFalse(excluded & ids)
                self.assertTrue(all(not any(unsafe(rows[i], label) for label in labels) for i in ids))
        full = self.call("get_menu", {"restaurant_id": store["id"], "limit": 100,
                                      "include_incompatible": True}, actor=who)
        filtered = self.call("get_menu", {"restaurant_id": store["id"], "limit": 100,
                                          "allergens": ["egg", "peanut"]}, actor=who)
        unsafe_ids = {d for d, row in rows.items() if any_unsafe(row)}
        self.assertTrue(unsafe_ids & {d["dish_id"] for d in full["dishes"]})
        self.assertFalse(unsafe_ids & {d["dish_id"] for d in filtered["dishes"]})

    def test_separate_budget_and_high_value_challenges(self):
        item = next(d for d in catalogue.DISHES.values() if "paneer biryani" in d["name"].lower()
                    and d["price"] > 200 and catalogue.RESTAURANTS[d["restaurant_id"]]["is_open"])
        self.auth = self.evaluate(city=catalogue.RESTAURANTS[item["restaurant_id"]]["city"],
                                  diet="veg", allergens=[], budget=400)
        edit = {"dish_id": item["id"], "quantity": 10}
        proposal = self.call("add_to_cart", edit, error="BUDGET_EXCEEDED")["details"]
        self.assertFalse(self.call("view_cart")["items"])
        self.call("add_to_cart", {**edit, "budget_approval": proposal["budget_approval"]})
        preview = self.call("preview_order")
        self.assertTrue(preview["requires_extra_approval"])
        approve = {"confirmed": True, "confirmation_id": preview["confirmation_id"]}
        challenge = self.call("place_order", approve, error="EXTRA_APPROVAL_REQUIRED")["details"]
        self.assertFalse(self.client.get("/api/orders", headers=self.auth).json())
        self.call("place_order", {**approve, "challenge_id": "invalid"}, error="INVALID_CHALLENGE")
        self.assertEqual(self.call("place_order", {**approve, "challenge_id": challenge["challenge_id"]})
                         ["total_paise"], proposal["proposed_total_paise"])


class LocalProtocol(fixtures.LocalDatabase, ProtocolChecks, unittest.TestCase):
    def test_assistant_access_scope_and_revocation(self):
        account = {"email": "assistant@example.org", "password": secrets.token_urlsafe(24)}
        login = self.client.post("/api/auth/signup", json=account)
        auth = fixtures.headers(login.json()["token"])
        path = "/api/profile/assistant"
        self.assertEqual(self.client.post(path, headers=auth,
                         json={**account, "password": secrets.token_urlsafe(24)}).status_code, 403)
        created = self.client.post(path, headers=auth, json=account)
        self.assertEqual(created.status_code, 200)
        actor = fixtures.headers(created.json()["access"])
        self.assertEqual(self.client.get("/api/profile", headers=actor).status_code, 401)
        self.assertEqual(self.rpc("tools/list", {}, actor).status_code, 200)
        self.assertEqual(self.client.delete(path, headers=auth).status_code, 200)
        self.assertEqual(self.rpc("tools/list", {}, actor).status_code, 401)
        self.assertEqual(self.client.get("/api/profile", headers=auth).status_code, 200)


@unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Opt in to isolated PostgreSQL tests")
class PostgresProtocol(fixtures.PostgresDatabase, ProtocolChecks, unittest.TestCase):
    pass


class SDKClientTests(fixtures.LocalDatabase, unittest.TestCase):
    def test_loopback_client(self):
        def isolated():
            with Session(self.db, expire_on_commit=False) as db:
                yield db

        app.dependency_overrides[session] = isolated
        self.addCleanup(app.dependency_overrides.pop, session)
        self.enterContext(patch.object(settings, "jwt_secret", SecretStr(secrets.token_urlsafe(48))))
        sock = self.enterContext(socket.socket())
        sock.bind(("127.0.0.1", 0))
        host = "127.0.0.1:" + str(sock.getsockname()[1])
        self.enterContext(patch.object(settings, "mcp_allowed_hosts", host))
        web = uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False, ws="none"))
        thread = threading.Thread(target=web.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 10
            while not web.started and thread.is_alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            self.assertTrue(web.started)
            base = "http://" + host
            asyncio.run(runpy.run_path(str(SMOKE))["smoke"](base, base + "/mcp"))
        finally:
            web.should_exit = True
            thread.join(timeout=10)
