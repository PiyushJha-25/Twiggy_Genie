"""Load only official catalogue records. Run from the workspace with python backend/seed.py."""
import json
from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from database import ROOT, engine
from models import ALLERGENS, Dish, DishAllergen, Restaurant

DATA = ROOT / "data" / "twiggy_genie_v1"


def read(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def catalogue():
    restaurants = read("restaurants")
    dishes = read("dishes")
    ids = {row["id"] for row in restaurants}
    cities = Counter(row["city"] for row in restaurants)
    if len(restaurants) != 120 or len(ids) != 120 or sorted(cities.values()) != [20] * 6:
        raise ValueError("Unexpected restaurant inventory")
    if len(dishes) != 3000 or len({row["id"] for row in dishes}) != 3000:
        raise ValueError("Unexpected dish inventory")
    if Counter(row["restaurant_id"] for row in dishes) != Counter(dict.fromkeys(ids, 25)):
        raise ValueError("Invalid menu references")
    labels = []
    for row in dishes:
        price = row.pop("price") * 100
        if price != int(price) or price <= 0:
            raise ValueError("Invalid price")
        row["price_paise"] = int(price)
        for label in row.pop("allergens"):
            if label not in ALLERGENS:
                raise ValueError("Unexpected allergen")
            labels.append({"dish_id": row["id"], "label": label})
    return restaurants, dishes, labels


def seed(conn):
    restaurants, dishes, labels = catalogue()
    insert = pg_insert if conn.dialect.name == "postgresql" else sqlite_insert
    for table, rows in [(Restaurant, restaurants), (Dish, dishes), (DishAllergen, labels)]:
        for start in range(0, len(rows), 250):
            statement = insert(table).values(rows[start:start + 250])
            conn.execute(statement.on_conflict_do_nothing(index_elements=list(table.__table__.primary_key)))

        # Refuse divergent records, including stale metadata, instead of overwriting them.
        columns = [table.__table__.c[key] for key in rows[0]]
        actual = conn.execute(select(*columns)).all()
        expected = {tuple(row[col.name] for col in columns) for row in rows}
        if len(actual) != len(rows) or set(actual) != expected:
            raise ValueError(f"Catalogue mismatch in {table.__tablename__}")

    return dict(conn.execute(select(Restaurant.city, func.count()).group_by(Restaurant.city)).all())


if __name__ == "__main__":
    try:
        with engine().begin() as connection:
            distribution = seed(connection)
        print("Verified 120 restaurants and 3000 dishes", distribution)
    except Exception:
        raise SystemExit("Seed failed. Check the migration, connectivity and catalogue integrity.") from None
