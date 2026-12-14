# Folder structure

A Turborepo monorepo with pnpm workspaces (`apps/*`, `services/*`,
`packages/*`). Every top-level folder has a README saying what belongs there.
Ask before adding a new top-level folder.

```
.
├── apps/
│   └── web/                     Next.js 16 App Router frontend
│       ├── src/
│       │   ├── app/             Routes only
│       │   │   ├── (marketing)/   public pages
│       │   │   ├── (auth)/        login, signup, forgot-password, verify-email
│       │   │   ├── (dashboard)/   the signed-in product
│       │   │   ├── dev/components/  component gallery (page.dev.tsx, dev only)
│       │   │   ├── layout.tsx     theme, tooltips, toasts, fonts
│       │   │   └── page.tsx       home
│       │   ├── components/      app-specific shared components
│       │   ├── features/        one folder per domain (invoices/, customers/…): UI + logic
│       │   ├── hooks/           shared React hooks
│       │   ├── lib/             app utilities and clients; env.ts = validated env vars
│       │   └── styles/          globals.css (imports @stellaros/ui/globals.css)
│       ├── components.json      shadcn CLI config (points into packages/ui)
│       ├── next.config.ts       standalone output, transpile @stellaros/ui, dev-only routes
│       └── .env.example
├── services/
│   └── api/                     NestJS 12 backend (ESM), deployed to Cloud Run
│       ├── src/
│       │   ├── modules/         one folder per feature (health/, invoices/…)
│       │   ├── common/          filters/, pipes/, middleware/, guards/, interceptors/, decorators/
│       │   ├── config/          env.ts (zod env schema), logger.config.ts, app-info.ts
│       │   ├── app.module.ts    global pipe, filter, guard, logger, throttler
│       │   └── main.ts          bootstrap: request id, helmet, CORS, Swagger (non-prod)
│       ├── Dockerfile           multi-stage Cloud Run image (build from repo root)
│       └── .env.example
├── packages/                    shared libraries, published to the workspace as @stellaros/*
│   ├── types/                   zod schemas + inferred types (Money, BusinessId, UserId, ApiError)
│   ├── utils/                   pure helpers: money math/formatting, dates, createId
│   ├── ui/                      shadcn/ui components + theme (consumed as source)
│   │   └── src/{components,hooks,lib,styles}
│   ├── stellar/                 Stellar SDK helpers for web and api (empty for now)
│   └── config/                  tsconfig presets, ESLint flat configs, Prettier, tsdown
├── contracts/                   Soroban smart contracts (Rust, Cargo workspace; not a pnpm package)
├── infra/                       Firestore rules + indexes, Cloud Run and deployment config
├── docs/
│   ├── architecture/            this file, overview.md
│   ├── decisions/               Architecture Decision Records (ADRs)
│   ├── database/  agents/  api/  design/  roadmap/
│   ├── coding-standards.md
│   └── development-guide.md
├── scripts/                     one-off dev and ops scripts
├── .github/workflows/           CI (ci.yml)
├── .husky/                      git hooks: pre-commit (lint-staged), commit-msg (commitlint)
├── AGENTS.md                    rules for AI agents and humans
├── turbo.json                   task pipeline: build, dev, lint, typecheck, test, clean
├── pnpm-workspace.yaml          workspaces, dependency catalog, build-script approvals
└── package.json                 root scripts (delegate to turbo), Prettier/commitlint/lint-staged config
```

## Dependency rules

```mermaid
flowchart TD
  web[apps/web] --> ui[packages/ui]
  web --> types[packages/types]
  web --> utils[packages/utils]
  web --> stellar[packages/stellar]
  api[services/api] --> types
  api --> utils
  api --> stellar
  utils --> types
  stellar --> types
  stellar --> utils
  config[packages/config] -.->|dev only, every workspace| web
```

- `apps/` and `services/` may import `packages/`. Never the reverse, and apps
  and services never import each other.
- `types` and `utils` stay pure: no React, no Node-only APIs, no Firebase.
- Versions live once, in the `catalog:` of `pnpm-workspace.yaml`.

## How packages are consumed

| Package                     | Consumed as                                               | Why                                                                                      |
| --------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `types`, `utils`, `stellar` | Built by tsdown to `dist/index.js` + `.d.ts`              | NestJS runs plain Node with no bundler, so it needs compiled ESM                         |
| `ui`                        | TypeScript source, compiled by Next (`transpilePackages`) | shadcn monorepo layout: the CLI edits source and `"use client"` boundaries stay per file |
| `config`                    | Raw JSON/JS config files                                  | Only used by tooling                                                                     |

Because libraries are built, `lint`, `typecheck`, `test` and `dev` in
`turbo.json` depend on `^build`.

## Where does new code go?

| You are adding…                             | Put it in                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| A page or route                             | `apps/web/src/app/(group)/…/page.tsx`                                     |
| UI and logic for one domain (e.g. invoices) | `apps/web/src/features/invoices/`                                         |
| A reusable, app-agnostic component          | `packages/ui` via the shadcn CLI, then the gallery                        |
| An API endpoint                             | `services/api/src/modules/<feature>/` (module, controller, service, DTOs) |
| A cross-cutting API concern                 | `services/api/src/common/<kind>/`                                         |
| A schema or type used by web **and** api    | `packages/types`                                                          |
| A pure helper used in several places        | `packages/utils` (with tests)                                             |
| Stellar SDK wrappers                        | `packages/stellar`                                                        |
| A Soroban contract                          | `contracts/<name>/` (new crate in the Cargo workspace)                    |
| Firestore rules, indexes, deploy config     | `infra/`                                                                  |
| Why we chose something                      | `docs/decisions/NNNN-title.md`                                            |
