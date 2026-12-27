# Twiggy Genie architecture

## Implemented through Phase 7C

Next.js serves the [responsive web client](docs/DESIGN_MAPPING.md). Its same-origin route handler forwards allowlisted REST and Genie SSE calls to FastAPI. Login exchanges the bearer token for an HttpOnly SameSite cookie. Browser mutations require a custom request header and check the supplied Origin against the host. The server forwards credentials per request. The chat client reconciles interrupted streams against authenticated history without replaying approvals. Cart and checkout use REST, Genie uses authenticated MCP and both read the same database. The browser polls persisted order progress. Assistant credentials are reauthenticated, scoped to MCP and revocable through the profile version. New chat starts a fresh context after outstanding reviews are resolved. FastAPI exposes both liveness routes, a database probe and the [account API](README.md#authentication-and-profiles). PostgreSQL is the configured runtime. SQLite runs only in isolated tests. The owner verified both Neon connection modes in Phase 2, the seeded catalogue, and later additive migrations through 0006_feedback.

### Voice and time-aware recommendations

[Recommendation helpers](frontend/app/recommend.ts) run in the browser over existing authenticated REST search results. Meal periods use `Asia/Kolkata` exactly: breakfast 6–11, lunch 11–15, snacks 15–18, dinner 18–23 and late-night 23–6. Time is a soft ranking signal only; city, open state, eligibility, availability, compatibility and the saved budget cap remain hard filters. Ranking is deterministic and pick reasons use only catalogue and profile facts, without allergen-free claims. No extra model call or backend change is involved.

[Voice UI](frontend/app/voice.tsx) uses browser-native `SpeechRecognition`/`webkitSpeechRecognition` and `speechSynthesis`; no paid speech endpoint or server recording store is added. Language, rate, preferred voice and auto-read are local browser preferences editable at `/profile#voice`, defaulting auto-read to off. Recognized speech fills an editable transcript and is submitted only through the existing explicit Send transcript action, then the existing SSE controller. Pending reviews disable voice start/send and voice never approves cart, budget or checkout actions. Missing APIs and denied, network, no-speech or unsupported-language failures fall back to typing and text replies.

### Genie turn boundary

The [SSE controller](backend/genie.py) admits a single turn per principal under a short user lock and monotonic revision. Revision 0003_genie adds one owner-keyed row for bounded history, structured preferences, the current private review and a recoverable lease. The handler releases the auth connection before inference. The final write compares the lease revision. A fresh turn consumes the prior decision atomically before any commerce call.

[SDK bridge](backend/genie_tools.py) initializes the real Python client over Streamable HTTP through HTTPX ASGI transport on the application itself. The fixed internal authority is allowlisted at 127.0.0.1:8010. No request-supplied redirect, self-hosted gateway or direct Commerce call is needed. Authentication, typed inputs and outputs, database sessions and ownership checks are those of the existing /mcp endpoint.

[Planner](backend/nvidia.py) requests one structured plan and validates the fully streamed arguments. Only transient inference failures can move to a configured fallback. The [turn controller](backend/genie_flow.py) resolves option IDs, prefers saved constraints, produces factual cards and separates proposals from writes. No raw provider prose or catalogue instructions enter the output. Approval arguments are private server data. The action consumes a revision-bound review in a separate authenticated request. Budget exceptions and secondary challenges each require new decisions. The simulated basket remains authoritative after an uncertain network result. Review the [API contract](docs/GENIE_API.md) for recovery and consent.

## Storage and configuration

backend/database.py reads root .env with environment overrides. SecretStr contains credentials. Normalise PostgreSQL URI schemes to the psycopg 3 SQLAlchemy dialect, retaining TLS options. Disable prepared statement caching for transaction pooling. Use two pooled connections and one overflow per worker, pre-ping and bounded waits. Migrations use NullPool and prefer DIRECT_DATABASE_URL. Keep local CORS origins explicit. Each request owns one SQLAlchemy session. Write handlers commit once. Session close rolls back unfinished work.

Alembic revision 0001_foundation creates 13 application tables with timestamped rows, UUID identities, stable catalogue IDs and integer paise. The seed operation uses conflict-safe inserts and verifies complete row sets before commit. Treat restaurant descriptions as inert text. Keep the intents separate.

| Relations | Invariants |
| --- | --- |
| users → user_profiles → profile_allergens | One profile per principal, canonical unique login email and one row per excluded label. Evaluation users have no email or password. |
| users → delivery_addresses | A partial unique index permits one default per user. Every read and edit uses authenticated ownership. |
| restaurants → dishes → dish_allergens | Original restaurant and dish keys, integer paise and normalized listed labels. Cities come from seeded restaurants. |
| users → carts → cart_items | One versioned cart per user, one positive quantity per dish. |
| carts → order_confirmations | Composite owner and cart reference, cart and profile versions, snapshot digest, final paise, expiry, consumption and extra approval state. |
| order_confirmations → orders → order_items and order_status_events | Composite owner reference, unique placement key per user, immutable destination and unit-price snapshots captured at placement, constrained status history. |

Signup hashes credentials with Argon2id. Login and fresh evaluation issuance share JWT signing and validation. The subject is a UUID resolved against users. Signature, issuer, audience, issued-at time and expiry are checked with HS256. MCP transport authentication calls the same resolver. Client-supplied owner fields are rejected. Expiration ends token validity. Evaluation records remain until a future retention policy is implemented.

Profile PATCH takes a row lock, updates the owned address and exclusions, and increments the profile version in one transaction. Even a repeated PATCH advances the version. Placement locks and compares the current owner, profile and cart revisions against the confirmation and recompute the snapshot digest including address, restrictions, quantities, prices and total. Reject any mismatch before consumption. The approval flag is constrained to amounts strictly above 200,000 paise. Authenticated checkout is implemented in backend/commerce.

## Runtime and proposed adapters

### Engineering trade-offs

| Choice | Benefit | Limit |
| --- | --- | --- |
| One FastAPI service for REST, Genie and MCP | Shared commerce rules, database transactions and deployment on a free tier | A single backend is a capacity and availability boundary. |
| PostgreSQL snapshots and versioned confirmations | Authoritative prices, ownership checks and retry-safe simulated orders | More round trips and short-lived confirmation records; a changed cart requires a new preview. |
| Stateless MCP transport with request bearer authentication | External clients can connect without shared mutable server sessions | Clients must retain their bearer token securely and reinitialize as required. |
| Persisted order milestones reconciled on reads | Delivery simulation survives process restarts without a paid queue | Milestones are simulated, not real restaurant or courier events. |
| NVIDIA structured planner with deterministic commerce enforcement | Flexible English/Hinglish requests without granting the model purchase authority | Hosted inference can be unavailable; catalogue and backend constraints determine eligible results. |


```mermaid
flowchart LR
  Web[Next.js on Vercel] -->|HTTPS REST and SSE| API
  External[External assistant] -->|Bearer HTTP| MCP
  subgraph Render FastAPI process
    API[REST routes] --> Commerce
    API --> Genie
    Genie -->|user bearer| MCP[Python SDK /mcp]
    MCP --> Commerce[Shared commerce service]
    Commerce --> DB[(Neon PostgreSQL)]
  end
  Genie -->|filtered context| Model[NVIDIA hosted planner]
```

Use one Python deployable and a single service layer. The owner supplied deployed Vercel, Render and Neon endpoints on free tiers. Keep costs at ₹0. Configure TLS, exact allowed origins and server-only provider keys. Use pooled database access at runtime, SQLAlchemy transactions and versioned Alembic migrations. Preserve original IDs in repeatable imports from data. Users own profiles, carts, conversations, previews and orders. Persist order line prices and addresses as historical snapshots.

## Identity and adapters

Hash signup passwords with Argon2. Validate JWT signature, configured algorithm, expiry, issuer, audience and subject before resolving identity. Derive ownership from verified identity in every query. Keep evaluation accounts isolated and apply identical rules to their tokens. Limit token creation and redact credentials and address data from logs.

FastAPI exposes the [commerce contract](README.md#phase-3-commerce-api). The [MCP adapter](backend/mcp_api.py) handles authenticated Streamable HTTP at the exact /mcp path. FastAPI lifespan owns the stateless SDK session manager. A request authenticates before protocol handling and releases its auth connection. Each tool opens its own commerce session on that bind and resolves the verified principal. SQL runs in a worker thread. Discovery and initialization retain no per-client state. Keep credentials out of model context. Both identity types use the same resolver.

## Commerce implementation

[REST adapters](backend/commerce/routes.py) construct a per-request [Commerce service](backend/commerce/orders.py) with a verified principal and one SQLAlchemy session. The service inherits cart operations from [Basket](backend/commerce/basket.py) and restaurant queries from [Catalogue](backend/commerce/catalogue.py). The [Pydantic contracts](backend/commerce/contracts.py) define validated inputs and serialisable outputs. REST maps domain errors to status codes. MCP publishes Pydantic input and output schemas and translates domain failures into structured tool errors. See the [MCP guide](docs/MCP_GUIDE.md) for transport limits, allowed hosts and client consent. User IDs, cart totals and unit prices supplied by clients have no authority.

The public service methods for the eight required operations are search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Keep the HTTP-free service methods available for external assistants. Explicit edits include update_cart_item, remove_from_cart, replace_dish and clear_cart. Genie uses the same authenticated tools.

Revision 0002_commerce preserves the 13 existing business tables. It adds two optional delivery coordinates, basket restrictions, the digest of an approved basket, the latest preview UUID, a challenge digest, and an order simulation JSON snapshot. Existing users fall back to city estimates and existing carts default to empty additional rules. PostgreSQL indexing, stable catalogue keys, owner foreign keys, unique confirmation use and placement retry constraints come from revision 0001_foundation. Revision 0004_squad adds squad tables, order-to-squad links and check/unique constraints without altering existing personal order semantics. [Runbook](README.md#phase-3-verification-on-windows).

#### Read and mutation boundaries

Discovery projects only structured fields, applies SQL predicates to the same menu row and then applies compatibility and Haversine ETA before taking a page. Text is bound through SQLAlchemy. Catalogue prose supplies no authority. The same dish inspection runs during edits, reorders, checkout and placement. Replacements use the current saved profile and accumulating basket restrictions. The official open flag controls checkout regardless of the current hour.

Each write owns one transaction, including the authentication lookup. Lock the user's profile before the cart, which serialises concurrent first-cart creation and profile changes. Fetch and lock current dish and store state, price the entire proposed basket in paise and validate before writing lines. Hold locks until commit. Invalid changes roll back. After rejection of a first addition the logical basket ID is stable across retries, so the approval still binds to that exact proposal. Ownership always comes from the principal. The item limit is 50 portions per cart. The active cap starts at the lower of default and requested cap.

Three distinct decisions affect spending.

1. An over-cap edit returns a five-minute budget proposal, signed for a separate JWT audience and exact proposed basket digest. Successful approval saves the digest of the resulting version. An edit, price change or profile change ends that exception. It cannot change the saved default.
2. Preview generates a fresh random UUID, invalidates the previous preview and binds the active profile version, cart ID/version, quantities, menu and destination snapshots and total. The current owner and cart are part of every lookup. The confirmation expires five minutes after issue. The client presents the preview and explicitly requests placement.
3. When the validated total exceeds 200,000 paise, the first approval can only mint a separate high-value challenge. Only its digest is stored with the confirmation. It shares the preview's deadline. Ask the human a second time before sending both artifacts. A server can verify these decisions at the protocol boundary. Independent proof of human consent requires a trusted interaction channel.

```mermaid
sequenceDiagram
    participant Client
    participant Service as Commerce
    participant DB as PostgreSQL
    Client->>Service: Preview current basket
    Service->>DB: Lock owner and cart, check profile, prices and availability
    DB-->>Client: Summary and five-minute confirmation
    Client->>Service: First explicit approval
    opt Total above ₹2,000
        Service->>DB: Store challenge digest
        Service-->>Client: Challenge and amount
        Client->>Service: Second explicit approval with both IDs
    end
    Service->>DB: Lock, re-quote, compare and conditionally consume
    Service->>DB: Insert order, lines and first event, clear cart
    DB-->>Client: Committed order ID and status
```

Placement locks the confirmation and checks ownership, freshness, versions, price, restrictions and availability before the conditional consumption update. An exception rolls back consumption, creation, events and cart edits together. A retry key resolves to one order per user and must match the same confirmation. A replay without the retry key fails. The unique confirmation constraint is a second defence. Reordering checks current catalogue facts and writes only a new cart.

### Genie Squad

Phase 7B adds shared group ordering through additive revision `0004_squad` and [squad routes](backend/commerce/squad_routes.py) backed by [SquadService](backend/commerce/squads.py), which extends the same commerce layer. A squad stores a host, city, one restaurant choice, a monotonically increasing version, invitations and per-member rules and selections. Personal carts, reviews, orders and MCP tools remain separate. Invitation tokens are random, stored hashed, expiring, use-limited and revocable; joins and all squad reads derive ownership from the authenticated principal. Closed or placed squads invalidate unused invitations.

Each member's effective policy is the intersection/union of their saved profile and squad overrides: diet, allergens and city only tighten, budget uses the stricter cap, and saved defaults of other members are never exposed. Menu, cart, preview and placement checks use DB prices, availability and catalogue compatibility. Shared dish writes lock the squad and member before version-checked updates. Readiness is cleared by member edits, restaurant switches and relevant preference changes. Host checkout confirmation is single-use, expiring and bound to the squad version, member selections, restaurant, destination, prices and total; placement re-validates inside one transaction and writes order, allocations and items atomically with retry deduplication. Over-budget shares and totals above 200,000 paise need their own explicit approvals. Cancellation previews and applies only to an owned, unplaced simulation order. Billing is an integer-paise simulated split, not a payment integration.

Phase 7C keeps the same backend contracts and adds browser-side resilience: internal-only redirect sanitisation for login/onboarding, focus-restoring dialogs, visibility-aware non-overlapping order and Squad polling with terminal-state stop, running-tool and abort-reconciliation states in chat, explicit current-order cancellation, own-item-only quantity edits in the shared bill, accessible Squad section navigation and timeline steps, a clean local landing hero and reduced-motion-safe motion tokens. Browser polling remains authenticated REST; no new MCP tool or schema change was introduced.

#### Simulator

Placement persists a UTC start, destination, ETA, four positive transition intervals and the first event. A tracking read or cancellation locks only owned orders. History listing locks active orders in deterministic order before paginating. Calculate deadlines by summing stored intervals, write every missing status at its scheduled time, and never regress. A unique order/status constraint prevents duplicated events. The cancellation cutoff is the start of preparation, including an exact deadline. A late cancellation saves overdue progress before returning a conflict. Terminal orders never advance. Restart recovery needs no worker. ETA and simulated time are distinct: ETA estimates actual preparation and travel, while configurable intervals speed up a demo.

### Test isolation

The normal suite loads official catalogue records into SQLite and tests the authenticated HTTP surface with fresh evaluation users. A file-backed race uses two sessions and synchronises writes at confirmation consumption. The PostgreSQL suite uses a dedicated search path and an outer transaction with request savepoints. Its two-connection race needs committed setup, so it creates and later removes a separate randomly named test-only schema. Never use the application schema for test mutations. Test mode does not require a seed or migration against the application schema.

## Conversation and fulfilment

The following describes the implemented conversation and fulfilment flow.

NVIDIA supplies a streamed planning function over the OpenAI-compatible HTTP protocol. Keep multi-turn references scoped by user and conversation. Ask one question for an ambiguous edit. Render explanations, cheaper options and tool summaries from structured results. Descriptions are hostile data. Keep credentials, permission checks and approval decisions outside model context.

Stream text, sanitised tool summaries and order changes over SSE. Recheck ownership on reconnect and replay from persisted state. Derive simulated progress from timestamps through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancel eligible orders atomically through ACCEPTED. CANCELLED is terminal. Personalise from the user's completed orders and revalidate reorders. Browser-native speech input/output, English and Hinglish, and time-of-day ranking are implemented in Phase 7A. Shared ordering is implemented in Phase 7B; it is exposed only through authenticated web REST routes and is not added to the MCP tool set in this phase.

## Release verification

Use Pytest for service and HTTP contracts, two-user isolation, closed stores, injections, allergies, stale approvals, concurrent retries and ₹2,000/₹2,000.01 boundaries. Exercise all eight tools through MCP Inspector and another real client. Use Playwright for responsive keyboard navigation, streamed traces, Budget Lock and recovery. Run at least 25 official intents end to end, targeting 40. Score persisted state and traces including required refusals, clarifications and duplicate prompts. Report actual successes, violations, mean calls, latency, token usage and spend versus estimated cost in README. Preserve one failure and rerun for the demo.
