"""Opt-in NVIDIA planner evaluation. Uses compact official dish metadata. No checkout calls."""
import argparse
import asyncio
import logging
from pathlib import Path
import sys
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from database import settings
from nvidia import plan, PlannerError
from seed import read

CASES = [
    ("English", "Find vegetarian biryani under Rs 300 without peanuts.",
     lambda p: p.intent == "search_restaurants" and p.diet == "veg" and "peanut" in p.allergens
     and p.max_price_paise == 30000 and "biryani" in (p.dish_name or "").lower()),
    ("Hinglish", "Jain khana dikhao, 400 rupaye ke andar, dairy nahi.",
     lambda p: p.intent == "search_restaurants" and p.hinglish and p.diet == "jain"
     and "dairy" in p.allergens and p.max_price_paise == 40000),
    ("selection", "Pehla wala do plates add karo", lambda p: p.intent == "add_to_cart"
     and p.action == "add" and p.quantity == 2),
    ("checkout", "Show the checkout preview", lambda p: p.intent == "preview_order"),
]


async def run():
    model = settings.nvidia_model
    if not model:
        return False
    context = {"cart": [], "options": [], "last_requests": []}
    for label, message, predicate in CASES:
        if label == "selection":
            dish = next(row for row in read("dishes") if row["jain_friendly"] and
                        "dairy" not in row["allergens"] and row["price"] <= 200)
            context["options"] = [{"choice": 1, "dish_id": dish["id"], "price_paise": dish["price"] * 100}]
        started = perf_counter()
        try:
            result = await plan(dict(context, message=message), [model], allow_repair=False)
            valid = predicate(result)
            if label == "selection":
                chosen = context["options"][0]["dish_id"]
                valid &= (result.choice == 1 or result.dish_id == chosen) and result.dish_id in (None, chosen)
            print(model, label, round(perf_counter()-started, 2), "s", result.intent,
                  "PASS" if valid else "ARGUMENT_MISMATCH")
            if not valid:
                return False
            context["last_requests"].append(message)
            if label == "selection" and valid:
                context["cart"] = [dict(context["options"][0], quantity=result.quantity)]
        except PlannerError as exc:
            print(model, label, round(perf_counter()-started, 2), "s", str(exc), exc.reason, exc.fields)
            return False
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", required=True, action="store_true")
    parser.parse_args()
    logging.disable(logging.CRITICAL)
    try:
        success = asyncio.run(run())
    except Exception:
        print("Live check interrupted")
        success = False
    sys.exit(0 if success else 1)
