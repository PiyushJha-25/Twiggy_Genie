"""Run via unittest or pytest. Only the opt-in PostgreSQL class contacts a server."""
import ast
import os
import secrets
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import jwt
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, event, func, inspect, select
from sqlalchemy.dialects.postgresql import dialect
from sqlalchemy.schema import CreateIndex, CreateTable
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from database import build_engine, session, settings, signing_key
from identity import AUDIENCE, ISSUER, passwords
from main import app
from models import Base, Dish, Restaurant, User
from seed import seed

EXAMPLE = {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}


def headers(token):
    return {"Authorization": f"Bearer {token}"}


class MigrationTests(unittest.TestCase):
    def test_diet_categories(self):
        cases = [
            ("veg", True, {"veg", "jain", "eggetarian", "nonveg"}),
            ("veg", False, {"veg", "eggetarian", "nonveg"}),
            ("egg", False, {"eggetarian", "nonveg"}),
            ("nonveg", False, {"nonveg"}),
            ("unknown", False, set()),
        ]
        for category, jain, expected in cases:
            dish = Dish(veg_type=category, jain_friendly=jain)
            allowed = {diet for diet in ("veg", "jain", "eggetarian", "nonveg", "unknown")
                       if dish.compatible_with_diet(diet)}
            self.assertEqual(allowed, expected)

    def test_squad_checkout_amount_constraint_sql(self):
        from models import SquadCheckoutConfirmation

        constraint = next(
            c for c in SquadCheckoutConfirmation.__table__.constraints
            if c.name == "ck_squad_checkout_confirmations_amount"
        )
        self.assertEqual(str(constraint.sqltext), "amount_paise > 0 AND squad_version > 0")
        migration = (Path(__file__).parent / "migrations" / "versions" / "0004_squad.py").read_text(
            encoding="utf-8"
        )
        artifact = (Path(__file__).parent / "migrations" / "0004_squad.sql").read_text(
            encoding="utf-8-sig"
        )
        self.assertIn('"amount_paise > 0 AND squad_version > 0"', migration)
        self.assertIn("CHECK (amount_paise > 0 AND squad_version > 0)", artifact)
        self.assertNotIn("0AND", migration)
        self.assertNotIn("0AND", artifact)

    def test_frozen_initial_postgres_ddl(self):
        revision = Path(__file__).parent / "migrations" / "versions" / "0001_foundation.py"
        definition = ast.parse(revision.read_text(encoding="utf-8"))
        upgrade = next(n for n in definition.body if isinstance(n, ast.FunctionDef) and n.name == "upgrade")
        statements = [ast.literal_eval(n.value.args[0]).strip() for n in upgrade.body]
        expected = []
        # Compare 0001 with its original shape. Later revisions are additive.
        later_tables = {
            "genie_conversations", "squads", "squad_members", "squad_invitations", "squad_cart_items",
            "squad_checkout_confirmations", "squad_cancel_confirmations", "squad_order_allocations",
            "squad_order_items",
        }
        later_columns = {
            "delivery_addresses": {"latitude", "longitude"},
            "carts": {"restrictions", "approval_hash", "latest_preview"},
            "order_confirmations": {"challenge_hash"},
            "orders": {"simulation", "squad_id", "squad_confirmation_id"},
        }
        for table in Base.metadata.sorted_tables:
            if table.name in later_tables:
                continue
            create = CreateTable(table)
            added = later_columns.get(table.name, set())
            create.columns = [c for c in create.columns if c.element.name not in added]
            sql = str(create.compile(dialect=dialect())).strip()
            if table.name == "orders":
                lines = [
                    line for line in sql.splitlines()
                    if "squad" not in line and "ck_orders_confirmation_kind" not in line
                ]
                for index, line in enumerate(lines):
                    if line.strip() == ")" and index and lines[index - 1].rstrip().endswith(","):
                        lines[index - 1] = lines[index - 1].rstrip()[:-1]
                sql = "\n".join(lines).replace("confirmation_id UUID,", "confirmation_id UUID NOT NULL,")
            expected.append(sql)
            expected.extend(str(CreateIndex(index).compile(dialect=dialect())).strip()
                            for index in sorted(table.indexes, key=lambda i: i.name))
        self.assertEqual(statements, expected)


class ApiFixture:
    def setUp(self):
        def isolated():
            with Session(self.db, expire_on_commit=False, join_transaction_mode="create_savepoint") as db:
                yield db

        app.dependency_overrides[session] = isolated
        self.addCleanup(app.dependency_overrides.pop, session)
        key = patch.object(settings, "jwt_secret", SecretStr(secrets.token_urlsafe(48)))
        key.start()
        self.addCleanup(key.stop)
        health = patch("main.engine", return_value=self.db)
        health.start()
        self.addCleanup(health.stop)
        self.client = self.enterContext(TestClient(app))

    def evaluate(self, **changes):
        response = self.client.post("/api/eval/token", json={**EXAMPLE, **changes})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(response.json()), ["token"])
        return headers(response.json()["token"])

class FoundationChecks(ApiFixture):
    def test_health_and_schema(self):
        self.assertTrue(set(Base.metadata.tables).issubset(inspect(self.db).get_table_names()))
        probes = []

        def check_probe(conn, cursor, statement, parameters, context, executemany):
            if statement.strip().upper() == "SELECT 1":
                probes.append(conn)

        event.listen(self.db, "before_cursor_execute", check_probe)
        try:
            response = self.client.get("/api/health/db")
        finally:
            event.remove(self.db, "before_cursor_execute", check_probe)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.assertTrue(probes)
        if self.db.dialect.name == "postgresql":
            self.assertIs(probes[0], self.db)
        with patch("main.engine", side_effect=RuntimeError("private data")):
            failure = self.client.get("/api/health/db")
            self.assertEqual(failure.status_code, 503)
            self.assertEqual(failure.json(), {"status": "unavailable"})

    def test_repeat_import(self):
        identity = self.evaluate()
        # LocalTests supplies an Engine. PostgresTests lends a Connection whose
        # outer transaction must survive the import and all API requests.
        with Session(self.db, join_transaction_mode="create_savepoint") as db, db.begin():
            conn = db.connection()
            users = select(User.__table__).order_by(User.id)
            users_before = conn.execute(users).all()
            distribution = seed(conn)
            self.assertEqual(sorted(distribution.values()), [20] * 6)
            for model, count in [(Restaurant, 120), (Dish, 3000)]:
                self.assertEqual(conn.scalar(select(func.count()).select_from(model)), count)
                self.assertEqual(conn.scalar(select(func.count(model.id.distinct()))), count)
            self.assertTrue(users_before)
            self.assertTrue(users_before == conn.execute(users).all(), "Seed changed user records")
        self.assertEqual(self.client.get("/api/profile", headers=identity).json()["budget"], 500)
        if self.db.dialect.name == "postgresql":
            self.assertIs(self.db.get_transaction(), self.outer)
            self.assertEqual(self.db.exec_driver_sql("SELECT current_schema()").scalar_one(), self.schema)

    def test_auth(self):
        email = f"{uuid4().hex}@example.org"
        credentials = dict(email=email, password="Valid!Password123", full_name="  María  Chen  ")
        signup = self.client.post("/api/auth/signup", json=credentials)
        self.assertEqual(signup.status_code, 201)
        duplicate = {**credentials, "email": email.upper()}
        self.assertEqual(self.client.post("/api/auth/signup", json=duplicate).status_code, 409)
        login_credentials = {"email": email, "password": credentials["password"]}
        login = self.client.post("/api/auth/login", json=login_credentials)
        self.assertEqual(login.status_code, 200)
        me = self.client.get("/api/auth/me", headers=headers(login.json()["token"]))
        self.assertEqual(me.json()["email"], email)
        self.assertEqual(self.client.get("/api/profile", headers=headers(login.json()["token"])).json()["full_name"],
                         "María Chen")
        self.assertEqual(set(me.json()), {"id", "email", "is_evaluation"})
        with Session(self.db) as db:
            stored = db.scalar(select(User.password_hash).filter_by(email=email))
            self.assertTrue(stored.startswith("$argon2id$"))
            self.assertTrue(passwords.verify(stored, credentials["password"]))
        for change in [{"password": "incorrect-password"}, {"email": "missing@example.org"}]:
            res = self.client.post("/api/auth/login", json={**login_credentials, **change})
            self.assertEqual(res.status_code, 401)
        bad = self.client.post("/api/auth/signup", json={"email": "bad", "password": "short"})
        self.assertEqual(bad.status_code, 422)
        self.assertNotIn("short", bad.text)

    def test_registration_rules_and_legacy_login(self):
        email = f"{uuid4().hex}@example.org"
        base = {"email": email, "password": "Valid!Password123", "full_name": "李 María"}
        for change in ({"password": "lowercase1!"}, {"password": "UPPERCASE1!"},
                       {"password": "NoNumber!"}, {"password": "NoSpecial123"},
                       {"full_name": "   "}, {"full_name": "123456"}, {"email": "bad-address"}):
            with self.subTest(change=change):
                self.assertEqual(self.client.post("/api/auth/signup", json={**base, **change}).status_code, 422)
        created = self.client.post("/api/auth/signup", json=base)
        self.assertEqual(created.status_code, 201)
        profile = self.client.get("/api/profile", headers=headers(created.json()["token"]))
        self.assertEqual(profile.json()["full_name"], "李 María")
        with Session(self.db) as db:
            user = db.scalar(select(User).filter_by(email=email))
            user.password_hash = passwords.hash("LegacyPassword1")
            db.commit()
        self.assertEqual(self.client.post("/api/auth/login", json={"email": email.upper(),
                         "password": "LegacyPassword1"}).status_code, 200)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": email,
                         "password": "wrong-password"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/signup", json={**base, "email": email.upper()}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/signup", json={**base, "email":
                         f"{uuid4().hex}@gmial.com"}).status_code, 201)

    def test_profile_ownership(self):
        first, second = self.evaluate(), self.evaluate()
        def get(path, who):
            response = self.client.get("/api/" + path, headers=who)
            self.assertEqual(response.status_code, 200)
            return response.json()

        a, b = get("auth/me", first), get("auth/me", second)
        self.assertTrue(a["is_evaluation"])
        self.assertNotEqual(a["id"], b["id"])
        original = get("profile", second)
        self.assertEqual({k: original[k] for k in EXAMPLE}, EXAMPLE)
        changes = dict(full_name="Test User", budget=255.25, city="Mumbai", address="Flat 12",
                       diet="jain", allergens=["dairy", "peanut"], spice_level=2, language="hi-IN")
        response = self.client.patch("/api/profile", headers=first, json=changes)
        self.assertEqual(response.status_code, 200)
        saved = get("profile", first)
        self.assertEqual(saved["version"], original["version"] + 1)
        self.assertEqual({k: saved[k] for k in changes}, changes)
        self.assertEqual(get("profile", second), original)
        forged = self.client.patch("/api/profile", headers=first, json={"user_id": b["id"]})
        self.assertEqual(forged.status_code, 422)
        self.assertEqual(get("profile", second), original)
        self.client.patch("/api/profile", headers=first, json={"city": "Pune", "allergens": []})
        updated = get("profile", first)
        self.assertIsNone(updated["address"])
        self.assertEqual(updated["allergens"], [])

    def test_diets(self):
        for diet in ["veg", "jain", "eggetarian", "nonveg"]:
            with self.subTest(diet=diet):
                token = self.evaluate(diet=diet)
                self.assertEqual(self.client.get("/api/profile", headers=token).json()["diet"], diet)

    def test_invalid_inputs(self):
        token = self.evaluate()
        for data in [{"budget": 0}, {"budget": -1}, {"budget": 3.001}, {"budget": True},
                     {"city": "Atlantis"}, {"allergens": ["unknown"]}, {"diet": "egg"}]:
            with self.subTest(data=data):
                self.assertEqual(self.client.post("/api/eval/token", json={**EXAMPLE, **data}).status_code, 422)
                self.assertEqual(self.client.patch("/api/profile", headers=token, json=data).status_code, 422)
        for data in [{}, {"full_name": " "}, {"address": ""}, {"language": "12"},
                     {"spice_level": 6}, {"budget": None}, {"version": 20}]:
            self.assertEqual(self.client.patch("/api/profile", headers=token, json=data).status_code, 422)
        self.assertEqual(self.client.get("/api/profile", headers=token).json()["version"], 1)

    def test_unauthorized(self):
        for route in ["/api/auth/me", "/api/profile"]:
            self.assertEqual(self.client.get(route).status_code, 401)
        self.assertEqual(self.client.patch("/api/profile", json={"budget": 30}).status_code, 401)
        token = self.evaluate()["Authorization"].split()[1]
        now = datetime.now(timezone.utc)
        claims = dict(sub=jwt.decode(token, signing_key(), algorithms=["HS256"], audience=AUDIENCE)["sub"],
                      iss=ISSUER, aud=AUDIENCE, iat=now, exp=now + timedelta(minutes=5))
        bad = ["invalid", jwt.encode(claims, secrets.token_urlsafe(48)),
               jwt.encode(claims, signing_key(), algorithm="HS384")]
        for changes in [{"exp": now - timedelta(minutes=1)}, {"sub": "bad"}, {"sub": str(uuid4())},
                        {"iss": "other"}, {"aud": "other"}]:
            bad.append(jwt.encode({**claims, **changes}, signing_key()))
        for invalid in bad:
            self.assertEqual(self.client.get("/api/auth/me", headers=headers(invalid)).status_code, 401)


class LocalDatabase:
    @classmethod
    def setUpClass(cls):
        cls.db = create_engine("sqlite://", poolclass=StaticPool,
                               connect_args={"check_same_thread": False}, hide_parameters=True)
        cls.addClassCleanup(cls.db.dispose)

        @event.listens_for(cls.db, "connect")
        def enforce_foreign_keys(conn, record):
            conn.execute("PRAGMA foreign_keys=ON")

        Base.metadata.create_all(cls.db)
        with cls.db.begin() as conn:
            seed(conn)


class LocalTests(LocalDatabase, FoundationChecks, unittest.TestCase):
    pass


class PostgresDatabase:
    @classmethod
    def setUpClass(cls):
        from alembic import command
        from alembic.config import Config

        db = build_engine(migrations=True)
        cls.addClassCleanup(db.dispose)
        cls.db = db.connect()
        cls.addClassCleanup(cls.db.close)
        cls.outer = cls.db.begin()
        cls.addClassCleanup(cls.outer.rollback)
        cls.schema = schema = "test_" + uuid4().hex
        cls.db.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
        cls.db.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
        config = Config(str(Path(__file__).with_name("alembic.ini")))
        config.attributes["connection"] = cls.db
        command.upgrade(config, "head")
        assert set(Base.metadata.tables).issubset(inspect(cls.db).get_table_names(schema=schema))
        seed(cls.db)


@unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Opt in to isolated PostgreSQL tests")
class PostgresTests(PostgresDatabase, FoundationChecks, unittest.TestCase):
    pass
