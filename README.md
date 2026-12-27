# Twiggy Genie

<p align="center"><img src="docs/images/hero.svg" alt="Twiggy Genie — You crave it. Genie finds it." width="100%"></p>

<p align="center"><strong>You crave it. Genie finds it.</strong><br>Indian food ordering for people and external AI assistants, grounded in one catalogue and one guarded commerce backend.</p>

<p align="center">
  <a href="https://twiggy-genie-two-ebon.vercel.app/"><img alt="Live demo" src="https://img.shields.io/badge/Live-Demo-D7FF73?style=for-the-badge&amp;labelColor=21132E&amp;color=D7FF73"></a>
  <a href="https://twiggy-genie-ludo.onrender.com/mcp"><img alt="MCP Streamable HTTP" src="https://img.shields.io/badge/MCP-Streamable%20HTTP-B888E9?style=for-the-badge&amp;labelColor=21132E"></a>
  <a href="docs/MCP_GUIDE.md"><img alt="Documentation" src="https://img.shields.io/badge/Read-the%20docs-FFF8EA?style=for-the-badge&amp;labelColor=21132E"></a>
</p>

<p align="center">
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-21132E?style=flat-square">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-Python-009688?style=flat-square">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/Neon-PostgreSQL-5B3A8B?style=flat-square">
  <img alt="MCP tools" src="https://img.shields.io/badge/MCP%20tools-8%2F8-D7FF73?style=flat-square&amp;labelColor=21132E">
  <img alt="Official M6 success" src="https://img.shields.io/badge/Official%20M6-88%25-5B3A8B?style=flat-square">
</p>

<p align="center"><a href="https://twiggy-genie-two-ebon.vercel.app/"><strong>Open live demo</strong></a> · <a href="https://twiggy-genie-ludo.onrender.com/mcp"><strong>Connect an MCP client</strong></a> · <a href="docs/DEPLOYMENT.md"><strong>Deployment guide</strong></a> · <a href="https://github.com/PiyushJha-25/Twiggy_Genie"><strong>Source repository</strong></a></p>

## Why Twiggy Genie?

Food discovery gets difficult when a request combines taste, diet, allergens, delivery time and a spending limit. Twiggy Genie turns an English or Hinglish request into catalogue searches, shows the actual matching dishes and asks for review before any protected cart or order action. The same eight commerce tools are available to external MCP-compatible assistants. This is a **simulated** ordering and delivery experience; no payment or courier integration is claimed.

| Catalogue | Connectivity | Official M6 evaluation |
| :---: | :---: | :---: |
| **120** restaurants · **3,000** dishes · **6** cities | **8/8** mandatory MCP tools verified through an external production client, as reported by the owner | **25** official intents · **22 passed** · **3 failed** · **88%** task success |

The evaluation recorded **zero constraint violations**, **2.52** average MCP tool calls and **3.4 s** average latency. The supplemental catalogue-supported view is **22/22**, excluding three source-data limitations; it does **not** replace the official 88% result. Actual provider billing and token usage were unavailable. [See the full methodology, retries and failure reasons](#official-m6-evaluation-status).

## Product gallery

These are real captures from the isolated local application fixture with synthetic accounts and illustrative food artwork. They are not production screenshots. No token, password or real customer's data is shown.

| Landing and personalised home | Discovery and real catalogue cards |
| --- | --- |
| <img src="docs/images/landing.jpg" alt="Twiggy Genie public landing page" width="100%"> | <img src="docs/images/discovery.jpg" alt="Restaurant and dish discovery with filters" width="100%"> |
| **Genie recommendations** | **Cart and Budget Lock** |
| <img src="docs/images/genie-recommendations.jpg" alt="Genie recommendation cards and tool-driven conversation" width="100%"> | <img src="docs/images/cart.jpg" alt="Cart with authoritative pricing and Budget Lock" width="100%"> |
| **Responsive mobile home** | **Personalised desktop home** |
| <img src="docs/images/mobile-home.jpg" alt="Twiggy Genie home at a mobile viewport" width="55%"> | <img src="docs/images/home.jpg" alt="Twiggy Genie personalised desktop home" width="100%"> |

[Live simulated tracking](https://twiggy-genie-two-ebon.vercel.app/orders) and [Genie Squad](https://twiggy-genie-two-ebon.vercel.app/squad) are implemented. Safe screenshots of those authenticated states were not available for this gallery; the existing Squad test capture contains a private invitation link and is intentionally excluded.

## What works

| Area | Implemented capability |
| --- | --- |
| **Commerce** | Signup, login, profile, saved addresses, city-aware catalogue, compound filters, cart, checkout preview, order history, reorder, cancellation and restart-safe simulated tracking. |
| **Genie** | Persistent English/Hinglish conversations, NVIDIA structured planning, grounded recommendations, SSE text and tool traces, preference memory, budget-aware alternatives and explicit approval cards. |
| **MCP** | Authenticated Streamable HTTP at `/mcp`; all eight mandatory typed tools share the REST commerce service and per-user state. |
| **Safety** | Server-side diet and listed-allergen checks, authoritative DB prices, Budget Lock, single-use expiring confirmations, a separate approval above ₹2,000 and prompt-injection-resistant catalogue handling. |
| **Bonus** | Browser speech input/output with editable transcripts, time-of-day ranking, genuine post-order feedback, and Genie Squad group ordering with member-specific rules and simulated bill splits. |

## Stack and system design

| Layer | Technology |
| --- | --- |
| Web | Next.js 15 App Router, TypeScript, Tailwind CSS, Motion, Lucide |
| API and agent | FastAPI, SQLAlchemy, Alembic, NVIDIA OpenAI-compatible planning, SSE |
| External assistants | Official Python MCP SDK, authenticated Streamable HTTP |
| Identity and data | JWT, Argon2id, Neon PostgreSQL, official 120/3,000 catalogue |
| Free-tier hosting | Vercel frontend, Render backend, Neon database |

```mermaid
flowchart LR
  Person[Customer] --> Web[Next.js web app]
  Assistant[External AI assistant] --> MCP[MCP Streamable HTTP /mcp]
  Web -->|Same-origin REST and SSE proxy| API[FastAPI on Render]
  API --> Genie[Genie turn controller]
  Genie -->|Authenticated MCP client| MCP
  Genie -->|Structured plan| NVIDIA[NVIDIA model]
  MCP --> Commerce[Shared commerce service]
  API --> Commerce
  Commerce --> DB[(Neon PostgreSQL)]
```

```mermaid
sequenceDiagram
  actor Human as Customer
  participant Genie as Genie chat / MCP client
  participant Tools as Shared commerce tools
  Human->>Genie: Food request and constraints
  Genie->>Tools: Search real restaurants and menus
  Tools-->>Human: Grounded choices and listed restrictions
  Human->>Genie: Select dish / review cart edit
  Genie->>Tools: Approved cart mutation
  Genie->>Tools: Preview order
  Tools-->>Human: Total, ETA and expiring confirmation
  Human->>Genie: Explicit checkout approval
  opt Total above ₹2,000
    Tools-->>Human: Separate high-value challenge
    Human->>Genie: Second explicit approval
  end
  Genie->>Tools: Place order with valid confirmation
  Tools-->>Human: Simulated order ID and tracking
```

## The eight MCP tools

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search actual same-city restaurants and qualifying dishes under filters. |
| `get_menu` | Inspect a restaurant's actual menu and item compatibility. |
| `add_to_cart` | Propose a validated, versioned cart edit using database prices. |
| `view_cart` | Read the authenticated user's basket, total, ETA and budget state. |
| `preview_order` | Revalidate checkout and issue a five-minute confirmation. |
| `place_order` | Place only after explicit approval and a valid confirmation; challenge high-value orders. |
| `track_order` | Read the owner's simulated status and persisted milestones. |
| `cancel_order` | Cancel an owned order while its state permits cancellation. |

**External connection:** use `https://twiggy-genie-ludo.onrender.com/mcp` with Streamable HTTP and `Authorization: Bearer <access_token>`. A disposable evaluator identity comes from `POST https://twiggy-genie-ludo.onrender.com/api/eval/token` with JSON such as `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`; each valid call creates a fresh isolated user and returns `{"token":"..."}`. Keep the token private. [Complete client setup, schemas and error examples](docs/MCP_GUIDE.md) and [the reproducible local PowerShell contract](#evaluator-contract) are below.

> [!IMPORTANT]
> The AI proposes actions; backend policy decides eligibility. Saved diet, listed allergens, city, availability, budget and database prices remain authoritative. Absence of a listed allergen is **not** a guarantee against unlisted ingredients or cross-contact. Cart writes, checkout, cancellation and Squad actions require their documented review steps; an external bearer token alone cannot prove human consent.

## Documentation map

[Official brief](HACKATHON_BRIEF.md) · [PRD](docs/PRD.md) · [Architecture and data model](ARCHITECTURE.md) · [MCP guide](docs/MCP_GUIDE.md) · [Genie SSE contract](docs/GENIE_API.md) · [Dataset analysis](docs/DATASET_ANALYSIS.md) · [29-screen design map](docs/DESIGN_MAPPING.md) · [Evaluation guide](evals/README.md) · [Progress and verification](docs/PROGRESS.md)

## AI usage log

| Use | Recorded scope and limit |
| --- | --- |
| Product UI reference | Google Stitch supplied the 29-screen design export; screenshots in this README are captures of the implemented local application, not raw Stitch mockups. |
| Runtime food planning | The configured NVIDIA Nemotron model proposes typed plans; the official M6 connected and targeted runs recorded **30 hosted attempts and 28 responses** across all attempts. Tool use and commerce enforcement remain server-side. |
| Development assistance | Codex and OpenCode were used during implementation and refinement. No exact assisted-code percentage or provider token total was recorded, so none is claimed. |
| Cost | The reports contain only a conditional free-quota estimate. Actual provider token usage and billed cost are unavailable. |

## Credits and acknowledgements

Built for the India AI Open hackathon using its official Twiggy Genie catalogue and intent dataset. Visual direction comes from the supplied Google Stitch export; local dish and restaurant images are illustrative artwork. Thanks to the maintainers of Next.js, FastAPI, the official MCP Python SDK and the free-tier infrastructure used for the demo.

---

Indian food ordering for web and external assistants. FastAPI serves authenticated [commerce](#phase-3-commerce-api) and eight official [MCP tools](docs/MCP_GUIDE.md). The [web app](#phase-6-web-app) connects to the same accounts, menus, carts and orders. The detailed setup, API, security and evaluation instructions below remain the authoritative reproduction guide.

## Deployment readiness

The [Render, Vercel and Neon runbook](docs/DEPLOYMENT.md) covers environment variables, migration order, health checks, MCP security and rollback. The owner supplied the public deployment links above; this documentation edit did not deploy or change resources.

## Customer feedback

Delivered customers can rate overall experience, food, delivery and every ordered dish at `POST /api/orders/{order_id}/feedback`. The same resource supports `GET` and `PATCH` for the owner. `POST /api/orders/{order_id}/feedback/dismiss` hides that order's home reminder while preserving the ability to rate it later. `GET /api/feedback/reminder` returns one eligible delivered order. `GET /api/restaurants/{restaurant_id}/reviews?sort=recent|highest|lowest` returns anonymous genuine aggregates and reviews. Catalogue ratings remain separate from customer feedback.

The owner confirmed revision 0005_address_labels on Neon. Before using feedback on the connected database, inspect and apply the additive 0006_feedback revision from the repository root in PowerShell:

```powershell
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini current
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade 0005_address_labels:0006_feedback --sql
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade head
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini current
```

The migration creates one new table and index. It preserves existing orders and catalogue rows. The focused local check is `& .\.venv\Scripts\python.exe -m pytest -q backend/test_feedback.py --tb=short -p no:cacheprovider`.

## Saved delivery addresses

The location selector stores Home, Work and Other addresses in the existing delivery_addresses table. Before using it against a connected development database, inspect the additive revision and apply it from PowerShell:

```powershell
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade 0004_squad:0005_address_labels --sql
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade head
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini current
```

The migration adds only a label column to saved addresses. Existing addresses receive Home. City changes with cart items require explicit confirmation and leave cart contents intact. Geolocation provides no street lookup, so users select a city and enter an address. Browser verification uses the isolated fixture and `npm.cmd run test:location` in frontend.

## Phase 6 web app

Use the existing seeded backend at revision 0006_feedback or current Alembic head (see the migration notes below). Run from the project root in two PowerShell terminals. These commands use the existing environment.

```powershell
& .\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8010
```

```powershell
Set-Location .\frontend
$env:API_BASE_URL = "http://127.0.0.1:8010"
npm.cmd run dev
```

Open [Twiggy Genie](http://localhost:3000). For a fresh frontend checkout, run `npm.cmd ci` in frontend first. API_BASE_URL is the server origin without /api. Keep provider keys, signing keys and database credentials in the root backend environment. The Next.js handler uses the session cookie for REST and streaming. External assistants use the FastAPI /mcp URL directly. See the [29-screen map](docs/DESIGN_MAPPING.md) and [Genie stream guide](docs/GENIE_API.md). Payments and delivery are simulated. Food images are illustrative. Typed English and Hinglish plus browser-native speech input and spoken replies are available. Speech availability and Hinglish accuracy depend on the browser and device; no paid speech API is used.

## Phase 7A voice and time-aware recommendations

The chat composer microphone opens the voice panel at any time. Start speaking, review or edit the transcript, then press **Send transcript**; nothing is sent from recognition alone. English (`en-IN`) and Hindi/Hinglish (`hi-IN`) are selectable. Speech output has per-reply **Read aloud**, **Stop reading** and replay controls. Auto-read is off by default. Language, speaking voice, speed and auto-read are stored only in this browser and can be edited at `/profile#voice`. Pending cart, budget or checkout reviews disable voice start/send and are never approved by speech. Blocked microphones, no-speech/network failures and unsupported browsers keep the editable transcript and typing path available. The first speech attempt may prompt for microphone permission; browsers may use their own speech service.

Home and Genie suggestions use the current `Asia/Kolkata` meal period as a soft ranking signal. Saved diet, allergen, city, open-state, availability and budget filters are never relaxed. Pick reasons show catalogue facts and do not guarantee allergen safety. Run the deterministic helper checks without a server:

```powershell
Set-Location .\frontend
npm.cmd run test:recommend
```

The mocked voice browser checks use the same isolated fixture as the offline browser suite below. Start the fixture and dev server in separate terminals, then run in a third terminal:

```powershell
Set-Location .\frontend
npm.cmd run test:voice
```

The voice test mocks `SpeechRecognition` and `speechSynthesis`; it is not a physical microphone or speaker check. Real audio, permission prompts and installed voices must be checked manually in the target browser. See [progress](docs/PROGRESS.md#phase-7a-voice-and-time-aware-recommendations) for exact results.

### Offline browser checks

With Chrome installed, run each block in a separate terminal from the repository root. The fixture binds loopback, uses temporary SQLite with the official catalogue and substitutes only model planning. The test checks an isolation response header before creating an account. Keep this fixture local.

```powershell
& .\.venv\Scripts\python.exe frontend\tests\isolated.py
```

```powershell
Set-Location .\frontend
$env:API_BASE_URL = "http://127.0.0.1:18010"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3100
```

```powershell
Set-Location .\frontend
$env:VIEWPORTS = "1"
npm.cmd run test:search
npm.cmd run test:browser
npm.cmd run test:voice
npm.cmd run test:squad
```

Stop the fixture and dev server with Ctrl+C. Use a fresh terminal for normal development so the isolated API override expires. A fresh `npm.cmd ci` installs Playwright Core. If this workspace's existing `node_modules` lacks it, set `$env:NODE_PATH = "$PWD\test-results\node_modules"` before `test:search`, `test:browser`, `test:voice` or `test:squad`.

## Phase 7B Genie Squad

Genie Squad adds shared group ordering without changing personal carts, Genie chat or the eight MCP tools. Open `/squad` to create or join a squad; private invitation links open `/squad/join#token` and keep the token in the URL fragment. A host creates the squad, members join and save squad-specific rules, and the host picks one shared restaurant with compatible choices for everyone. Each member edits only their own dishes and sees the effective group rules; other members' saved defaults remain private. Server-side checks enforce diet, allergens, city, availability and DB prices, and never silently relax a member's saved profile.

The host previews the shared cart, per-member bill and exact shares, places the group order only after every member is ready, and can track or cancel it. Any member edit, restaurant switch, profile change or expiry invalidates the preview. Over-budget shares require an explicit approval bound to that exact selection; totals above ₹2,000 require a separate second approval. The bill split is simulated only: no payment gateway, wallet or UPI is used, and no real payment is collected. Allergen labels are shown with a cross-contact notice and never guarantee real-world safety.

Migration `0004_squad` is additive and forward-only. The owner reported it applied to the development Neon database after review; it was also verified against an isolated PostgreSQL schema, including upgrading from `0003_genie` with a pre-existing personal order. Existing catalogue rows and personal order data are preserved. Regenerate the offline SQL with:

```powershell
& .\.venv\Scripts\alembic.exe -c backend\alembic.ini upgrade 0003_genie:0004_squad --sql | Out-File -Encoding utf8 backend\migrations\0004_squad.sql
```

Run the local backend suite and the multi-context browser checks after the isolated fixture and dev server are running:

```powershell
& .\.venv\Scripts\python.exe -m pytest backend -q
Set-Location .\frontend
npm.cmd run test:squad
```

The browser suite uses separate authenticated host, member A and member B contexts and covers creation, invitations, joins, restaurant choice, section navigation, shared dishes, budget approval on readiness, bill review, simulated placement, member tracking, host cancellation and 1320/768/375 px overflow. See [progress](docs/PROGRESS.md#phase-7b-genie-squad) for exact results, limitations and owner verification.

## Phase 7C UI refinement and resilience

The landing hero now uses clean local Genie artwork (`/art/12.webp`) with separate floating Budget Lock and Genie-picks cards instead of the baked-in `hero.webp` overlays. The interface follows the Stitch Midnight Plum, Royal Plum, Electric Pistachio, Soft Lavender and Vanilla Cream palette with DM Sans fallback typography, restrained float/sparkle/wave/pulse motion and a global reduced-motion override. Dialog focus is restored on close, active tracking milestones use `aria-current="step"`, and dense phone layouts keep voice controls, long replies, chat memory and Squad actions contained.

Authentication redirects now use an internal-only `safePath` check. A 401 returns to `/login?next=...`; login and signup preserve safe destinations and food intent, and onboarding carries the return destination or browse-food filter through to its completion actions without allowing external or auth-page redirects. Chat shows running tool progress, reconciles aborted streams against server history, surfaces the latest delivered meal as meal memory and offers explicit cancellation for the current order. Order and Squad polling pause in hidden tabs, avoid overlapping requests, refresh on visibility return, and stop for terminal states. Squad adds section anchors, collapsed restaurant selection, own-item quantity editing in the shared bill, clearer readiness controls, a host approval callout and outside-sheet cancellation errors.

Run the deterministic and browser checks with the isolated fixture described above. Phase 7C verification passed `test:recommend` (including 11 IST boundary checks), `test:voice`, `test:squad`, `test:browser` and `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build`. The browser suite also checks the landing hero at 1320/768/375 px, onboarding food-intent return and login `next` redirect. See [progress](docs/PROGRESS.md#phase-7c-ui-refinement-and-resilience) for exact results; physical-device audio, screen-reader review and the 40-case hosted release evaluation remain manual/release checks.

## Official M6 evaluation status

The reproducible runner is [evals/official_m6.py](evals/official_m6.py). It selects official IDs **1–25**, covering all 13 distinct prompt patterns in the 40-case source, and uses fresh evaluation users, the real Genie SSE agent, configured NVIDIA planner, official MCP SDK and shared commerce backend. The database is a temporary SQLite instance seeded from the official catalogue; existing Neon data is untouched. See [selection and scoring method](evals/README.md).

**Official M6 result, combined baseline and targeted retests (27 December 2026):** the [consolidated report](evals/results/m6-final.json) uses the latest executed result for each of 25 official IDs. It preserves the original [20/25 baseline](evals/results/m6-baseline-merged.json), intent 17's failed first attempt and passing retry, the later NVIDIA timeout on intent 5, and all skipped retest slots. This is **not** a fresh full 25-intent regression. No AI response was mocked.

| Metric | Actual result |
| --- | --- |
| Official intents selected | 25 |
| Executed / passed / failed / skipped | 25 / 22 / 3 / 0 |
| Official task success | **88%** |
| Constraint violations | 0 recorded |
| Average MCP tool calls / end-to-end latency | 2.52 / 3.4 seconds per latest intent result |
| Hosted model attempts / responses | 23 / 23 in latest intent results; 30 / 28 across all executed attempts |
| NVIDIA tokens / actual billed cost | Not supplied by the streaming provider |
| Failed IDs | 5, 15, 20: no grounded options in the specified city |

Excluding only the three verified catalogue-limited cases gives **22/22 (100%)** as a supplemental adjusted view; the official result remains **22/25 (88%)**. The source catalogue has no paneer biryani in Pune (05), chicken biryani in Delhi (15), or dessert items across any Mumbai cuisine (20). Intent 13's earlier zero-option failure was superseded by a later passing run with 12 recommendation cards and no recorded constraint violations. The reports do not retain individual card metadata, so the merge cannot independently recheck each card's price, listed allergens or dessert identity; the evaluator assertions check price and tree nuts, not dessert relevance.

The source reports supply a **conditional ₹0 incremental estimate** only if all hosted usage stayed within NVIDIA's free quota without paid overage. Actual billed cost and provider token usage are **unknown**, not ₹0. The all-attempt count includes 32 executed attempts, including the timeout, and 11 skipped report slots.

To run a **new** official 25-intent end-to-end evaluation with the configured NVIDIA provider, from the repository root, use the command below. It creates isolated evaluation users, invokes the real Genie agent and MCP tools, and writes a separate report without overwriting the finalized result. It requires configured provider access and the `--approve-simulated-orders` flag for the documented disposable-user checkout cases. See [selection and scoring details](evals/README.md).

```powershell
Set-Location C:\Users\pragy\twiggy-genie
& .\.venv\Scripts\python.exe evals\official_m6.py --live --approve-simulated-orders --out evals\results\m6-new-run.json
```

To reproduce the read-only consolidation from the saved reports:

```powershell
Set-Location C:\Users\pragy\twiggy-genie
& .\.venv\Scripts\python.exe evals\merge_m6.py --retest evals\results\m6-retest.json --retest evals\results\m6-retest-13.json --retest evals\results\m6-retest-5.json --retest evals\results\m6-retest-15.json --retest evals\results\m6-retest-20.json --out evals\results\m6-final.json
```

Focused isolated contract verification **passed: 6 tests** across two runs. It checked fresh `/api/eval/token` identities and profile isolation, a real SDK client using that bearer token, the exact eight `/mcp` tools, and `place_order` rejection of missing, random-invalid, expired and another user's confirmation IDs. This is security verification, not a substitute for M6 inference results.

A separate genuine live failure was recorded during Phase 5: the connected Hinglish planner returned `INVALID_PLAN` and the multi-turn journey failed. The follow-up repair added bounded plan validation/replanning and a safe grounded read-only fallback; the owner later verified a complete eight-turn live journey. This history is documented in [progress](docs/PROGRESS.md#phase-5-connected-results-and-targeted-planner-repair) and is **not** counted as an official M6 case.

## Phase 5 Genie agent

Use the [agent integration guide](docs/GENIE_API.md) for NVIDIA free endpoint configuration, the additive 0003_genie migration, isolated tests and the two opt-in provider checks. Start with the owner-verified 0002_commerce development database. Preserve the existing catalogue.

- GET /api/genie/history returns the authenticated account's latest conversation revision, history, busy flag and active review.
- POST /api/genie/stream takes a message or a one-time review decision. Use authenticated fetch to consume tool traces, food cards, grounded English or Hinglish text, cart updates, approvals, simulated status and completion over SSE.
- Set NVIDIA_API_KEY only in the ignored environment. Choose NVIDIA_MODEL and NVIDIA_FALLBACK_MODEL using .env.example. The free endpoint can reject calls or rate limit them. Default Pytest uses offline planner fixtures.

## Repository

- frontend/ contains Next.js App Router, strict TypeScript and Tailwind.
- backend/ contains the FastAPI entrypoint, identity, migrations, seed loader, tests and Python requirements.
- data/ contains the official catalogue, CSV mirrors, data dictionary and intents. Preserve the archive and stable IDs for later seeding.
- design-reference/ contains the Stitch system and local-only HTML and PNG references. Restore the original Stitch ZIP locally and extract its original top folder here. Treat exported HTML as inert text.
- evals/ contains the official M6 runner, live smokes and honest attempt reports.
- docs/ contains the [PRD](docs/PRD.md), [catalogue analysis](docs/DATASET_ANALYSIS.md), [design map](docs/DESIGN_MAPPING.md) and [verification log](docs/PROGRESS.md).
- [Official requirements](HACKATHON_BRIEF.md), [engineering instructions](AGENTS.md) and [architecture](ARCHITECTURE.md) govern subsequent work. Keep the original Word document and ZIP archives intact.

## Windows setup

Use Python 3.13, Node 22 and npm 10 from the repository root. Keep the existing virtual environment if present. Use a clean one for dependency verification.

~~~powershell
if (!(Test-Path .venv\Scripts\python.exe)) { python -m venv .venv }
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -r backend/requirements.txt
& $py -m pip check
if (!(Test-Path .env)) { Copy-Item .env.example .env }
git check-ignore .env
~~~

Use the root .env for FastAPI. Process variables win. Paste the Neon development branch's pooled URI into DATABASE_URL in your editor. Keep TLS and channel binding parameters intact. Set DIRECT_DATABASE_URL to the same branch and database using the Neon connection dialog with pooling disabled if migrations require direct access. A blank direct setting falls back to DATABASE_URL. The app uses DATABASE_URL for all ordinary queries. The owner verified the direct and pooled connections in Phase 2.

Generate a local key once for a new blank JWT_SECRET using the command below. An existing signing key is already configured in this workspace. Keep JWT_ALGORITHM at HS256 and JWT_TTL_MINUTES at 60 by default. ALLOWED_ORIGINS accepts comma-separated exact origins including http://localhost:3000. Only public settings from frontend/.env.example belong in frontend/.env.local.

~~~powershell
& $py -c "from dotenv import dotenv_values,set_key; import secrets; p='.env'; v=dotenv_values(p).get('JWT_SECRET'); v or set_key(p,'JWT_SECRET',secrets.token_urlsafe(48)); print('Signing key configured')"
~~~

## Verify, migrate and seed

For Phase 3 use the [verification runbook](#phase-3-verification-on-windows) first. The owner previously verified `0002_commerce` and the seeded catalogue; later additive migrations through `0006_feedback` were also reported applied. The following initial provisioning instructions apply **only to an empty development branch**. Do not rerun seeding against an existing production database.

~~~powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m alembic -c backend/alembic.ini upgrade head
if ($LASTEXITCODE) { throw 'Migration failed' }
& $py backend/seed.py
if ($LASTEXITCODE) { throw 'First seed failed' }
& $py backend/seed.py
if ($LASTEXITCODE) { throw 'Repeat seed failed' }
& $py -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8010
~~~

The seed script verifies all official JSON rows and allergen associations, preserves catalogue IDs, rejects mismatches and checks the distribution on every import. Both runs should report 120 restaurants, 3,000 dishes and six cities with 20 restaurants each.

In another PowerShell terminal run the following.

~~~powershell
Invoke-RestMethod http://127.0.0.1:8010/health
Invoke-RestMethod http://127.0.0.1:8010/api/health
Invoke-RestMethod http://127.0.0.1:8010/api/health/db
cd frontend
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run dev
~~~

The first two routes check process liveness. The third executes SELECT 1 and returns HTTP 503 when unavailable. Successful health responses are `{"status":"ok"}`. Open [API docs](http://127.0.0.1:8010/docs) or [the local frontend](http://localhost:3000).

## Authentication and profiles

Use JSON and send Authorization with the Bearer scheme on authenticated requests. Normal users start with an incomplete profile. All changes derive the owner from the verified subject.

### Test login without shared credentials

Open the [live signup page](https://twiggy-genie-two-ebon.vercel.app/signup) (or `http://localhost:3000/signup` when running locally). Register a **disposable account you control** with a valid email, a name, and a password of 8–128 characters containing uppercase, lowercase, a number and a special character. Complete the location onboarding using one of the six supported cities. Sign out, then use the [live login page](https://twiggy-genie-two-ebon.vercel.app/login) (or `/login` locally) with the same email and password. Open Profile to confirm that the session and saved preferences loaded. No shared judge password or pre-existing test credentials are published; registration creates a fresh account. Existing registered accounts can continue signing in with their original passwords. The [evaluator endpoint](#evaluator-contract) creates separate disposable bearer identities for MCP tests.

| Method and path | Request | Successful result |
| --- | --- | --- |
| POST /api/auth/signup | email, optional full_name, and new password of 8–128 characters with uppercase, lowercase, number and special character | 201 with token |
| POST /api/auth/login | email and password | 200 with token |
| GET /api/auth/me | bearer | ID, email and evaluation flag |
| GET /api/profile | bearer | preferences, default destination and version |
| PATCH /api/profile | bearer and changed fields only | updated profile and advanced version |
| POST /api/eval/token | public evaluator profile below | 200 with token |

PATCH accepts paired latitude and longitude, full_name, city, address, diet, allergens, budget in rupees with at most two decimal places, spice_level from 0 to 5 and language such as hi-IN. Use an exact seeded city name. Set city before or with address. Changing city clears an old address. An empty allergen list clears exclusions. See the [catalogue](docs/DATASET_ANALYSIS.md) for supported labels. A duplicate signup returns 409. Bad credentials or bearer tokens return 401, malformed profiles return 422 and unavailable storage returns 503.

## Evaluator contract

POST /api/eval/token is public. Start the seeded API before submitting this example. Keep the token in memory.

~~~powershell
$body = @'
{
"diet": "veg",
"allergens": ["peanut"],
"city": "Bengaluru",
"budget": 500
}
'@
$account = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8010/api/eval/token -ContentType application/json -Body $body
~~~

Every valid call creates a new isolated user with the supplied profile and returns `{"token":"..."}`. Supported diet values are veg | jain | eggetarian | nonveg. Configure a real MCP client for Streamable HTTP at /mcp on the backend origin. Set Authorization to Bearer followed by a space and the returned token. Use typed inputs and outputs for all tools.

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

The preview issues an expiring confirmation ID. Placement requires fresh explicit approval and an additional approval above ₹2,000. The [brief](HACKATHON_BRIEF.md) takes precedence over alternate naming.

~~~powershell
$headers = @{ Authorization = "Bearer $($account.token)" }
Invoke-RestMethod -Uri http://127.0.0.1:8010/api/auth/me -Headers $headers
Invoke-RestMethod -Uri http://127.0.0.1:8010/api/profile -Headers $headers
~~~

Connect at `http://127.0.0.1:8010/mcp` using Streamable HTTP. The official SDK server and REST routes call the same commerce services. For client setup, input/output examples, error handling and connected PowerShell checks, see the [MCP integration guide](docs/MCP_GUIDE.md).

## Phase 3 commerce API

Run the backend on **127.0.0.1:8010**. See [interactive request and response schemas](http://127.0.0.1:8010/docs) or [OpenAPI JSON](http://127.0.0.1:8010/openapi.json). Use the same bearer header as the profile API. A request cannot select its own owner. Commerce amounts are integers in **paise** (₹400 = 40000). Evaluation/profile budget inputs retain their official rupee unit. Only catalogue price × quantity contributes to the total.

### REST endpoints

| Method | Path under /api | Request and result |
| --- | --- | --- |
| GET | /restaurants | Search query → total, reason, restaurants with matching_dishes |
| GET | /restaurants/{restaurant_id} | R001-style ID → official identity, city, cuisine, rating, hours and availability |
| GET | /restaurants/{restaurant_id}/menu | Menu query → restaurant, matching dishes, total and reason |
| GET / DELETE | /cart | Return the active cart or explicitly clear it |
| POST | /cart/items | Add quantity with dish_id such as D0001. Quantity defaults to one. |
| PATCH / DELETE | /cart/items/{dish_id} | Set absolute quantity or remove the owned line |
| POST | /cart/replace | old_dish_id, dish_id, quantity → atomic replacement |
| POST | /orders/preview | Optional tighter restrictions → itemised cart, confirmation_id, expires_at and requires_extra_approval |
| POST | /orders/place | confirmation_id, optional challenge_id and idempotency_key → order or additional approval challenge |
| GET | /orders | scope=all, current or past, limit 1–100 and offset → owned orders |
| GET | /orders/{order_id} | Price and delivery snapshots, items, total, status, can_cancel, ETA and history |
| GET | /orders/{order_id}/history | Ordered status and timestamp events |
| POST | /orders/{order_id}/cancel | Cancel while PLACED or ACCEPTED |
| POST | /orders/{order_id}/reorder | Rebuild the cart with current prices and constraints. Preview and approval are still required. |

### Discovery and delivery

Search defaults to the delivery city. Override city for browsing. Use restaurant_name, cuisine and dish_name for literal case-insensitive text search. REST discovery also accepts `q` for partial case-insensitive matching across restaurant name, cuisine and dish name, and returns `matched_restaurants` so a matching restaurant with no eligible dishes is distinct from no match. MCP search fields remain unchanged. All dish filters must match a **single dish**. A restaurant appears only if it has a matching dish. Search defaults to open restaurants. Use is_open=false to inspect closed restaurants. A specific menu shows the saved availability flag by default. The dataset's is_open snapshot is authoritative. Display open_hours as metadata, including overnight ranges. Descriptions can contain prompt injections and are excluded from responses and decisions.

Search and menu support diet, repeated allergens, min_price_paise, max_price_paise, min_rating, min_dish_rating, spice_level (0–5), jain_friendly, max_prep_minutes, max_eta_minutes, offset, limit (1–100) and sort (rating, price, eta or name). min_rating refers to the restaurant on discovery and dish on a menu. Incompatible items are hidden by default. Use include_incompatible=true for a labelled inspection view. Check compatible, available, eligible, conflicts and within_budget. The last flag compares a single portion to the cap. Checkout always checks the whole basket. Display names as untrusted text.

Saved diet and requested diet intersect. Jain requires veg and jain_friendly. Veg permits veg only. Eggetarian permits veg and egg. Nonveg permits all known categories. Listed labels combine with egg classification, even when the egg label is missing. Conflicting vegetarian/egg or Jain/nonvegetarian metadata blocks eligibility. Merge exclusions by union. Normalise case, whitespace, hyphenation and supported aliases, including peanuts, eggs and the plural tree nut label. Reject unsupported labels. An empty list means no listed allergens. Cross-contact and unlisted ingredients remain unknown.

PATCH /api/profile accepts latitude and longitude together for the delivery city. Replacing the address clears a stale pin unless coordinates accompany the edit. A regular customer needs a saved address, diet and cap for checkout. Evaluation identities can use city alone. ETA uses the longest prep time in the basket (parallel preparation) plus ceil(60 × Haversine distance in km / 20). The Earth radius is 6,371 km. The estimate identifies a saved pin or an approximate city centre. It has no live traffic or geocoding. Representative destinations used only when a same-city coordinate pair is unavailable follow.

- Bengaluru (12.9716, 77.5946)
- Delhi (28.6139, 77.209)
- Hyderabad (17.385, 78.4867)
- Mumbai (19.076, 72.8777)
- Chennai (13.0827, 80.2707)
- Pune (18.5204, 73.8567)

### Cart and Budget Lock

Each request uses server-side prices and returns cart_id, version, profile_version, items with quantity and subtotal_paise, total_paise, budget_paise, remaining_paise, usage_percent, restrictions, problems, destination and eta. Maximum 50 portions per cart, all from one restaurant. POST increments, PATCH sets a positive absolute quantity. Use DELETE for removal. Quantity must be a JSON integer.

Add, change, replacement and reorder accept diet, allergens and a lower budget_paise. Saved rules and active constraints can only tighten during edits. Clear to reset basket-specific preferences. Supply cart_version for optimistic concurrency. Changing restaurant or replacing an occupied cart by reorder requires approve_switch=true with the reviewed cart_version. Preview and placement revalidate every line, the delivery city, open flag, dietary flags, labels and prices.

On BUDGET_EXCEEDED the edit rolls back. Show details.proposed_total_paise, excess_paise, budget_paise and alternatives. The optional budget_approval is a signed five-minute proposal. Ask before returning it on the same edit. The server verifies the precise owner, cart version, proposed contents, amount, prices, saved profile and destination. A successful retry raises only that specific basket's active cap. A changed basket needs fresh review. The profile budget is unchanged. No extra order confirmation is granted by a budget edit.

### Checkout walkthrough in PowerShell

After obtaining the evaluator headers above, choose a real matching dish and show the full preview.

~~~powershell
$base = 'http://127.0.0.1:8010/api'
$choice = Invoke-RestMethod "$base/restaurants?max_price_paise=50000&sort=price&limit=1" -Headers $headers
if (!$choice.restaurants.Count) { throw 'No eligible match' }
$line = @{ dish_id = $choice.restaurants[0].matching_dishes[0].dish_id; quantity = 1 }
$basket = Invoke-RestMethod "$base/cart/items" -Method Post -Headers $headers -ContentType application/json -Body ($line | ConvertTo-Json)
$preview = Invoke-RestMethod "$base/orders/preview" -Method Post -Headers $headers -ContentType application/json -Body '{}'
$preview.cart | ConvertTo-Json -Depth 8
~~~

Only after explicit approval, submit the latest visible preview. It expires in five minutes. The owner, cart ID/version, profile version, restrictions, address, prices, quantities and amount are bound. Changed state requires a fresh preview. Reuse the same optional idempotency_key on a network retry of the same confirmation. A standalone replay fails.

~~~powershell
$approval = @{ confirmation_id = $preview.confirmation_id; idempotency_key = [guid]::NewGuid().ToString('N') }
$result = Invoke-RestMethod "$base/orders/place" -Method Post -Headers $headers -ContentType application/json -Body ($approval | ConvertTo-Json)
$result | Select-Object order_id, status, code, amount_paise
~~~

Up to and including ₹2,000 a valid placement returns an order. Above ₹2,000 the first approval returns EXTRA_APPROVAL_REQUIRED and a fresh challenge_id. Show its amount, obtain **separate approval**, then include that challenge_id with the original confirmation_id and retry key in a second POST to /orders/place before the original expiry. Only the digest is persisted. A lost challenge needs a new preview. External clients must present both prompts. A bearer authenticates a caller and the server can verify approval artifacts. Human consent depends on the client's interaction with the person.

### Lifecycle and errors

The simulator persists each transition and reconciles overdue changes on tracking, listing, history reads and cancellation. Set ORDER_STAGE_SECONDS=[30,60,180,120] in the root .env to configure four positive stage durations in seconds. Each order retains its schedule across restarts. PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancellation through ACCEPTED records terminal CANCELLED. With the defaults, preparation starts at 90 seconds. A repeated cancellation returns the cancelled order.

Domain failures use `{"code":"...","message":"...","details":{}}`. Inspect code and details before proposing a change. Invalid requests use 422 with field names. Authentication errors use 401. Foreign orders and confirmations appear missing (404). Expiry uses 410. Conflicts usually return 409, including DIET_CONFLICT, ALLERGEN_CONFLICT, RESTAURANT_CLOSED, STALE_CART, CART_REPLACEMENT_REQUIRED, BUDGET_EXCEEDED, STALE_CONFIRMATION, CONFIRMATION_USED, INVALID_CHALLENGE and TOO_LATE_TO_CANCEL. Database errors use the existing sanitised 503 response.

### Phase 3 verification on Windows

Run from the root. The PostgreSQL opt-in suite applies migrations and imports only into isolated test schemas. Most checks roll back their outer transaction. The real concurrency test must expose one disposable schema to two separate sessions. It creates a fresh random test_race_ schema, restricts search_path, checks current_schema, and removes only its own schema on cleanup. A direct development connection with schema privileges is required. Use the opt-in verification before applying the migration on your development branch.

~~~powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m pytest -q backend --tb=line
$env:TWIGGY_TEST_POSTGRES = '1'
try { & $py -m pytest -q backend --tb=line } finally { Remove-Item Env:TWIGGY_TEST_POSTGRES }
~~~

For the already seeded development database, review the additive migration offline. The Phase 3 commerce routes need 0002_commerce. Apply 0003_genie for chat. The seven columns are nullable. Keep revision 0001_foundation and the existing catalogue.

~~~powershell
& $py -m alembic -c backend/alembic.ini current
& $py -m alembic -c backend/alembic.ini upgrade 0001_foundation:0002_commerce --sql
# Apply only after review on the intended development database.
& $py -m alembic -c backend/alembic.ini upgrade 0002_commerce
if ($LASTEXITCODE) { throw 'Migration failed' }
& $py -m alembic -c backend/alembic.ini current
& $py -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8010
~~~
