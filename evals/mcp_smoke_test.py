"""Run the official client against a running backend with a fresh evaluation identity."""
import argparse
import asyncio
import logging
from urllib.parse import urlsplit

import httpx
from jsonschema import Draft202012Validator
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

NAMES = {"search_restaurants", "get_menu", "add_to_cart", "view_cart",
         "preview_order", "place_order", "track_order", "cancel_order"}


def check(condition, step):
    if not condition:
        print("Failed check: " + step)
        raise ValueError(step)


async def smoke(base, endpoint):
    for url in (base, endpoint):
        parts = urlsplit(url)
        check(parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in
              {"127.0.0.1", "localhost", "::1"}), "Use HTTPS or loopback HTTP")
        check(not (parts.username or parts.password or parts.query or parts.fragment), "Invalid URL")
    async with httpx.AsyncClient(timeout=30, trust_env=False) as rest:
        auth = await rest.post(base.rstrip("/") + "/api/eval/token", json={
            "city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "budget": 500})
        check(auth.status_code == 200, "Create evaluation identity")
        headers = {"Authorization": "Bearer " + auth.json()["token"]}
    async with httpx.AsyncClient(headers=headers, timeout=30, trust_env=False) as client:
        async with streamable_http_client(endpoint, http_client=client) as (reader, writer, _):
            async with ClientSession(reader, writer) as session:
                await session.initialize()
                tools = (await session.list_tools()).tools
                check({tool.name for tool in tools} == NAMES and len(tools) == 8, "Exact tool names")
                required = {"get_menu": {"restaurant_id"}, "add_to_cart": {"dish_id"},
                            "place_order": {"confirmation_id", "confirmed"},
                            "track_order": {"order_id"}, "cancel_order": {"order_id"}}
                for tool in tools:
                    Draft202012Validator.check_schema(tool.inputSchema)
                    Draft202012Validator.check_schema(tool.outputSchema)
                    check(tool.inputSchema.get("additionalProperties") is False, "Closed arguments")
                    check(set(tool.inputSchema.get("required", [])) == required.get(tool.name, set()),
                          tool.name + " required arguments")
                    check(tool.outputSchema.get("type") == "object", tool.name + " structured output")
                print("PASS: initialization and eight typed tools")

                async def call(name, args, error=None):
                    reply = await session.call_tool(name, args)
                    data = reply.structuredContent or {}
                    if error:
                        check(reply.isError and data.get("code") == error, name + " expected " + error)
                    else:
                        check(not reply.isError and data, name)
                    return data

                await call("view_cart", {"user_id": "invalid"}, "INVALID_INPUT")
                await call("preview_order", {}, "EMPTY_CART")
                found = await call("search_restaurants", {"limit": 1, "sort": "price", "max_price_paise": 50000})
                check(found["restaurants"], "Catalogue match")
                store = found["restaurants"][0]["id"]
                menu = await call("get_menu", {"restaurant_id": store, "sort": "price", "max_price_paise": 50000})
                item = next(d for d in menu["dishes"] if d["eligible"] and d["within_budget"])
                await call("add_to_cart", {"dish_id": item["dish_id"]})
                cart = await call("view_cart", {})
                check(cart["total_paise"] == item["price_paise"], "Cart price")
                preview = await call("preview_order", {})
                approval = {"confirmation_id": preview["confirmation_id"], "confirmed": True}
                order = await call("place_order", approval)
                await call("place_order", approval, "CONFIRMATION_USED")
                owned = {"order_id": order["order_id"]}
                tracked = await call("track_order", owned)
                check(tracked["history"] and tracked["total_paise"] == cart["total_paise"], "Order history")
                if tracked["can_cancel"]:
                    cancelled = await call("cancel_order", owned)
                    check(cancelled["status"] == "CANCELLED", "Cancellation")
                    print("PASS: cancellation")
                else:
                    print("Cancellation window elapsed before tracking")
                print("PASS: search, menu, cart, preview, explicitly authorized simulated checkout, tracking and negative cases")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", default="http://127.0.0.1:8010")
    parser.add_argument("--mcp-url", help="Trusted MCP endpoint, defaults to BACKEND/mcp")
    parser.add_argument("--approve-simulated-order", action="store_true", required=True,
                        help="Authorize one simulated order and eligible cancellation on a fresh test account")
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    try:
        asyncio.run(smoke(args.backend, args.mcp_url or args.backend.rstrip("/") + "/mcp"))
    except Exception as exc:
        # Nested SDK exceptions may contain raw requests or approval artifacts.
        print("FAIL: MCP smoke check (" + type(exc).__name__ + ")")
        raise SystemExit(1) from None
