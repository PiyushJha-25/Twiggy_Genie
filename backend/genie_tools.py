"""One authenticated SDK client per turn, including internal requests to the exact /mcp route."""
from contextlib import asynccontextmanager
import json
import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from database import settings
from mcp_api import TOOLS

# The only private commerce artifacts allowed into server-side pending state.
PRIVATE = {"confirmation_id", "challenge_id", "budget_approval", "cart_id", "latitude", "longitude", "idempotency_key"}


def mcp_url():
    """In-process ASGI URL using the first configured public MCP authority."""
    hosts = [host.strip() for host in settings.mcp_allowed_hosts.split(",") if host.strip() and "*" not in host]
    return "http://" + (hosts[0] if hosts else "127.0.0.1:8010") + "/mcp"


def public(value):
    if isinstance(value, list):
        return [public(v) for v in value]
    if isinstance(value, dict):
        return {k: public(v) for k, v in value.items() if k not in PRIVATE}
    return value


@asynccontextmanager
async def connect(app, token):
    # Fixed configured authority, no token forwarding to a request-controlled host or proxy.
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), trust_env=False,
                                 headers={"Authorization": "Bearer " + token}) as http:
        async with streamable_http_client(mcp_url(), http_client=http) as (rx, tx, _):
            async with ClientSession(rx, tx) as client:
                await client.initialize()
                if {tool.name for tool in (await client.list_tools()).tools} != set(TOOLS):
                    raise RuntimeError("Incompatible MCP catalogue")
                yield client


class Tools:
    def __init__(self, client, emit):
        self.client = client
        self.emit = emit
        self.count = 0

    async def call(self, name, **args):
        tool = TOOLS[name]
        args = tool.inputs.model_validate_json(json.dumps(args), strict=True).model_dump(mode="json", exclude_unset=True)
        self.count += 1
        if self.count > 8:
            raise ValueError("Tool limit")
        self.emit("tool_call", name=name, index=self.count)
        reply = await self.client.call_tool(name, args)
        data = reply.structuredContent
        if reply.isError:
            self.emit("tool_result", name=name, index=self.count, ok=False, code=data["code"])
            raise Refusal(data["code"], data.get("details", {}))
        view = tool.output.model_validate(data).model_dump(mode="json")
        self.emit("tool_result", name=name, index=self.count, ok=True,
                  summary={k: view[k] for k in ("total", "total_paise", "version", "status", "order_id") if k in view})
        return view


class Refusal(Exception):
    def __init__(self, code, details):
        self.code, self.details = code, details
        super().__init__(code)
