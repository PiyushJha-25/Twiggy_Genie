"""REST bindings for persistent Genie Squad group ordering."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from identity import DB, Principal
from .contracts import Challenge, DishId
from .squad_contracts import (
    InvitationCreated, InvitationView, SquadAdd, SquadCancel, SquadCancelPreview, SquadChange,
    SquadCheckoutPreview, SquadCreate, SquadCreated, SquadJoin, SquadLeft, SquadMenuView,
    SquadOrderView, SquadPlace, SquadPreferenceEdit, SquadReady, SquadRecommendations,
    SquadRemove, SquadRestaurant, SquadSummary, SquadVersionBody, SquadView,
)
from .squads import SquadService

router = APIRouter(prefix="/api/squads", tags=["Squads"])


def service(user: Principal, db: DB):
    return SquadService(db, user)


Service = Annotated[SquadService, Depends(service)]


@router.get("")
def list_squads(api: Service) -> list[SquadSummary]:
    return api.list_squads()


@router.post("", status_code=201)
def create_squad(api: Service, body: SquadCreate) -> SquadCreated:
    return api.create_squad(body)


@router.post("/join")
def join_squad(api: Service, body: SquadJoin) -> SquadView:
    return api.join_squad(body)


@router.get("/{squad_id}")
def view_squad(api: Service, squad_id: UUID) -> SquadView:
    return api.squad_view(squad_id)


@router.patch("/{squad_id}/preferences")
def update_preferences(api: Service, squad_id: UUID, body: SquadPreferenceEdit) -> SquadView:
    return api.update_preferences(squad_id, body)


@router.post("/{squad_id}/ready")
def mark_ready(api: Service, squad_id: UUID, body: SquadReady) -> SquadView:
    return api.mark_ready(squad_id, body)


@router.post("/{squad_id}/leave")
def leave_squad(api: Service, squad_id: UUID, body: SquadVersionBody) -> SquadLeft:
    return api.leave_squad(squad_id, body)


@router.post("/{squad_id}/close")
def close_squad(api: Service, squad_id: UUID, body: SquadVersionBody) -> SquadView:
    return api.close_squad(squad_id, body)


@router.post("/{squad_id}/members/{member_id}/remove")
def remove_member(api: Service, squad_id: UUID, member_id: UUID, body: SquadVersionBody) -> SquadView:
    return api.remove_member(squad_id, member_id, body)


@router.get("/{squad_id}/invitations")
def list_invitations(api: Service, squad_id: UUID) -> list[InvitationView]:
    return api.list_invitations(squad_id)


@router.post("/{squad_id}/invitations", status_code=201)
def create_invitation(api: Service, squad_id: UUID) -> InvitationCreated:
    return api.create_invitation(squad_id)


@router.post("/{squad_id}/invitations/{invitation_id}/revoke")
def revoke_invitation(api: Service, squad_id: UUID, invitation_id: UUID) -> InvitationView:
    return api.revoke_invitation(squad_id, invitation_id)


@router.put("/{squad_id}/restaurant")
def set_restaurant(api: Service, squad_id: UUID, body: SquadRestaurant) -> SquadView:
    return api.set_restaurant(squad_id, body)


@router.get("/{squad_id}/recommendations")
def recommendations(api: Service, squad_id: UUID) -> SquadRecommendations:
    return api.recommendations(squad_id)


@router.get("/{squad_id}/menu")
def squad_menu(api: Service, squad_id: UUID) -> SquadMenuView:
    return api.squad_menu(squad_id)


@router.post("/{squad_id}/cart/items")
def add_item(api: Service, squad_id: UUID, body: SquadAdd) -> SquadView:
    return api.add_item(squad_id, body)


@router.patch("/{squad_id}/cart/items/{dish_id}")
def change_item(api: Service, squad_id: UUID, dish_id: DishId, body: SquadChange) -> SquadView:
    return api.change_item(squad_id, dish_id, body)


@router.delete("/{squad_id}/cart/items/{dish_id}")
def remove_item(api: Service, squad_id: UUID, dish_id: DishId, body: SquadRemove) -> SquadView:
    return api.remove_item(squad_id, dish_id, body)


@router.post("/{squad_id}/checkout/preview")
def preview_checkout(api: Service, squad_id: UUID) -> SquadCheckoutPreview:
    return api.preview_checkout(squad_id)


@router.post("/{squad_id}/checkout/place")
def place_checkout(api: Service, squad_id: UUID, body: SquadPlace) -> SquadOrderView | Challenge:
    return api.place_checkout(squad_id, body)


@router.get("/{squad_id}/order")
def squad_order(api: Service, squad_id: UUID) -> SquadOrderView:
    return api.squad_order(squad_id)


@router.post("/{squad_id}/order/cancel/preview")
def preview_cancel(api: Service, squad_id: UUID) -> SquadCancelPreview:
    return api.preview_cancel(squad_id)


@router.post("/{squad_id}/order/cancel")
def cancel_group_order(api: Service, squad_id: UUID, body: SquadCancel) -> SquadOrderView:
    return api.cancel_group_order(squad_id, body)
