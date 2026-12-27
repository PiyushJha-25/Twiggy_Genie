"""Authenticated post-delivery feedback and public, anonymous aggregates."""
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from commerce.orders import Commerce
from identity import DB, Principal
from models import Dish, Order, OrderFeedback, OrderItem, Restaurant

router = APIRouter(prefix="/api", tags=["Feedback"])
Tag = Literal["Great Taste", "Good Packaging", "Value for Money",
              "Late Delivery", "Cold Food", "Poor Packaging"]


class FeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overall: int = Field(ge=1, le=5, strict=True)
    food: int = Field(ge=1, le=5, strict=True)
    delivery: int = Field(ge=1, le=5, strict=True)
    dish_ratings: dict[str, int]
    tags: list[Tag] = Field(default_factory=list, max_length=6)
    review: str = Field(default="", max_length=1000)


@router.get("/feedback/taste")
def personal_taste(user: Principal, db: DB):
    """Only this user's submitted ratings; no inferred or catalogue reviews."""
    rows = db.execute(
        select(OrderFeedback, Order).join(Order, Order.id == OrderFeedback.order_id)
        .where(Order.user_id == user.id, OrderFeedback.overall.is_not(None))
        .order_by(OrderFeedback.updated_at.desc()).limit(50)
    ).all()
    dishes: dict[str, list[int]] = {}
    restaurants: dict[str, list[int]] = {}
    for feedback, order in rows:
        restaurants.setdefault(order.restaurant_id, []).append(feedback.food)
        for dish_id, score in feedback.dish_ratings.items():
            dishes.setdefault(dish_id, []).append(score)
    return {
        "dish_scores": {key: round(sum(values) / len(values), 2) for key, values in dishes.items()},
        "restaurant_scores": {key: round(sum(values) / len(values), 2) for key, values in restaurants.items()},
    }


def owned_delivered(db, user, order_id):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if order is None:
        raise HTTPException(404, "Order not found")
    # The shared simulator persists overdue stages before eligibility is checked.
    Commerce(db, user).track_order(order_id)
    db.refresh(order)
    if order.status != "DELIVERED":
        raise HTTPException(409, "Feedback is available after delivery.")
    return order


def validate_items(db, order_id, body):
    ids = set(db.scalars(select(OrderItem.dish_id).where(OrderItem.order_id == order_id)))
    if set(body.dish_ratings) != ids or any(type(score) is not int or not 1 <= score <= 5
                                            for score in body.dish_ratings.values()):
        raise HTTPException(422, "Rate each dish in this order from 1 to 5.")
    if len(set(body.tags)) != len(body.tags):
        raise HTTPException(422, "Choose each feedback tag once.")
    body.review = body.review.strip()


def feedback_view(row):
    return {"order_id": str(row.order_id), "overall": row.overall, "food": row.food,
            "delivery": row.delivery, "dish_ratings": row.dish_ratings, "tags": row.tags,
            "review": row.review or "", "created_at": row.created_at,
            "updated_at": row.updated_at}


@router.get("/orders/{order_id}/feedback")
def get_feedback(order_id: UUID, user: Principal, db: DB):
    order = db.scalar(select(Order.id).where(Order.id == order_id, Order.user_id == user.id))
    if order is None:
        raise HTTPException(404, "Order not found")
    row = db.get(OrderFeedback, order_id)
    return feedback_view(row) if row and row.overall else None


@router.post("/orders/{order_id}/feedback", status_code=201)
def create_feedback(order_id: UUID, body: FeedbackInput, user: Principal, db: DB):
    owned_delivered(db, user, order_id)
    validate_items(db, order_id, body)
    row = db.get(OrderFeedback, order_id)
    if row and row.overall:
        raise HTTPException(409, "This order already has feedback. Edit it instead.")
    if row is None:
        row = OrderFeedback(order_id=order_id, user_id=user.id)
        db.add(row)
    row.overall, row.food, row.delivery = body.overall, body.food, body.delivery
    row.dish_ratings, row.tags, row.review = body.dish_ratings, body.tags, body.review
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Feedback was already submitted.") from None
    db.refresh(row)
    return feedback_view(row)


@router.patch("/orders/{order_id}/feedback")
def edit_feedback(order_id: UUID, body: FeedbackInput, user: Principal, db: DB):
    owned_delivered(db, user, order_id)
    validate_items(db, order_id, body)
    row = db.scalar(select(OrderFeedback).where(OrderFeedback.order_id == order_id,
                                                 OrderFeedback.user_id == user.id).with_for_update())
    if row is None or row.overall is None:
        raise HTTPException(404, "Feedback not found")
    row.overall, row.food, row.delivery = body.overall, body.food, body.delivery
    row.dish_ratings, row.tags, row.review = body.dish_ratings, body.tags, body.review
    db.commit()
    db.refresh(row)
    return feedback_view(row)


@router.post("/orders/{order_id}/feedback/dismiss")
def dismiss_feedback(order_id: UUID, user: Principal, db: DB):
    owned_delivered(db, user, order_id)
    row = db.get(OrderFeedback, order_id)
    if row is None:
        row = OrderFeedback(order_id=order_id, user_id=user.id, dismissed_at=datetime.now(timezone.utc))
        db.add(row)
    elif row.overall is None:
        row.dismissed_at = datetime.now(timezone.utc)
    db.commit()
    return {"dismissed": True}


@router.get("/feedback/reminder")
def feedback_reminder(user: Principal, db: DB):
    commerce = Commerce(db, user)
    offset = 0
    while True:
        page = commerce.order_history("past", 100, offset)
        for order in page:
            if order.status != "DELIVERED":
                continue
            row = db.get(OrderFeedback, order.order_id)
            if row is None:
                return {"order": order.model_dump(mode="json")}
            if row.overall is None and row.dismissed_at is None:
                return {"order": order.model_dump(mode="json")}
        if len(page) < 100:
            return {"order": None}
        offset += 100


@router.get("/restaurants/{restaurant_id}/reviews")
def restaurant_reviews(restaurant_id: str, user: Principal, db: DB,
                       sort: Literal["recent", "highest", "lowest"] = "recent",
                       limit: int = Query(20, ge=1, le=50), offset: int = Query(0, ge=0)):
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(404, "Restaurant not found")
    rows = db.execute(select(OrderFeedback, Order).join(Order, Order.id == OrderFeedback.order_id)
                      .where(Order.restaurant_id == restaurant_id, OrderFeedback.overall.is_not(None))).all()
    distribution = {str(score): 0 for score in range(1, 6)}
    dish_totals = {}
    for feedback, _ in rows:
        distribution[str(feedback.overall)] += 1
        for dish_id, score in feedback.dish_ratings.items():
            total, count = dish_totals.get(dish_id, (0, 0))
            dish_totals[dish_id] = (total + score, count + 1)
    if sort == "recent":
        rows.sort(key=lambda pair: pair[0].updated_at, reverse=True)
    else:
        rows.sort(key=lambda pair: (pair[0].overall, pair[0].updated_at), reverse=sort == "highest")
    names = {dish.id: dish.name for dish in db.scalars(
        select(Dish).where(Dish.id.in_(dish_totals)))}
    return {
        "count": len(rows),
        "average": round(sum(int(score) * count for score, count in distribution.items()) / len(rows), 2) if rows else None,
        "distribution": distribution,
        "dish_ratings": {dish_id: {"name": names.get(dish_id, dish_id),
                                   "average": round(total / count, 2), "count": count}
                         for dish_id, (total, count) in dish_totals.items()},
        "reviews": [{"overall": row.overall, "food": row.food, "delivery": row.delivery,
                     "dish_ratings": row.dish_ratings, "tags": row.tags, "review": row.review or "",
                     "created_at": row.created_at} for row, _ in rows[offset:offset + limit]],
    }
