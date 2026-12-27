"""REST bindings. Future MCP adapters call Commerce with the same principal and validated inputs."""
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query
from fastapi.responses import JSONResponse

from identity import DB, Principal
from .contracts import (
    Add, CartView, Change, Challenge, CommerceError, DishId, Edit, Event, ExploreResults, ExploreSearch,
    Menu, MenuView, OrderView, Place, Preview, ReorderPreview, Replace, RestaurantId, RestaurantInfo,
    Restrictions, Status,
)
from .orders import Commerce

router = APIRouter(prefix="/api", tags=["Commerce"])


def service(user: Principal, db: DB):
    return Commerce(db, user)


Service = Annotated[Commerce, Depends(service)]


async def handle_error(request, exc: CommerceError):
    return JSONResponse(status_code=exc.status, content={
        "code": exc.code, "message": str(exc), "details": exc.details,
    })


@router.get("/restaurants")
def search_restaurants(api: Service, filters: Annotated[ExploreSearch, Query()]) -> ExploreResults:
    return api.explore_restaurants(filters)


@router.get("/restaurants/{restaurant_id}")
def restaurant_details(api: Service, restaurant_id: RestaurantId) -> RestaurantInfo:
    return api.restaurant_details(restaurant_id)


@router.get("/restaurants/{restaurant_id}/menu")
def get_menu(api: Service, restaurant_id: RestaurantId, filters: Annotated[Menu, Query()]) -> MenuView:
    return api.get_menu(restaurant_id, filters)


@router.get("/cart")
def view_cart(api: Service) -> CartView:
    return api.view_cart()


@router.post("/cart/items")
def add_to_cart(api: Service, body: Add) -> CartView:
    return api.add_to_cart(body)


@router.patch("/cart/items/{dish_id}")
def update_cart_item(api: Service, dish_id: DishId, body: Change) -> CartView:
    return api.update_cart_item(dish_id, body)


@router.delete("/cart/items/{dish_id}")
def remove_from_cart(api: Service, dish_id: DishId) -> CartView:
    return api.remove_from_cart(dish_id)


@router.delete("/cart")
def clear_cart(api: Service) -> CartView:
    return api.clear_cart()


@router.post("/cart/replace")
def replace_dish(api: Service, body: Replace) -> CartView:
    return api.replace_dish(body)


@router.post("/orders/preview")
def preview_order(api: Service, body: Restrictions = Body(default_factory=Restrictions)) -> Preview:
    return api.preview_order(body)


@router.post("/orders/place")
def place_order(api: Service, body: Place = Body(default_factory=Place)) -> OrderView | Challenge:
    return api.place_order(body)


@router.get("/orders")
def orders(api: Service, scope: Literal["all", "current", "past"] = "all",
           status: Status | None = None,
           limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0)) -> list[OrderView]:
    return api.order_history(scope, limit, offset, status)


@router.get("/orders/{order_id}")
def track_order(api: Service, order_id: UUID) -> OrderView:
    return api.track_order(order_id)


@router.get("/orders/{order_id}/reorder-preview")
def reorder_preview(api: Service, order_id: UUID) -> ReorderPreview:
    return api.preview_reorder(order_id)


@router.get("/orders/{order_id}/history")
def history(api: Service, order_id: UUID) -> list[Event]:
    return api.track_order(order_id).history


@router.post("/orders/{order_id}/cancel")
def cancel_order(api: Service, order_id: UUID) -> OrderView:
    return api.cancel_order(order_id)


@router.post("/orders/{order_id}/reorder")
def reorder(api: Service, order_id: UUID, body: Edit = Body(default_factory=Edit)) -> CartView:
    return api.reorder(order_id, body)
