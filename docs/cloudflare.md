# Cloudflare Workers deployment

## Architecture and safety

The optional Cloudflare target consists of `heyttpdump-api`, `heyttpdump-dump`, and
`heyttpdump-web`. Only the latter two have public workers.dev URLs. The API disables
workers.dev, previews, and routes; callers use their `API` service binding and oRPC.
The API's `DB` binding points to a new D1 database. Existing local SQLite captures
are neither imported nor synchronized. Node development, production supervision,
and Docker continue to work unchanged.

**The frontend and capture endpoint are public and unauthenticated. Anyone with
frontend access can view and delete all captures. Use only non-sensitive data.**
A private backend is not frontend authorization. Authentication, tenant isolation,
retention, binary fidelity, R2, and historical-data migration are out of scope.
Public capture traffic consumes your Cloudflare quotas; monitor usage before exposing it.

Capture bodies are limited to **262,144 bytes** on Cloudflare. Declared oversized
lengths and oversized streamed bodies return 413 before RPC/storage. Accepted bodies
are decoded as UTF-8 text. D1 independently enforces the same UTF-8 body cap with an
oRPC `PAYLOAD_TOO_LARGE` error. D1 row/SQL/platform quotas still apply to headers,
URLs, and RPC requests. Node capture remains uncapped.

## Local development (no credentials)

Use the repository's pinned Node 26 and pnpm, then:

```sh
pnpm install --frozen-lockfile
pnpm cloudflare:types
pnpm cloudflare:dev
```

`pnpm cloudflare:dev` (or `make dev-cloudflare`) applies local migrations and starts:

- API Worker with Wrangler source reload: `http://localhost:8787`.
- Capture Worker with Wrangler source reload: `http://localhost:8788`.
- TanStack Start React/Vite frontend with hot module reload: `http://localhost:8789`.
- Shared oRPC package compiler in watch mode.

No frontend production build or credentials are needed. The Cloudflare Vite plugin
connects frontend oRPC calls to the API Worker via the same `API` binding used in
production. Remote bindings are disabled in the Vite plugin.
The scripts give Wrangler and Vite a shared local Worker registry at
`.cloudflare/registry` so they can resolve service bindings across processes. Allow
the API to start before making requests. Changes to migrations still require rerunning
`pnpm cloudflare:migrate:local` and restarting the dev stack.

For production-like local execution, use `pnpm cloudflare:preview` (or
`make preview-cloudflare`). It builds the frontend first and runs all three services
on local Workers using the same ports and data. It does not provide frontend HMR.
Do not run dev and preview simultaneously; they use the same ports.

D1 state is under `.cloudflare/state`, never `apps/api/db.sqlite`. Stop the local stack
before deleting that ignored directory to reset captures. Dump and web use separate
state directories to avoid concurrent access to local runtime files. Use the frontend and capture URLs, not
the API URL; local API access is available only for debugging. The API's public
Cloudflare endpoints remain disabled.

For explicit checks:

```sh
pnpm cloudflare:migrate:local
pnpm cloudflare:build
pnpm cloudflare:dry-run
pnpm cloudflare:test
pnpm check
```

Tests use temporary or in-memory D1 state, run the shared repository contract, and
exercise capture → D1 → frontend → deletion through real local service bindings.
Wrangler migration tracking and repeat application are also checked. Rerun
`cloudflare:types` after changing the API or dump Wrangler configs. Web binding types
are inferred directly from `apps/web/cloudflare.config.ts`.

The default `pnpm build` writes `apps/web/dist/node`; its Hono production entry is
`dist/node/main.js`. With `DEPLOY_TARGET=cloudflare`, the Vite plugin v2 reads
`apps/web/cloudflare.config.ts` and writes the frontend Worker and assets to
`apps/web/.cloudflare/output/v1/`. Vite preview and `cf deploy --prebuilt` consume
that build output. API and dump continue to use Wrangler. Outputs are separate
and neither build overwrites the other. Route generation is shared; avoid
simultaneous builds in a single working tree.

The Worker helper reads bindings via `cloudflare:workers`. Vite selects this
server-only helper for the Cloudflare target; Node reads `process.env.API_URL` at
runtime. Neither helper nor backend configuration is included in browser code. Missing Worker bindings never
fall back to localhost. `nodejs_compat` is enabled only for the frontend; it does not
provide persistent SQLite. All Workers use compatibility date `2026-04-01`.

The frontend Worker is now named **`heyttpdump-web`**, giving it a new workers.dev
URL. An existing `heyttpdump-kit` Worker is not renamed or removed automatically.
Retire it separately only with explicit authorization after switching clients.

## Provision and deploy (explicit authorization required)

### One-command deployment

After `pnpm install --frozen-lockfile`, select your account and run:

```sh
export CLOUDFLARE_ACCOUNT_ID=your-account-id
pnpm cloudflare:deploy
```

The script asks for confirmation, builds locally, checks D1 access (offering Wrangler
login if needed), creates or reuses the configured database by name, saves its ID in
`apps/api/wrangler.jsonc`, applies remote migrations, then deploys API → capture → web.
Reruns reuse the database; a configured name/ID mismatch aborts rather than replacing it.
Review the saved config before committing it. A failed step stops deployment; already
applied migrations or deployed Workers are not rolled back. Rerun after fixing the error.

Use a `CLOUDFLARE_API_TOKEN` with Workers and D1 permissions to authenticate both
Wrangler and `cf`. For interactive OAuth, authenticate the frontend CLI first with
`pnpm --filter heyttpdump-web exec cf auth login`; the deploy script offers Wrangler
login separately if needed.

For CI, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` via your secret manager,
then run `pnpm cloudflare:deploy --yes`. This explicitly authorizes remote changes,
including migrations. Never commit tokens. CI checks only run local dry runs.

### Manual provisioning

These commands affect your Cloudflare account. Run them only when authorized:

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create heyttpdump
```

Replace the all-zero `database_id` placeholder in `apps/api/wrangler.jsonc` with the
created database's ID. Configure the intended account via `CLOUDFLARE_ACCOUNT_ID`
(or Wrangler account configuration). For noninteractive deployment, supply
`CLOUDFLARE_API_TOKEN` with the necessary Workers and D1 permissions through your
secret manager; never commit tokens. Keep service names consistent across configs.

```sh
pnpm cloudflare:migrate:remote
pnpm cloudflare:deploy
```

The one-command deploy also applies migrations (the separate migration command is
optional when using it). It builds first, then deploys API first, capture second,
frontend last. Optional custom domains can be added to the
frontend/capture configurations; do not add public API routes or reenable previews.

## Verify the deployed target

1. POST a non-sensitive request to the capture Worker's printed public URL.
2. Open the frontend's printed URL, confirm method/URL/headers/body, then delete it.
3. Confirm a body larger than 256 KiB returns 413 and creates no record.
4. Confirm the API has no public workers.dev, preview, or route in the dashboard.
5. Probe `/ready` through the API binding if troubleshooting D1 access. Its uptime
   describes the current Worker isolate, not a persistent server process.

The existing frontend proxy error mapping remains unchanged (including mapping
backend NOT_FOUND errors to 500); public oRPC contract shapes are unchanged.
Deploying Workers does not invoke Node's supervisor, Docker, or Node migrations.
