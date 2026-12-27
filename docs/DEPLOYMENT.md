# Deploy Twiggy Genie on free tiers

**Status: owner-reported deployment.** The supplied public URLs are [frontend](https://twiggy-genie-two-ebon.vercel.app/), [backend](https://twiggy-genie-ludo.onrender.com) and [MCP](https://twiggy-genie-ludo.onrender.com/mcp). This runbook uses free-tier placeholders and contains no live credentials. Its setup steps are for a new deployment and were not rerun for this documentation update.

## Topology

- **Neon PostgreSQL** stores accounts, profiles, addresses, catalogue, carts, orders, feedback and Squad data.
- **Render Web Service** runs FastAPI, REST, `/mcp` and Genie SSE from the repository root.
- **Vercel** runs the Next.js App Router frontend. Its `/api/*` route proxy forwards to Render and keeps the bearer token in the HTTP-only `twiggy_session` cookie.
- External MCP clients connect directly to `https://YOUR-BACKEND.onrender.com/mcp` with Streamable HTTP and `Authorization: Bearer <user token>`.

Use a dedicated production or staging Neon database. Do not point a public deployment at a local SQLite fixture or commit `.env` files.

## 1. Database: Neon

1. Create or select a Neon project on the free plan and copy its pooled and direct PostgreSQL connection strings. Keep TLS parameters such as `sslmode=require`.
2. Set the backend's `DATABASE_URL` to the pooled string and `DIRECT_DATABASE_URL` to the direct, non-pooled string. Runtime queries use `DATABASE_URL`; Alembic prefers `DIRECT_DATABASE_URL` when present.
3. Apply migrations from the repository root with the production values loaded into the process environment:

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m alembic -c backend/alembic.ini current
& $py -m alembic -c backend/alembic.ini upgrade head
& $py -m alembic -c backend/alembic.ini current
```

The expected head for this release is `0006_feedback`. Back up or branch before changing an existing database. The application does not run migrations or seed automatically on startup.

4. Seed only an empty database once:

```powershell
& $py backend/seed.py
```

Do not reseed a populated production database. The connected development database was already at `0006_feedback` when this runbook was written; applying migrations to any environment remains an owner action.

## 2. API and MCP: Render

Create a Render Web Service from the repository. Use the free instance type and these settings:

| Setting | Value |
| --- | --- |
| Repository root | Repository root (contains `backend/` and `frontend/`) |
| Runtime | Python 3.13.x (set `PYTHON_VERSION` if Render asks for an explicit release) |
| Build command | `pip install -r backend/requirements.txt` |
| Start command | `uvicorn main:app --app-dir backend --host 0.0.0.0 --port $PORT` |
| Health check path | `/api/health` |
| Instance count | 1 |

Set the following environment variables in Render. Values in angle brackets are placeholders.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `<Neon pooled PostgreSQL URL>` |
| `DIRECT_DATABASE_URL` | `<Neon direct PostgreSQL URL>` |
| `JWT_SECRET` | `<random secret, at least 32 bytes and at least 10 distinct characters>` |
| `JWT_ALGORITHM` | `HS256` |
| `JWT_TTL_MINUTES` | `60` |
| `ORDER_STAGE_SECONDS` | `[30,60,180,120]` |
| `ALLOWED_ORIGINS` | `https://YOUR-FRONTEND.vercel.app` |
| `MCP_ALLOWED_HOSTS` | `YOUR-BACKEND.onrender.com` |
| `NVIDIA_API_KEY` | `<optional free NVIDIA key, server-side only>` |
| `NVIDIA_MODEL` | `nvidia/nemotron-3.5-super-vl-120b-a12b` |
| `NVIDIA_FALLBACK_MODEL` | empty |
| `NVIDIA_ENABLE_FALLBACK` | `false` |
| `NVIDIA_TIMEOUT_SECONDS` | `25` |

Generate a secret locally without writing it to shell history or Git:

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 48
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
$rng.Dispose()
```

Important configuration rules:

- `JWT_SECRET`, database URLs and `NVIDIA_API_KEY` are server-only secrets. Never prefix them with `NEXT_PUBLIC_` or paste them into chat or issue trackers.
- `MCP_ALLOWED_HOSTS` contains exact authorities without `https://` or a path. The first non-wildcard entry is also used as the internal `Host` authority for the backend's in-process Genie MCP client. List the public Render host first; do not rely on wildcards or localhost.
- `ALLOWED_ORIGINS` contains exact comma-separated frontend origins without a trailing slash. Do not use `*`. Add only origins that genuinely call the backend from a browser.
- `ORDER_STAGE_SECONDS` controls the simulated order timeline. `[30,60,180,120]` keeps the demo short; it is not a real delivery promise.
- Leaving `NVIDIA_API_KEY` empty keeps the deterministic fallback path available, but unrecognized requests need configuration or clarification.
- Render starts one worker/instance here. Free instances can sleep and cold-start, interrupting open SSE streams. Do not promise always-on streaming or use multiple instances without verifying shared state and sticky routing.

After the service is live, run non-destructive checks from a trusted machine:

```powershell
$api = "https://YOUR-BACKEND.onrender.com"
Invoke-RestMethod "$api/api/health"
Invoke-RestMethod "$api/api/health/db"
```

`/api/health` should return `status: ok`; `/api/health/db` additionally verifies PostgreSQL. Use HTTPS and preserve `Host` and `Authorization` headers at any proxy.

## 3. Frontend: Vercel

Import the repository into Vercel. Use the free Hobby plan unless the owner approves otherwise.

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Framework Preset | Next.js |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Node.js Version | 20 LTS or newer (22 LTS recommended) |

Set frontend environment variables for Production and Preview as appropriate:

| Variable | Scope | Value |
| --- | --- | --- |
| `API_BASE_URL` | Server-only | `https://YOUR-BACKEND.onrender.com` |
| `NEXT_PUBLIC_MCP_URL` | Public (baked at build) | `https://YOUR-BACKEND.onrender.com/mcp` |
| `NEXT_PUBLIC_API_BASE_URL` | Public (optional fallback) | `https://YOUR-BACKEND.onrender.com` |

`API_BASE_URL` is the origin only, without `/api` or `/mcp`. It is the production target for the Next.js route proxy. `NEXT_PUBLIC_MCP_URL` is the URL shown on `/settings/assistants` for external clients. If `NEXT_PUBLIC_MCP_URL` is omitted, the page derives `<NEXT_PUBLIC_API_BASE_URL>/mcp`. Production builds without either public value show an explicit unconfigured warning instead of silently using localhost. In development only, the fallback is `http://127.0.0.1:8010/mcp`.

Public environment values are embedded at build time. Redeploy after changing any `NEXT_PUBLIC_*` variable. Never put secrets in public variables. The frontend proxy requires same-origin requests and the `x-twiggy: 1` header for mutations, and the session cookie is HTTP-only and marked `Secure` when the public request is HTTPS.

Vercel Hobby function limits can interrupt long-running Genie SSE requests. Confirm a normal chat turn and a long stream on the deployed stack; if it times out, keep the UI in chat fallback or use the backend directly for evaluation rather than upgrading to a paid plan without approval.

## 4. Security and integration checks after deploying

1. Open `https://YOUR-FRONTEND.vercel.app` over HTTPS and confirm `/api/health` reaches the Render service.
2. Check response headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` and no `X-Powered-By` header.
3. Sign up with a fresh isolated account, set diet, city, Budget Lock and an address, then verify recommendation, cart, preview, explicit order confirmation, history and tracking.
4. Confirm an expired or stale preview is rejected and a high-value order still requires a second explicit approval.
5. Open `/settings/assistants` as a signed-in user, generate a short-lived token, and connect an external MCP client to the public `/mcp` URL with Streamable HTTP and a Bearer header. Never reuse tokens across people or log them.
6. Verify unauthenticated REST and MCP calls return 401, wrong-origin browser calls do not receive CORS permission, and an unlisted Host receives the MCP transport rejection.
7. Test Genie with a hosted model if `NVIDIA_API_KEY` is configured, and separately verify the documented fallback. Review free-tier quota and data sent to the provider before sharing real personal details.
8. Check phone, tablet and desktop layouts in the deployed frontend. Payments and delivery are simulated; food images are illustrative.

## 5. Operations and rollback

- Keep secrets in Render/Vercel/Neon dashboards or a secret manager, never in Git or logs.
- Rotate `JWT_SECRET` to invalidate all signed-in sessions and assistant tokens; users must sign in again.
- Revoke external assistant credentials from `/settings/assistants` without redeploying.
- If a release fails, roll back the Vercel deployment and Render deploy to the previous known-good build. Database migrations are forward-only; restore from a Neon branch/backup or apply an owner-reviewed corrective migration rather than editing history.
- Monitor Render logs for startup/configuration errors and Neon usage. Free tiers can sleep, throttle or change quotas; this project must not be upgraded to a paid plan without explicit owner approval.

Deployment remains pending owner permission and real values for the placeholders above.
