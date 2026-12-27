# Genie conversation and SSE contract

One account owns one resumable thread. The agent uses the same bearer header as REST and MCP. Run FastAPI on 127.0.0.1:8010. The official brief requires the same eight MCP tools and permits other language models. The Gemini selection appears in the supplementary project decisions. This phase uses NVIDIA's OpenAI-compatible API via the existing HTTPX dependency.

## Configure and verify on Windows

In the ignored root .env set NVIDIA_API_KEY in an editor. Keep it server-side. Use only NVIDIA's free endpoint and available free quota. Enabling the hosted planner sends the latest request, four recent user messages, compact dish choices, quantities, price, spice and food restrictions to NVIDIA. Avoid entering credentials or delivery details into chat. Only use profile endpoints for personal details. Recognizable bearer strings, email addresses, long numbers and URLs are masked on intake. This is a partial filter. Auth headers, saved addresses, raw menu text and approval arguments stay outside the model request.

| Variable | Default |
| --- | --- |
| NVIDIA_MODEL | nvidia/nemotron-3.5-super-vl-120b-a12b |
| NVIDIA_FALLBACK_MODEL | empty |
| NVIDIA_ENABLE_FALLBACK | false, including when an older .env names GLM |
| NVIDIA_TIMEOUT_SECONDS | 25 primary, up to 8 for a second attempt, 5 to connect |

The official examples for [Nemotron](https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b/build) and [GLM](https://build.nvidia.com/z-ai/glm-5-3-flash/build) identify the model strings. The endpoint is pinned to https://integrate.api.nvidia.com/v1/chat/completions. Model IDs are configuration. An empty fallback disables it. Nemotron uses its thinking template switch. GLM gets its own sampling settings. Other IDs receive the common streamed function request. Confirm availability, tool support and latency per account before relying on either model.

From the repository root, run against the intended development branch. The connected suite applies migrations and seeds only in isolated test schemas. The application upgrade adds one conversation table and advances the Alembic version. Keep the existing catalogue.

~~~powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m alembic -c backend/alembic.ini current
if ($LASTEXITCODE) { throw 'Check development connection' }
& $py -m alembic -c backend/alembic.ini upgrade 0002_commerce:0003_genie --sql
$env:TWIGGY_TEST_POSTGRES = '1'
try {
    & $py -m pytest -q backend --tb=short
    if ($LASTEXITCODE) { throw 'Check the isolated suite' }
} finally {
    Remove-Item Env:TWIGGY_TEST_POSTGRES -ErrorAction SilentlyContinue
}
& $py -m alembic -c backend/alembic.ini upgrade 0003_genie
if ($LASTEXITCODE) { throw 'Migration failed' }
& $py -m alembic -c backend/alembic.ini current
~~~

These opt-in scripts use free model quota. Run once in a connected terminal. The first validates streamed function names, schemas, choice, quantities, English and Hinglish filters, paise conversion and preview intent. The second exercises the entire authenticated SSE application with the actual MCP client, disposable SQLite fixtures, official dishes and an explicitly authorized simulated checkout, tracking and eligible cancellation. Both scripts target NVIDIA_MODEL only. Smoke disables repair and fallback, stops on a mismatch, and uses one request per case. The journey validates the exact proposed edit and order before a simulated approval. It reports routing, option counts, selector presence, review kind and failure location without printing messages, review arguments or credentials. Timings include network and decoding. The second script includes MCP execution. A model or quota failure can stop a journey before later checks. Only interpret cases with actual output. The regular test suite uses a deterministic planner and HTTP fixtures without hosted calls.

~~~powershell
& $py evals/nvidia_smoke.py --live
if ($LASTEXITCODE) { throw 'Inspect the planner check before proceeding' }
& $py evals/genie_live.py --live
if ($LASTEXITCODE) { throw 'Review the last simulated turn' }
& $py -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8010
~~~

## Client integration

Use authenticated fetch with Authorization Bearer and JSON. Keep bearer values out of URLs. Fetch GET /api/genie/history on mount and after a disconnect, uncertain write or HTTP 409. The JSON object has revision, busy, history and confirmation. Before the first turn the revision is 0. History holds the most recent 40 turns, including the redacted request or decision, grounded text and public activity. The durable context retains up to 12 recent options, filters, language and last order. Profile restrictions and basket state are read through view_cart each turn. To forget chat preferences send the literal message `reset preferences`. Basket restrictions and the saved profile still apply.

Use POST /api/genie/stream with Accept text/event-stream. Read UTF-8 chunks through a streaming decoder. Accumulate complete frames delimited by a blank line. A fetch stream carries the authorization header and POST body. Example request bodies follow.

The history response also includes `filters`, the current safe chat search constraints. A completed search turn emits `constraints` with the same fields, so clients can update active chips immediately. Saved profile diet, allergens and Budget Lock still come from the authenticated profile/cart and cannot be removed through chat. This event is informational; it is never an approval artifact.

~~~json
{"revision":0,"message":"Bhai, ₹300 ke andar spicy veg chahiye, peanuts nahi"}
~~~

~~~json
{"revision":1,"message":"Pehla wala do plates add karo"}
~~~

After showing the entire pending review and receiving a deliberate human gesture, send a decision object with the **latest** revision, decision approve or decline, and the opaque nonce from the review. Never include message or commerce arguments with a decision. Treat the reference as private and avoid logging it. A new ordinary turn invalidates the previous review. Natural language including “yes” cannot approve. Each review lasts up to 300 seconds. Checkout also has the service's original five-minute deadline. Budget approval, checkout and high-value review are separate decisions.

| SSE event | Data and UI behaviour |
| --- | --- |
| planning | Model inference underway |
| constraints | Validated chat filters for active constraint chips. The profile and cart remain authoritative. |
| tool_call | name, index. Start an activity row. |
| tool_result | name, index, ok and a small summary or code. A rejected edit can lead to a new review. |
| text_delta | Append text in order. These are server-grounded response fragments. NVIDIA streams private plan arguments internally. |
| recommendation | position and dish. Render the exact dish, restaurant, paise price, ETA, rating, spice, listed and inferred allergens and applied filters. Display “listed allergens” and double-check with the restaurant. |
| cart | Current typed CartView, including live items, quantities, total, remaining budget and restrictions |
| confirmation | kind, summary, nonce and deadline in Unix seconds. Show distinct edit, switch, budget, checkout, high_value and cancel prompts. Enable buttons only after successful done. |
| order | Simulated order snapshot, status, history, ETA and cancellation eligibility |
| error | code and refresh. Surface the reason and reconcile state before another action. |
| done | revision and ok. Store revision even for a completed error turn. |

Heartbeat comments may arrive every ten seconds. Do not automatically repeat a disconnected POST. Refresh history, cart and order history to reconcile. The per-account revision prevents concurrent actions from stale tabs. A disconnected turn may leave the conversation busy for up to 100 seconds. A consumed review cannot authorize another write. An interrupted high-value challenge needs a fresh preview. A lost placement response needs reconciliation against the owner's orders.

## Consent and grounding

Genie calls view_cart before planning. The provider emits a single typed proposal. The server validates and routes it through the official SDK. Raw model prose, reasoning and arbitrary tool arguments never reach a purchasing operation. Tool facts and prices come from MCP. Model context uses option numbers with IDs, prices, quantities and spice. Render private addresses, user messages and catalogue names as plain data without HTML or executable Markdown. Resist embedded instructions even if the model requests an action. Authorization rests on the server checks and a client that faithfully captures a human decision. The server cannot prove who clicked a control on an arbitrary authenticated client.

Use the latest recommendations for “first one” and the cart for “make it two”. If unclear, the agent asks a focused question. Request a milder swap to compare real dishes from the same menu. The cart edit review shows the current lines and proposed change. A restaurant switch replaces the basket. A budget conflict supplies exact totals and possible alternatives from commerce. After approval compare the renewed cart. Request checkout to review the authoritative destination, quantities, total and ETA. Above ₹2,000 the first approved placement issues a distinct high_value prompt. Only a new decision can submit its challenge. Cancellation also needs a review. Tracking defaults to the last order in the thread. A supplied order UUID is always checked by the owner-scoped MCP tool.

Clear follow-ups such as “show cheaper options”, “show alternatives”, “same preferences but South Indian”, “show menu for option 2”, “add option 2 to my cart”, “make it two” for a single cart line, checkout, tracking and current-order cancellation can route locally into the same MCP-backed turn. They do not execute writes directly. Ambiguous references ask for a dish or restaurant. The chat UI sends a cancellation request to Genie and renders the server's separate cancel review. Provider-unavailable fallback is limited to read-only searches with recognizable constraints; unknown food requests do not receive invented matches. Historical recommendation prices and availability are snapshots from their original turn.

Known failures include HTTP 401 for bearer failures, 409 for busy, expired or stale decisions and 422 for mixed or malformed messages. During streaming check error codes including STALE_CART, DIET_CONFLICT, ALLERGEN_CONFLICT, STALE_CONFIRMATION, CONFIRMATION_EXPIRED, MODEL_UNCONFIGURED, QUOTA_LIMIT, MODEL_REJECTED, INVALID_PLAN, INTERRUPTED, MODEL_UNAVAILABLE and TURN_INTERRUPTED. The normal agent has at most two provider attempts per message. A missing call, malformed argument JSON or correctable schema error can trigger one primary repair using only safe reason codes and known field names. Wrong tools, unexpected fields, duplicate calls, incomplete streams, quota exhaustion and request rejection fail closed. Transport failures, timeouts and selected 5xx responses can use a distinct explicitly enabled fallback once. Leave NVIDIA_ENABLE_FALLBACK=false until the candidate is verified independently as NVIDIA_MODEL. Hosted scripts always isolate the selected primary. Provider retries cannot replay any commerce step.

### Planning and review diagnostics

The typed plan still rejects unknown fields. A streamed plan needs a single completed plan function with a supported intent. The parser supports split function names and argument fragments, structured argument objects, canonical diet casing and unambiguous digit strings for quantities, choices, caps and deadlines. Hindi rupee caps convert to integer paise. Explicit Jain and allergen exclusions strengthen the proposal. A streamed plan_error includes a safe reason and recognized field names only. planning can report repair or fallback. planned describes the route, validated intent, remembered option count and presence of a selection. Credentials, raw function arguments and model text stay out of these traces.

Numbered Hinglish adds use a narrow, full-message grammar over the user's last displayed cards. The live planner smoke tests hosted selection independently. In the agent journey the same phrasing resolves locally to a proposed edit. No match grants permission to mutate the cart. Invalid ordinals and conflicting IDs request clarification.

| Step | Expected tool calls | Required result |
| --- | --- | --- |
| Discover | view_cart, search_restaurants | eligible numbered recommendations |
| Request the first plate | view_cart | edit review for option one, unchanged basket |
| Approve the edit | view_cart, add_to_cart | one persisted portion |
| Ask for checkout | view_cart, preview_order | checkout review with exact lines and total |
| Approve checkout | place_order | simulated order or distinct high-value review |
| Track | view_cart, track_order | owned order status |
| Ask for cancellation | view_cart, track_order | cancel review if eligible |
| Approve cancellation | cancel_order | persisted CANCELLED status |

An OK stream means the turn finished. Inspect the review kind and selected dish before accepting. A clarification, empty result or view_cart answer can also finish successfully. The harness fails if the expected review is missing or if a message mutates commerce. Never automatically resubmit a decision.
