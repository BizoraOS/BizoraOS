# AGENTS.md

The permanent briefing for any AI agent (or human) working on this repository.
Read this file fully before making changes. If something here conflicts with a
request, stop and ask.

---

## 1. Product

**StellarOS** is a production-grade, AI-native operating system for small
businesses. A business uses it to manage:

- **Customers**: contacts, history, notes
- **Invoices**: create, send, track and reconcile
- **Payments**: stablecoin (USDC) payments on the Stellar network
- **Inventory**: stock levels, movements, reorder points
- **Bookkeeping**: ledger entries and reports

AI agents do routine work such as drafting invoices, chasing overdue payments,
categorising transactions and flagging low stock. **Humans stay in control of
money.** Agents propose and humans approve.

The repository is `BizoraOS/StellarOS` (formerly `BizoraOS/Bizora`).

---

## 2. Tech stack

Versions are pinned to the latest stable releases as of 2026-12-06. Upgrade them
deliberately and in a dedicated commit. Shared versions live in the pnpm
`catalog:` in `pnpm-workspace.yaml`. Workspaces reference them with `"catalog:"`
and never hardcode a version.

| Area             | Technology                                                           | Version                   |
| ---------------- | -------------------------------------------------------------------- | ------------------------- |
| Runtime          | Node.js (Active LTS "Lithium")                                       | 26.14.0                   |
| Package manager  | pnpm (workspaces + catalog)                                          | 12.26.0                   |
| Monorepo         | Turborepo                                                            | 2.11.13                   |
| Language         | TypeScript (strict)                                                  | 6.0.3 (see note)          |
| Web app          | Next.js (App Router)                                                 | 16.5.x                    |
| UI runtime       | React                                                                | 19.3.x                    |
| Styling          | Tailwind CSS                                                         | 4.3.x                     |
| Components       | shadcn/ui (CLI `shadcn`)                                             | 4.24.x                    |
| API              | NestJS                                                               | 12.6.x                    |
| Validation       | zod                                                                  | 4.6.x                     |
| Auth             | Firebase Authentication (client `firebase`, server `firebase-admin`) | 13.4.x / 14.5.x           |
| Database         | Cloud Firestore (via `firebase-admin` on the server)                 | —                         |
| AI               | Vertex AI Gemini via `@google/genai`                                 | 3.7.x                     |
| Blockchain SDK   | `@stellar/stellar-sdk`                                               | 17.5.x                    |
| Smart contracts  | Soroban (Rust), `soroban-sdk`                                        | 30.0.x                    |
| Contract tooling | `stellar-cli`                                                        | 30.0.x                    |
| Testing (TS)     | Vitest (zero-config, `src/**/*.test.ts`)                             | 5.1.x                     |
| Library build    | tsdown (tsup's maintained successor; ESM + bundled `.d.ts`)          | 0.23.x                    |
| Lint / format    | ESLint (flat config) + typescript-eslint / Prettier                  | 10.16.x + 8.74.x / 3.10.x |
| Git hooks        | Husky + lint-staged + commitlint                                     | 9.1.x / 17.6.x / 21.3.x   |

**TypeScript note:** TypeScript 7 (the native Go compiler) has no JavaScript
API yet, and typescript-eslint (`<6.1.0`) and Next.js's build-time type check
both depend on that API. Stay on 6.0.x until both support 7. TypeScript 6.0
already rejects the options removed in 7, so the configs are 7-ready.

**Google Cloud:** Cloud Run (hosting for web and api), Vertex AI (Gemini),
Secret Manager (all secrets), Cloud KMS (key encryption, including Stellar
signing keys), Cloud Storage (files and receipts), and Cloud Logging
(structured logs).

---

## 3. Folder map

Each top-level folder has a README that says what belongs there. Keep to this
layout. Do not add new top-level folders without confirming first.

```
.
├── apps/
│   └── web/              Next.js App Router frontend (Tailwind + shadcn/ui)
│       └── src/          Imported via the @/ alias
│           ├── app/          Routes only: (marketing), (auth), (dashboard) groups
│           ├── components/   App-specific shared components
│           ├── features/     Feature modules (UI + logic per domain, e.g. invoices)
│           ├── lib/          App utilities and clients; env.ts = validated env vars
│           ├── hooks/        Shared React hooks
│           └── styles/       Global CSS (Tailwind entry)
├── services/
│   └── api/              NestJS backend, deployed to Cloud Run (Dockerfile here)
│       └── src/
│           ├── modules/      One folder per feature (e.g. health/, invoices/)
│           ├── common/       filters, pipes, middleware, guards, interceptors, decorators
│           ├── config/       env.ts (zod env schema), logger and app info
│           └── main.ts       Bootstrap: helmet, CORS, request id, Swagger (non-prod)
├── packages/
│   ├── ui/               Shared React components (shadcn-based)
│   ├── types/            Shared TypeScript types and zod schemas
│   ├── utils/            Framework-free helpers (money, dates, ids)
│   ├── config/           Shared tsconfig, eslint and prettier configs
│   └── stellar/          Shared Stellar SDK helpers, used by web and api
├── contracts/            Soroban smart contracts (Rust, Cargo workspace; not a pnpm package)
├── infra/                Firestore rules and indexes, Cloud Run and deployment config
├── docs/
│   ├── architecture/     System overview and data flow
│   ├── database/         Firestore collections, shapes, indexes, tenancy
│   ├── agents/           AI agent behaviour, tools, approval flow
│   ├── api/              API endpoints and contracts
│   ├── design/           UI/UX guidelines
│   ├── roadmap/          Milestones and planned work
│   └── decisions/        Architecture decision records (ADRs)
├── .github/
│   └── workflows/        CI pipelines
├── scripts/              One-off dev and ops scripts
├── AGENTS.md             This file
├── turbo.json            Turborepo task pipeline
├── pnpm-workspace.yaml   Workspace globs (apps/*, services/*, packages/*)
└── package.json          Root scripts; delegates to turbo
```

Dependency direction: `apps/` and `services/` may import `packages/`. Packages
never import from `apps/` or `services/`, and apps and services never import
from each other.

Internal packages are named `@stellaros/<name>`, for example `@stellaros/types`,
and depend on each other with `"workspace:*"`. Library packages are bundled to
`dist/index.js` + `dist/index.d.ts` by tsdown (`platform: "neutral"`, so the
same output runs in the browser, Next.js server and Node) and expose only that
through `exports`. That is why `lint`, `typecheck`, `test` and `dev` in
`turbo.json` depend on `^build`. Each library has a colocated
`src/*.test.ts` Vitest suite.

**Exception: `@stellaros/ui` is consumed as source**, following the shadcn
monorepo layout. It has no build step. `apps/web` compiles it via
`transpilePackages`, which keeps each component's `"use client"` boundary, and
the shadcn CLI edits the source in place. Import per component:
`@stellaros/ui/components/button`, plus `@stellaros/ui/globals.css`
(Tailwind and the theme).

### Shared configs (`packages/config`)

Every workspace extends these and never defines its own from scratch:

| Config   | Presets                                                                                                 | Used by                              |
| -------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| tsconfig | `tsconfig/base.json` (strict, `noUncheckedIndexedAccess`), `library.json`, `nextjs.json`, `nestjs.json` | `tsconfig.json` `extends`            |
| ESLint   | `eslint/base` (type-aware `strictTypeChecked`), `eslint/react`, `eslint/next`, `eslint/nest`            | each `eslint.config.js`              |
| Prettier | `prettier`                                                                                              | root `package.json` `"prettier"` key |
| tsdown   | `tsdown` (ESM, `.d.ts`, sourcemaps, neutral platform)                                                   | each library's `tsdown.config.ts`    |

A workspace config may add only what is local to it, such as `outDir`,
`rootDir`, `include` or `tsconfigRootDir`. A rule change belongs in
`packages/config`.

---

## 4. Coding rules (non-negotiable)

### TypeScript

- `strict: true` everywhere. Do not weaken any strict flag.
- **No `any`.** Use `unknown` and narrow it. No `as any`, no `@ts-ignore`. Use
  `@ts-expect-error` only with a comment that explains why.
- Prefer types inferred from zod schemas (`z.infer<typeof Schema>`) over
  types declared by hand that duplicate a schema.

### Validation

- **Every external input is validated with zod** at the boundary: HTTP bodies,
  query params, route params, env vars, Firestore reads, webhook payloads,
  AI/LLM outputs and Stellar/Horizon responses that drive business logic.
- Schemas live in `packages/types` when both web and api use them.
- Read env vars only through the app's validated config: `env` in
  `apps/web/src/lib/env.ts`, and the `APP_CONFIG` provider from
  `services/api/src/config/env.ts`. Never read `process.env` directly. A new
  variable goes in the schema and in `.env.example`, with a comment, in the
  same commit.
- API request DTOs are zod schemas wrapped with `zodDto()`
  (`services/api/src/common/pipes/zod-dto.ts`). Use `z.strictObject` for
  bodies so unknown keys are rejected. The global `ZodValidationPipe` runs
  them. Do not add class-validator.

### API errors

- Every API error has one shape:
  `{ error: { code, message, details?, requestId } }`. The global
  `AllExceptionsFilter` produces it.
- Throw Nest `HttpException`s. Pass `{ code, message, details }` for a
  domain-specific code (e.g. `INVOICE_ALREADY_PAID`). Otherwise the code is
  derived from the status (`NOT_FOUND`, `TOO_MANY_REQUESTS`).
- Unknown errors become `500 INTERNAL_ERROR` with a generic message. Internals
  are only logged, never returned.
- Every request has an id (`X-Request-Id` in and out) that appears on every log
  line and every error response.

### UI

- Components live in `packages/ui/src/components` (shadcn `radix-nova` style).
  Add one with `pnpm dlx shadcn@latest add <name> -c apps/web`. The CLI reads
  both `components.json` files and writes into `packages/ui`. Afterwards, move
  any dependency it added to `apps/web` into `packages/ui` and pin it in the
  catalog.
- Style: dense but readable, quiet colors, sharp typography (think Stripe
  Dashboard, Linear, Vercel). Neutral grays, one indigo accent (`primary`),
  status colors only for meaning (`success`, `warning`, `danger`, `info`),
  hairline borders instead of shadows. Use semantic tokens only
  (`bg-background`, `text-muted-foreground`, `border`, `bg-success-subtle`, …),
  never raw colors like `bg-gray-100` or hex values, so light and dark mode
  both work. Tokens and components are documented in
  [docs/design/design-system.md](docs/design/design-system.md).
- Build pages from the design-system components: `PageHeader`, `StatCard`,
  `DataTable`, `EmptyState`, skeletons, `StatusBadge`, `MoneyDisplay` (every
  amount), `AddressDisplay` (every wallet address), and the chart wrappers.
  Changing a color token means re-checking contrast (≥ 4.5:1 text, ≥ 3:1 field
  borders).
- Forms: `Field` components + react-hook-form `Controller` + `zodResolver`
  (see the gallery). The old shadcn `<Form>` wrapper is not used.
- Toasts: `import { toast } from "@stellaros/ui/components/sonner"`.
- `/dev/components` (dev only) shows every component in light and dark. A route
  file named `page.dev.tsx` exists only under `next dev` and is never built
  for production. Add new components to the gallery.

### Money

- **Never use floating point for money.** A `Money` (`@stellaros/types`) is
  `{ amount, currency }`, where `amount` is an integer string of minor units
  (`"1999"` USD = $19.99, `"10000000"` USDC = 1 USDC, since Stellar uses 7
  decimals). Store and transmit it in that shape.
- Do arithmetic and display only through `@stellaros/utils`
  (`addMoney`, `subtractMoney`, `multiplyMoney`, `compareMoney`, `formatMoney`).
  These use `BigInt` and refuse to mix currencies.
- Shared packages stay pure: `@stellaros/types` and `@stellaros/utils` must not
  import React, Node-only modules or Firebase.

### Multi-tenancy (Firestore)

- **Every Firestore document is scoped by `businessId`.** Store tenant data
  under `businesses/{businessId}/...` and give every document a `businessId`
  field.
- Take `businessId` from the authenticated session (verified Firebase ID token
  plus membership check), **never from client-supplied input alone**.
- Every query filters by `businessId`. Firestore security rules must enforce the
  same boundary. A query that can return another business's data is a
  critical bug.
- Roles are `owner`, `admin` and `member`, carried in Firebase custom claims
  (`biz: { [businessId]: "o" | "a" | "m" }`) with `members/{uid}` as the source
  of truth. Only owners withdraw funds.
- The web may **read** from Firestore directly under security rules. **All
  writes**, every Stellar action and every AI call go through the API. Clients
  never write tenant data. Every rules change needs an emulator test. See
  `docs/architecture/system-architecture.md` and ADR 0006.

### Secrets

- **Never log secrets and never commit them.** This covers API keys, service
  account JSON, Stellar secret keys (`S...`), Firebase admin credentials, tokens
  and `.env` files.
- Secrets come from Google Secret Manager at runtime. For local development use
  an untracked `.env.local`. Commit only `.env.example` with placeholder values.
- Stellar signing keys are encrypted with Cloud KMS and never leave the server.
- Logs are structured JSON for Cloud Logging. Redact tokens, keys and personal
  data before logging.

### AI agents and money

- **AI agents never sign or submit a Stellar transaction without explicit
  human approval.** An agent may _build_ an unsigned transaction and propose
  it. A human must approve it in the UI before the server signs it.
- Record every approval with who approved, when, the transaction hash and the
  businessId.
- Treat LLM output as untrusted input and validate it with zod before acting
  on it.

### General

- Keep changes small and focused, with one concern per commit.
- Do not add dependencies, linters or structural patterns without confirming
  first.
- Use Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`,
  `test:`. commitlint enforces this in the `commit-msg` hook.
- The `pre-commit` hook runs ESLint and Prettier on staged files. Never bypass
  hooks with `--no-verify`. Fix the problem instead.

---

## 5. Commands

Run these from the repo root. Use the Node version in `.nvmrc` (`nvm use`) and
pnpm 12 (`npm install -g pnpm@12.26.0`; Node 26 no longer ships Corepack).

| Task                      | Command                                                      |
| ------------------------- | ------------------------------------------------------------ |
| Install                   | `pnpm install`                                               |
| Dev (all apps)            | `pnpm dev`                                                   |
| Dev (one app)             | `pnpm --filter <name> dev`                                   |
| Lint                      | `pnpm lint`                                                  |
| Typecheck                 | `pnpm typecheck`                                             |
| Test                      | `pnpm test`                                                  |
| Test (Stellar testnet)    | `pnpm --filter @stellaros/stellar test:testnet` (not in CI)  |
| Build                     | `pnpm build`                                                 |
| Clean build output        | `pnpm clean`                                                 |
| Format / check formatting | `pnpm format` / `pnpm format:check`                          |
| API Docker image          | `docker build -f services/api/Dockerfile -t stellaros-api .` |
| Build contracts           | `stellar contract build` (in `contracts/`)                   |
| Test contracts            | `cargo test` (in `contracts/`)                               |

Every turbo-backed root script (`dev`, `build`, `lint`, `typecheck`, `test`,
`clean`) runs the same-named script in each workspace package. `format` runs
Prettier from the root. `pnpm install` also installs the Husky git hooks
through the `prepare` script.
