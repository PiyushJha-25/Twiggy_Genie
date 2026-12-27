"""Real PostgreSQL lock test. Independent sessions need a visible, disposable test schema."""
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
from uuid import uuid4

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from commerce.contracts import Add, CommerceError, Place, Restrictions
from commerce.orders import Commerce
from database import build_engine
from models import Address, Base, Order, OrderItem, Profile, User
from seed import seed
from test_commerce import CITY, ONE


class PlacementRace(unittest.TestCase):
    def test_sqlite_conditional_claim(self):
        tmp = self.enterContext(TemporaryDirectory(dir=Path(__file__).parent))
        engine = create_engine("sqlite:///" + (Path(tmp) / "race.db").as_posix(),
                               hide_parameters=True, connect_args={"timeout": 15})
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with engine.begin() as conn:
            seed(conn)

        # Force two independent readers through validation before either writes.
        # PostgreSQL takes a row lock earlier, so the SQL barrier is SQLite-only.
        claim = Barrier(2, timeout=15)

        @event.listens_for(engine, "before_cursor_execute")
        def simultaneous(conn, cursor, statement, parameters, context, executemany):
            if statement.upper().startswith("UPDATE ORDER_CONFIRMATIONS SET") and "consumed_at" in statement:
                claim.wait()

        self.run_race(engine)

    @unittest.skipUnless(os.getenv("TWIGGY_TEST_POSTGRES") == "1", "Opt in to the PostgreSQL race")
    def test_two_independent_transactions_place_once(self):
        from alembic import command
        from alembic.config import Config

        engine = build_engine(migrations=True)
        self.addCleanup(engine.dispose)
        # Only this unguessable test schema is committed and visible to both connections.
        schema = "test_race_" + uuid4().hex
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

        with engine.begin() as conn:
            cfg = Config(str(Path(__file__).with_name("alembic.ini")))
            cfg.attributes["connection"] = conn
            command.upgrade(cfg, "head")
            seed(conn)

        self.run_race(engine)

    def run_race(self, engine):
        with Session(engine, expire_on_commit=False) as db:
            user = User(is_evaluation=True, profile=Profile(diet="nonveg", budget_paise=500000))
            user.addresses = [Address(city=CITY)]
            db.add(user)
            db.commit()
            owner = user.id
            commerce = Commerce(db, user)
            commerce.add_to_cart(Add(dish_id=ONE["id"]))
            preview = commerce.preview_order(Restrictions())

        start = Barrier(2, timeout=30)

        def place():
            with Session(engine) as db:
                api = Commerce(db, db.get(User, owner))
                start.wait()
                try:
                    api.place_order(Place(confirmation_id=preview.confirmation_id))
                except CommerceError as exc:
                    return exc.code
                return "created"

        with ThreadPoolExecutor(max_workers=2) as workers:
            results = list(workers.map(lambda _: place(), range(2)))
        self.assertCountEqual(results, ["created", "CONFIRMATION_USED"])
        with Session(engine) as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(Order)), 1)
            self.assertEqual(db.scalar(select(func.count()).select_from(OrderItem)), 1)
