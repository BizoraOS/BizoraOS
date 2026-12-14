# Development guide

Day-to-day work on StellarOS: environment variables, emulators, common tasks
and fixes for problems we have already hit. For first-time setup, see the
[README](../README.md#quick-start).

## Running the stack

```sh
pnpm dev                          # everything: web :3000, api :3001, libraries in watch mode
pnpm --filter web dev             # just the web app
pnpm --filter api dev             # just the API (loads services/api/.env)
```

`pnpm --filter <name>` accepts the short name (`web`, `api`, `utils`) or the
full one (`@stellaros/web`).

## Environment variables

Each app validates its env with zod at startup and **refuses to start** if a
required variable is missing or invalid. The error lists each problem by name
without printing values. Copy the examples to get started:

```sh
cp apps/web/.env.example apps/web/.env.local
cp services/api/.env.example services/api/.env
```

Env files are gitignored. Never commit real values. In Cloud Run, variables
come from the service configuration and Secret Manager.

### apps/web (`src/lib/env.ts`)

All of these are `NEXT_PUBLIC_*`, so they are baked into the browser bundle at
build time. **Never put a secret here.**

| Variable                              | Required | Example                               | Purpose                                                    |
| ------------------------------------- | -------- | ------------------------------------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                 | yes      | `http://localhost:3000`               | Public base URL of the web app                             |
| `NEXT_PUBLIC_API_URL`                 | yes      | `http://localhost:3001`               | Base URL of the API                                        |
| `NEXT_PUBLIC_FIREBASE_API_KEY`        | yes      | `demo-api-key`                        | Firebase web config (identifies the project; not a secret) |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`    | yes      | `demo-stellaros.firebaseapp.com`      | Firebase web config                                        |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`     | yes      | `demo-stellaros`                      | Firebase web config                                        |
| `NEXT_PUBLIC_FIREBASE_APP_ID`         | yes      | `demo-app-id`                         | Firebase web config                                        |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | yes      | `demo-stellaros.appspot.com`          | Firebase web config                                        |
| `NEXT_PUBLIC_FIREBASE_EMULATORS`      | no       | `on`                                  | Under `next dev`, use the emulators unless `off`           |
| `NEXT_PUBLIC_FIREBASE_EMULATOR_HOST`  | no       | `127.0.0.1`                           | Where the emulators run                                    |
| `NEXT_PUBLIC_STELLAR_NETWORK`         | yes      | `testnet`                             | `testnet` or `mainnet`                                     |
| `NEXT_PUBLIC_STELLAR_HORIZON_URL`     | yes      | `https://horizon-testnet.stellar.org` | Horizon server for that network                            |

### services/api (`src/config/env.ts`)

| Variable                                                                                   | Required | Default       | Purpose                                                                                                                                |
| ------------------------------------------------------------------------------------------ | -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                                 | yes      |               | `development`, `test` or `production`. Swagger (`/docs`) is off in production                                                          |
| `PORT`                                                                                     | yes      |               | Listen port. Cloud Run injects it; use `3001` locally                                                                                  |
| `CORS_ORIGINS`                                                                             | yes      |               | Comma-separated allowed origins, e.g. `http://localhost:3000`                                                                          |
| `LOG_LEVEL`                                                                                | no       | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace`                                                                                     |
| `THROTTLE_TTL_MS`                                                                          | no       | `60000`       | Rate-limit window                                                                                                                      |
| `THROTTLE_LIMIT`                                                                           | no       | `100`         | Max requests per client IP per window                                                                                                  |
| `FIREBASE_PROJECT_ID`                                                                      | yes      |               | Firebase project (`demo-stellaros` locally)                                                                                            |
| `FIREBASE_STORAGE_BUCKET`                                                                  | yes      |               | Default Storage bucket                                                                                                                 |
| `FIREBASE_SERVICE_ACCOUNT_PATH`                                                            | no       |               | Local development only, rejected in production (Cloud Run uses its service account)                                                    |
| `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST` | no       |               | `host:port` of the emulators; rejected in production                                                                                   |
| `GCP_PROJECT_ID`                                                                           | yes      |               | Google Cloud project for Vertex AI, Secret Manager, KMS, signed URLs and trace links ([google-cloud.md](architecture/google-cloud.md)) |
| `VERTEX_AI_LOCATION`                                                                       | no       | `global`      | Vertex AI location for Gemini                                                                                                          |
| `KMS_LOCATION`                                                                             | no       | `us-central1` | Location of the KMS key ring                                                                                                           |
| `KMS_KEY_RING`                                                                             | no       | `stellaros`   | KMS key ring created by `scripts/gcp-setup.sh`                                                                                         |
| `STELLAR_NETWORK`                                                                          | no       | `testnet`     | `testnet` or `mainnet`: Horizon and RPC URLs, passphrase and USDC issuer (`@stellaros/stellar`)                                        |

**Adding a variable:** add it to the zod schema, to `.env.example` with a
comment, and to the table above, all in the same commit. Read it only
through `env` (web) or the injected `APP_CONFIG` (api), never `process.env`.

## Emulators

### Firestore security rules tests (available now)

The rules (`infra/firestore.rules`) are tested against the Firestore emulator,
which needs **Java 21+**:

```sh
pnpm --filter @stellaros/infra test        # starts the emulator, runs infra/tests, stops it
pnpm --filter @stellaros/infra emulators   # keep an emulator running on :8080
```

`pnpm test` includes these, so it fails on machines without Java 21. CI
installs Java automatically. The schema is documented in
[firestore-schema.md](database/firestore-schema.md).

### Full local stack

With **Java 21+** installed:

```sh
pnpm emulators   # Auth :9099, Firestore :8080, Storage :9199, Emulator UI http://127.0.0.1:4000
pnpm dev         # in another terminal: web and api connect to the emulators automatically
```

Both `.env.example` files use the local-only demo project `demo-stellaros`, so no
cloud credentials are needed and no real data can be touched. Details, credentials
for real projects and troubleshooting: [firebase.md](architecture/firebase.md).
A seed script that creates a demo business and user is planned (`scripts/`).

For Stellar, use **testnet** (`NEXT_PUBLIC_STELLAR_NETWORK=testnet`) and fund
test accounts with Friendbot. Mainnet is never used in development.

## Common tasks

### Add a dependency

Pin the version once in the `catalog:` of `pnpm-workspace.yaml`, then
reference it from the workspace that imports it:

```jsonc
// pnpm-workspace.yaml → catalog:
//   date-fns: 4.1.0
// packages/utils/package.json → "dependencies": { "date-fns": "catalog:" }
```

Then run `pnpm install`. Ask before adding a dependency (see AGENTS.md).

### Add a shadcn/ui component

```sh
pnpm dlx shadcn@latest add <component> -c apps/web
```

The CLI writes into `packages/ui/src/components/`. Then:

1. Move any dependency it added to `apps/web/package.json` into
   `packages/ui/package.json`, and pin it in the catalog.
2. Run `pnpm --filter @stellaros/ui lint` and fix what it reports. Generated
   code often trips the strict rules.
3. Add the component to the gallery
   (`apps/web/src/app/dev/components/component-gallery.tsx`) and check it at
   http://localhost:3000/dev/components in light and dark.

### Add an API endpoint

1. Create `services/api/src/modules/<feature>/` with `<feature>.module.ts`,
   `<feature>.controller.ts` and `<feature>.service.ts`.
2. Define request DTOs with `zodDto(z.strictObject({ … }))` from
   `common/pipes/zod-dto.ts`. Validation is automatic.
3. Import the module in `app.module.ts`.
4. Throw `HttpException`s with a `code` for domain errors (see the
   [coding standards](coding-standards.md#error-handling)).

### Add a shared schema or helper

Schemas go in `packages/types/src/` (export them from `index.ts`); pure helpers
go in `packages/utils/src/`. Add a test next to them. Library builds run
automatically before dependents in `pnpm build` and `pnpm dev`.

### Add an ADR

Copy the template in [`docs/decisions/README.md`](decisions/README.md) to the
next number, e.g. `docs/decisions/0006-<title>.md`.

### Build the API container

```sh
docker build -f services/api/Dockerfile -t stellaros-api .
docker run --rm -p 8080:8080 -e NODE_ENV=production -e PORT=8080 \
  -e CORS_ORIGINS=http://localhost:3000 \
  -e FIREBASE_PROJECT_ID=demo-stellaros \
  -e FIREBASE_STORAGE_BUCKET=demo-stellaros.appspot.com \
  stellaros-api
curl localhost:8080/health
```

### Run CI checks locally

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Troubleshooting

| Symptom                                                                           | Cause and fix                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid environment variables in apps/web` (or `services/api`) at startup        | A required variable is missing or invalid. The message names each one. Copy or update `.env.example` → `.env.local` / `.env`.                                                                         |
| `ERR_PNPM_…` about `packageManager`, or pnpm "not recognized" after installing    | Your global pnpm is not 12.x and could not switch itself. Run `npm install -g pnpm@12.26.0`. On Node 26 there is no Corepack.                                                                         |
| `Unsupported engine … wanted: {"node":">=26.14.0"}`                               | You are on an older Node. Run `nvm install` (reads `.nvmrc`). The repo mostly works on Node 24, but CI and production use 26.                                                                         |
| `pnpm install` fails with "Ignored build scripts"                                 | pnpm 12 blocks unapproved dependency install scripts. Decide per package: `pnpm approve-builds <pkg>` or `pnpm approve-builds '!<pkg>'`, and add a comment in `allowBuilds` in `pnpm-workspace.yaml`. |
| pnpm refuses a just-published version (minimum release age)                       | Pin the previous version in the catalog, or wait a day. Do not add `minimumReleaseAgeExclude` entries: that protection is deliberate.                                                                 |
| Commit rejected: `subject may not be empty` / `type may not be empty`             | The message is not a Conventional Commit. See [CONTRIBUTING](../CONTRIBUTING.md#commits).                                                                                                             |
| Commit rejected: `body's lines must not be longer than 100 characters`            | Wrap the commit body, or use several `-m` paragraphs.                                                                                                                                                 |
| Commit rejected by ESLint in pre-commit                                           | Fix the reported error. Do not use `--no-verify`.                                                                                                                                                     |
| Pre-commit fails on Windows with `Cannot find module …\prettier\bin\prettier.cjs` | A tinyexec 1.5.0 bug, already worked around by the `tinyexec: 1.4.0` override in `pnpm-workspace.yaml`. Run `pnpm install` again.                                                                     |
| `apps/web/AGENTS.md` reappears after `next dev`                                   | Next.js generates it. It is committed on purpose and excluded from Prettier.                                                                                                                          |
| `/dev/components` returns 404                                                     | It exists only under `next dev` (`page.dev.tsx`). It is intentionally absent from production builds.                                                                                                  |
| A component looks wrong in one theme                                              | Check that it uses theme tokens (`bg-background`, `text-muted-foreground`…) and not raw colors. Compare both panels in `/dev/components`.                                                             |
| `Port 3000/3001 already in use`                                                   | Another dev server is running. Stop it, or change `PORT` in `services/api/.env` and `NEXT_PUBLIC_API_URL` to match.                                                                                   |
| API logs show `"requestId":"unknown"`                                             | The request bypassed `requestIdMiddleware`. Check that it is still registered first in `main.ts`.                                                                                                     |
