# heyttpdump

HTTP request capture and viewing tool built with Node.js, TypeScript, Hono, and TanStack Start React.

## Quick start

Install **Node.js 26** and **pnpm 12.11.2**:

```sh
npm install --global pnpm@12.11.2
pnpm install --frozen-lockfile
pnpm migrate
pnpm dev
```

Or use `make init` followed by `make dev`.

- Web UI: <http://localhost:3002>
- API: <http://localhost:3001> (`/rpc`, `/health`, `/ready`)
- Dump: <http://localhost:3000> — send any HTTP request here to capture it.

```sh
curl -X POST 'http://localhost:3000/example?hello=world' \
  -H 'Content-Type: application/json' -d '{"message":"hello"}'
```

### Commands

| Command                                         | Purpose                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `pnpm dev`                                      | Shared package watcher and all three services; Ctrl+C stops them together |
| `pnpm dev:api`, `pnpm dev:dump`, `pnpm dev:web` | Individual service plus shared package watcher                            |
| `pnpm migrate`                                  | Idempotently initialize the existing SQLite schema                        |
| `pnpm build`                                    | Compile shared RPC/backend TypeScript and build the Node frontend         |
| `pnpm start`                                    | Migrate and supervise all compiled services (build first)                 |
| `pnpm check`                                    | Strict TypeScript/TSX checks, including generated route types             |
| `pnpm lint`                                     | Oxlint                                                                    |
| `pnpm format`, `pnpm format:check`              | Oxfmt formatting / validation                                             |
| `pnpm test`                                     | Production build, React component tests, and isolated Node tests          |
| `pnpm --filter heyttpdump-web preview`          | Preview frontend on port 3002                                             |

Source `.ts` imports compile to `.js`; `@repo/orpc` resolves through workspace exports.
Shared code is built before consumers and watched during development. Production needs
only Node and production dependencies, not a TypeScript runner.

## Database and environment

Workspace migration/API commands and `pnpm start` default to **`apps/api/db.sqlite`**.
The underlying Node entry points default to `db.sqlite` relative to their working directory.
Existing databases are not moved or converted. Back up the database before upgrading.

| Variable    | Default / purpose                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| `API_PORT`  | `3001`                                                                                                   |
| `DUMP_PORT` | `3000`                                                                                                   |
| `API_URL`   | `http://localhost:3001/rpc` for standalone dump/frontend; supervisor derives the default from `API_PORT` |
| `DB_PATH`   | `db.sqlite` relative to the API working directory; parent directory must exist                           |
| `PORT`      | Frontend production port; supervisor defaults to `WEB_PORT` then `3002`                                  |
| `WEB_PORT`  | Supervisor fallback only; explicit `PORT` takes precedence                                               |
| `HOST`      | Frontend production host, default `0.0.0.0` under the supervisor                                         |

API and dump bind to `0.0.0.0`. Frontend `API_URL` is server-only and read at runtime,
so changing it does not require rebuilding. These services are unauthenticated; do not
expose captures to an untrusted network without an access-control layer.

### Cloudflare Workers (optional)

An additive deployment runs three Workers (private API, public capture, public UI)
and a separate D1 database. Node/Docker remain the default. The capture Worker enforces
a 256 KiB streamed body limit; Node capture remains uncapped. SQLite and D1 do not sync.

Run `pnpm cloudflare:dev` (or `make dev-cloudflare`) for local Workers/D1 and frontend
hot reload; the UI is at `http://localhost:8789` and capture at `http://localhost:8788`.
Use `pnpm cloudflare:preview` for a production-like local Worker preview.

To provision D1, migrate, and deploy all three Workers in one command:

```sh
CLOUDFLARE_ACCOUNT_ID=your-account-id pnpm cloudflare:deploy
```

The script asks for confirmation. Supply `CLOUDFLARE_API_TOKEN` to authenticate both
Wrangler and `cf` (see below for interactive login); add `--yes` for CI. The public UI
has no authentication.

See [Cloudflare deployment](docs/cloudflare.md) for local development, provisioning,
migrations, deployment, verification, and the unauthenticated-access warning.
The shared async repository boundary supports both adapters; Node SQLite operations
remain synchronous internally. No ORM is used.

## Docker

```sh
make docker-up
make docker-logs
make docker-down
```

The pinned Node 26 **Debian Trixie slim** image runs all three compiled services in
one container. Compose maps dump/API/UI to ports **8081 / 8082 / 8083** by default
(`HOST_DUMP_PORT`, `HOST_API_PORT`, `HOST_WEB_PORT` override these).
`./data` is mounted at `/app/data`; the database is `/app/data/db.sqlite`.

Startup migrates the database, waits for API readiness, then launches dump and UI.
Signals drain requests and stop children; an unexpected service exit stops the container.
Compose grants 20 seconds for graceful shutdown.

```sh
docker build -t heyttpdump:test .
sh scripts/test-container.sh heyttpdump:test
```

The smoke test uses a disposable Docker volume and verifies persistence across container
recreation. CI smoke-tests the image on native amd64 and arm64 runners and audits
dependencies before publishing.

GHCR publishes `ghcr.io/madflow/heyttpdump:main` and semver release tags for
`linux/amd64` and `linux/arm64`. Docker selects the native image automatically.
Raspberry Pi deployments require a 64-bit OS and Docker engine; 32-bit ARM is not
supported.

After the updated `main` image is published, remove any `platform: linux/amd64`
override from your existing Compose service (named `statsapi` in this example),
then pull and recreate it:

```sh
docker compose pull statsapi
docker compose up -d --force-recreate statsapi
```

Keep the existing `/app/data` mount. Do not remove the data volume. On the Pi,
`docker compose exec -T statsapi node -p process.arch` should report `arm64`, and
`docker compose ps statsapi` should show the service as healthy once startup completes.

## Architecture

- `apps/api`: Hono/oRPC API, injected request repository, Node SQLite adapter.
- `apps/dump`: Hono capture service forwarding requests through oRPC.
- `apps/web`: TanStack Start **1.169.1**, React, Vite 8, Tailwind 4; Node and Worker builds.
  The frontend workspace is `heyttpdump-web`; `dev:web` replaces `dev:kit`.
- `packages/orpc`: runtime-neutral contracts and type-safe client.
- `tests`: reusable repository contract tests, compatibility, injection, HTTP integration,
  and process lifecycle tests using temporary databases.

See [the dependency audit](docs/dependency-audit.md) for verified versions,
compatibility constraints, security results, and remaining verification limits.
