# System architecture

- **Status:** Target design for the MVP ([PRD](../roadmap/prd.md)). Built so
  far: web shell, API foundation and shared packages. Everything else here is
  planned.
- **Date:** 2026-12-07
- **Related:** [overview](overview.md), [folder structure](folder-structure.md),
  ADRs [0003](../decisions/0003-firestore-multi-tenancy.md),
  [0004](../decisions/0004-stellar-usdc-payments.md),
  [0005](../decisions/0005-stellar-key-custody.md),
  [0006](../decisions/0006-web-reads-firestore-directly.md)

## 1. Components

```mermaid
flowchart LR
  owner([Owner / admin / member<br/>browser])
  payer([Payer abroad<br/>Stellar wallet])
  freighter[["Freighter<br/>(optional, post-MVP)"]]

  subgraph client["Browser"]
    web["apps/web<br/>Next.js on Cloud Run"]
  end

  subgraph firebase["Firebase"]
    auth["Firebase Auth<br/>ID tokens + custom claims"]
    fs[("Firestore<br/>businesses/{businessId}/…")]
  end

  subgraph gcp["Google Cloud (one project per environment)"]
    api["services/api<br/>NestJS on Cloud Run"]
    watcher["payments-watcher<br/>Cloud Run, always on"]
    jobs["Cloud Run jobs<br/>reconcile, overdue, reminders"]
    sched["Cloud Scheduler"]
    tasks["Cloud Tasks<br/>queues"]
    vertex["Vertex AI<br/>Gemini"]
    kms["Cloud KMS<br/>stellar-signing key"]
    sm["Secret Manager"]
    gcs[("Cloud Storage<br/>invoice PDFs, logos")]
  end

  subgraph stellar["Stellar network"]
    horizon["Horizon API"]
    rpc["Soroban RPC"]
  end

  owner --> web
  web -->|"sign in"| auth
  web -->|"read own business data<br/>(security rules)"| fs
  web -->|"all writes, Stellar, AI<br/>Bearer ID token"| api
  web -.->|"sign (post-MVP)"| freighter

  api -->|"verify token, set claims"| auth
  api -->|"Admin SDK: writes,<br/>transactions"| fs
  api --> vertex
  api -->|"decrypt signing key"| kms
  api --> sm
  api --> gcs
  api -->|"build, submit tx"| horizon
  api --> rpc
  api -->|"enqueue"| tasks
  tasks -->|"HTTP + OIDC"| api

  sched -->|"cron"| jobs
  jobs --> fs
  jobs --> horizon
  watcher -->|"SSE stream payments"| horizon
  watcher -->|"apply payment"| fs

  payer -->|"opens /pay link"| web
  payer -->|"USDC payment + memo"| horizon
```

| Component             | Runs on                                            | Responsibility                                                                             |
| --------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `apps/web`            | Cloud Run (Next.js standalone)                     | UI, sign-in, real-time reads from Firestore, public payment page                           |
| `services/api`        | Cloud Run                                          | Every write, business rule, Stellar action and AI call. Sets custom claims. Signs with KMS |
| `payments-watcher`    | Cloud Run, `min-instances=1`, CPU always allocated | Streams Horizon payments for accounts with open invoices and applies them                  |
| Cloud Run jobs        | Triggered by Cloud Scheduler                       | Batch work: reconciliation, overdue marking, reminder drafting                             |
| Cloud Tasks           | Managed queues                                     | Per-item async work with retries: emails, PDFs, agent runs                                 |
| Firestore             | Firebase                                           | System of record, tenant-scoped                                                            |
| Firebase Auth         | Firebase                                           | Identity: email, Google; custom claims carry roles                                         |
| Vertex AI (Gemini)    | GCP                                                | Invoice Agent. Called only by the API                                                      |
| Cloud KMS             | GCP                                                | Wraps per-business Stellar keys. Decrypt is allowed only for the API service account       |
| Secret Manager        | GCP                                                | API keys (email provider, Horizon provider), sponsor-account key reference                 |
| Cloud Storage         | GCP                                                | Invoice PDFs and logos. Clients get short-lived signed URLs from the API                   |
| Horizon / Soroban RPC | Paid provider or self-hosted in production         | Read chain state, submit transactions, stream payments                                     |

`payments-watcher` and the jobs live in `services/` (e.g.
`services/payments-watcher`) and reuse `@stellaros/stellar` and
`@stellaros/types`.

## 2. Where each responsibility lives

**Default ([ADR 0006](../decisions/0006-web-reads-firestore-directly.md)):**
the web reads data the user is allowed to see **directly from Firestore**,
under security rules, and gets real-time updates for free. Everything that
changes state goes through the API.

| Concern                                                                                       | Web → direct                                      | Web → API only                    |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------- |
| Sign-in, sign-out, token refresh                                                              | Firebase Auth                                     |                                   |
| Read business profile, customers, invoices, agent runs                                        | Firestore (rules)                                 |                                   |
| Read payments, balance, wallet info                                                           | Firestore (rules: owner/admin only)               |                                   |
| Create, update or delete anything with business rules (customers, invoices, sending, voiding) |                                                   | ✓                                 |
| Team invites, role changes (updates custom claims)                                            |                                                   | ✓                                 |
| Anything on Stellar: account setup, balances refresh, withdrawals, submit                     |                                                   | ✓                                 |
| AI agent runs                                                                                 |                                                   | ✓                                 |
| Upload logo, download PDF                                                                     |                                                   | ✓ (signed URLs)                   |
| Public payment page (unauthenticated payer)                                                   |                                                   | ✓ (public, rate-limited endpoint) |
| Signing with a user-connected Freighter wallet (post-MVP)                                     | Freighter extension signs XDR prepared by the API | API builds and submits            |

Firestore security rules **deny all client writes** in the MVP. The only
exception planned is `users/{uid}` preferences (theme, last business).

## 3. Multi-tenancy model

### Data layout

The full schema (every collection, its fields, examples, access and indexes) is
in [firestore-schema.md](../database/firestore-schema.md). In outline:

```
users/{uid}                                  profile, preferences, memberships index
  notifications/{id}                         per-user, carries businessId
businesses/{businessId}                      name, country, currency, branding, KYC status
  members/{uid}                              role ← source of truth for roles
  invitations/{id}  customers/{id}  invoices/{id}  products/{id}  inventory_movements/{id}
  payments/{operationId}  wallets/{id}  transactions/{id}  ledger_entries/{id}
  agent_runs/{id}/agent_messages/{id}  audit_logs/{id}  counters/{name}
wallet_secrets/{walletId}                    encrypted signing key: API only
payment_refs/{reference}                     memo → invoice lookup: API only
```

### Roles

| Capability                                        | owner |      admin       | member |
| ------------------------------------------------- | :---: | :--------------: | :----: |
| Customers, invoices: create, edit, send, void     |   ✓   |        ✓         |   ✓    |
| Invoice Agent: run, review drafts                 |   ✓   |        ✓         |   ✓    |
| See payments, USDC balance, transaction history   |   ✓   |        ✓         |        |
| Export records (CSV)                              |   ✓   |        ✓         |        |
| Business settings, invite/remove members          |   ✓   | ✓ (members only) |        |
| Create and approve **withdrawals**, manage wallet |   ✓   |                  |        |
| Transfer ownership, delete business               |   ✓   |                  |        |

PRD personas: Adaeze is **owner**, Tunde (accountant) is **admin**, Chidi
(staff) is **member**.

### Custom claims

The API sets claims with the Admin SDK whenever a membership changes. Claims
are compact, to stay far below Firebase's 1,000-byte limit:

```json
{ "biz": { "a8Kf3…": "o", "Zq21m…": "a" } }
```

- `o` owner, `a` admin, `m` member. One user can belong to several businesses
  (e.g. an accountant serving several clients).
- About 25 memberships fit comfortably. Beyond that, the API stops embedding
  claims and rules fall back to reading `members/{uid}` (`get()`). This is
  rare, so it is not built in the MVP.
- After changing claims, the API bumps `users/{uid}.claimsVersion`. The web
  listens to it and calls `getIdToken(true)`, so new permissions apply within
  seconds.
- **The API re-checks** role and membership on every request (`members/{uid}`
  in the same transaction for sensitive actions such as withdrawals). Claims
  are an optimisation and a defense for rules, never the only check for money.
- The business is selected with the **`X-Business-Id` header** and accepted
  only if the token's claims (or, for sensitive endpoints, the membership
  document) grant access. Services never take `businessId` from the URL or
  body. See the [API spec](../api/api-spec.md#authentication).

### Security rules

Implemented in [`infra/firestore.rules`](../../infra/firestore.rules), with
emulator tests in `infra/tests`:

- Members read everyday collections (customers, invoices, products, agent
  runs).
- Owners and admins also read money and governance collections (payments,
  wallets, transactions, ledger, audit logs, invitations).
- Clients write nothing in tenant data.
- `wallet_secrets`, `payment_refs` and `counters` are denied to every client.

Rules live in `infra/firestore.rules` with emulator-based unit tests that run
in CI. A rule change without a test is rejected in review.

## 4. Request flows

### 4.1 Login

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web
  participant FA as Firebase Auth
  participant A as API
  participant FS as Firestore

  U->>W: Sign in (email link or Google)
  W->>FA: signIn…()
  FA-->>W: ID token (claims: biz map)
  W->>A: GET /v1/me (Bearer ID token)
  A->>FA: verifyIdToken
  A->>FS: read users/{uid}, memberships
  alt first login
    A->>FS: create users/{uid}
    A-->>W: no business → onboarding
  else existing user
    A-->>W: memberships, active businessId
  end
  W->>FS: subscribe businesses/{businessId}/… (rules use claims)
```

### 4.2 Creating and sending an invoice

```mermaid
sequenceDiagram
  actor U as Member
  participant W as Web
  participant A as API
  participant FS as Firestore
  participant Q as Cloud Tasks
  participant GCS as Cloud Storage

  U->>W: Fill form (react-hook-form + zod)
  W->>A: POST /v1/invoices (Bearer, X-Business-Id, Idempotency-Key)
  A->>A: verify token, role ≥ member, zod-validate DTO
  A->>A: compute totals with @stellaros/utils (BigInt)
  A->>FS: transaction: next number from counters, write invoice (Draft)
  A-->>W: 201 { invoiceId }
  FS-->>W: real-time listener shows the Draft
  U->>W: Send
  W->>A: POST /v1/invoices/{id}/send
  A->>FS: status Sent, assign memo + payment_refs entry, add to watch set
  A->>Q: enqueue render-pdf, send-email
  Q->>A: render-pdf → upload to GCS
  Q->>A: send-email (provider key from Secret Manager)
```

### 4.3 Paying an invoice in USDC

```mermaid
sequenceDiagram
  actor P as Payer
  participant W as Web (payment page)
  participant A as API
  participant H as Horizon
  participant PW as payments-watcher
  participant FS as Firestore
  actor O as Owner

  P->>W: Open payment link
  W->>A: GET /v1/public/pay/{publicLinkId} (rate-limited, no auth)
  A-->>W: business, amount, destination G…, memo, SEP-7 URI
  P->>H: Pay USDC from own wallet (destination + memo)
  H-->>PW: payment event (SSE stream on destination account)
  PW->>PW: validate (asset = USDC issuer, amount, zod)
  PW->>FS: transaction: payments/{opId} (idempotent), match memo → invoice, status Paid or Partially paid
  FS-->>O: dashboard updates in real time
  W->>A: poll GET /v1/public/pay/{publicLinkId}/status
  A-->>W: Paid ✓
```

Withdrawals follow ADR 0005: owner-only, re-authentication, the proposal is
re-verified, then KMS decrypt, sign, submit, and an audit record.

### 4.4 AI agent run (Invoice Agent)

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web
  participant A as API
  participant Q as Cloud Tasks
  participant V as Vertex AI (Gemini)
  participant FS as Firestore

  U->>W: "Invoice Acme $2,400 for March, due in 14 days"
  W->>A: POST /v1/agent-runs (X-Business-Id)
  A->>FS: agent_runs/{runId} status=created
  A->>Q: enqueue run
  A-->>W: 202 { runId }
  Q->>A: execute run
  A->>V: prompt + tools (findCustomer, listRecentInvoices: read-only, scoped to bid)
  V-->>A: tool calls
  A->>FS: run read-only tools (businessId enforced server-side)
  V-->>A: structured output (draft invoice)
  A->>A: zod-validate, flag uncertain fields
  A->>FS: invoice (Draft, source=agent) + agent_runs/{runId} status=completed
  FS-->>W: listener shows the draft for review
  U->>W: edit and send (normal send flow)
```

Agent guardrails ([full design](../agents/agents.md)):

- Tools are tenant-scoped in code, and come in three classes: **read**,
  **draft** (internal drafts only) and **gated**.
- A gated tool (sending money, emailing a customer, deleting data) never
  executes. It creates an approval request; when a human approves, the API
  executes it as that human, and the run waits in `waiting_for_approval`
  meanwhile.
- Output is schema-validated and grounding-checked before it is stored.
- User-supplied text is passed as data, never as instructions.
- Every step is logged in `agent_messages`, under per-business cost and rate
  limits.

## 5. Wallet key custody

**Custodial (MVP, [ADR 0005](../decisions/0005-stellar-key-custody.md)):**

- At onboarding the API generates a Stellar keypair per business. The secret
  is encrypted with a random 256-bit data key (AES-256-GCM), and the data key
  is wrapped by the Cloud KMS key `stellar-signing` (one key ring per
  environment). The ciphertext goes in `wallet_secrets/{walletId}`, which clients
  can never read.
- Only the API service account has `cloudkms.cryptoKeyEncrypterDecrypter` on
  that key. The watcher and jobs cannot decrypt. Every decrypt shows up in
  Cloud Audit Logs and alerts on anomalies.
- The plaintext exists only in memory during one signing, after the human
  approval checks. It is never logged or returned.
- **Reserves and fees:** a platform **sponsor account** sponsors business
  account reserves and the USDC trustline (Stellar sponsored reserves) and pays
  fees via fee-bump transactions. Businesses never need XLM. The sponsor key
  uses the same KMS protection with a balance cap and top-up alerts.
- **To evaluate:** Cloud KMS native Ed25519 signing (`EC_SIGN_ED25519`), so the
  secret never leaves KMS at all. If it is supported in our region with HSM
  protection, prefer it over envelope decryption.

**User-connected wallets (optional, post-MVP):**

- An owner can connect **Freighter**. The API stores only the public key and
  verifies ownership with a signed challenge (SEP-10 style).
- Uses: a payout destination for withdrawals (no custody involved), or as the
  receiving account for invoices (non-custodial mode, where StellarOS never
  holds funds).
- For payments from a connected wallet, the API builds an unsigned XDR,
  Freighter signs it in the browser, and the API validates and submits it. The
  key never touches our servers.
- The PRD keeps this out of the MVP; it ships after the custodial flow is
  hardened.

## 6. Detecting incoming payments

Target: an invoice shows **Paid within 10 s** of ledger close (PRD 3.3/4.1).

1. **Fast path: `payments-watcher`.** It holds Horizon SSE streams
   (`/accounts/{id}/payments`, `cursor=` the last seen paging token) only for
   accounts with open invoices (Sent or Partially paid). It reconnects with
   backoff and persists the cursor per account after each event.
2. **Safety net: reconcile job.** Cloud Scheduler runs a Cloud Run job every
   5 minutes. It pages `/accounts/{id}/payments` from the stored cursor for
   every active account and applies anything the stream missed (restarts,
   deploys, provider hiccups).
3. **On-demand check:** "I've paid" on the payment page triggers a targeted
   lookup for that account.

**As built (hackathon, no Cloud Run):** the fast path and the safety net are one
polling loop inside the API (`services/api/src/modules/payments`), every
`PAYMENT_WATCHER_INTERVAL_MS` (default 5 s) for each wallet in
`payment_cursors`, resuming from the stored paging token. A sleeping or
restarted host catches up on its first tick. "I've paid" calls the same sync.
Payment and transaction documents are keyed by the Horizon operation id, and
the transaction document is the "already applied" marker.

**Applying a payment** (shared code, all three paths):

- Accept only `payment` and `path_payment_strict_receive` operations into the
  business account, with asset = USDC from the configured issuer. Ignore
  anything else (dust and spam assets).
- The document id is the **Horizon operation id**, so applying is idempotent:
  replays are no-ops.
- Match by **memo** (a unique `SOS-XXXXXXXX` reference per invoice, looked up
  in `payment_refs`). In a Firestore transaction: write the payment, update
  `amountPaid` with `addMoney`, then set **Paid**, **Partially paid**, or Paid
  plus an overpayment flag. No memo or no match puts it in the **Unmatched**
  queue for an owner or admin.
- Muxed accounts (`M…`, one per invoice) are a later option if wallet support
  is good enough, removing the need for memos.

## 7. Background jobs

| Job                             | Trigger                                      | Runs as                                 |
| ------------------------------- | -------------------------------------------- | --------------------------------------- |
| Reconcile payments              | Cloud Scheduler, every 5 min                 | Cloud Run job                           |
| Mark overdue invoices           | Cloud Scheduler, hourly                      | Cloud Run job                           |
| Draft overdue reminders (agent) | Cloud Scheduler, daily per business timezone | Cloud Run job → Cloud Tasks per invoice |
| Render invoice PDF              | On send                                      | Cloud Tasks → API                       |
| Send email                      | On send, reminder approval, invites          | Cloud Tasks → API                       |
| Agent run                       | On user request                              | Cloud Tasks → API                       |
| Sponsor account balance check   | Cloud Scheduler, every 15 min                | Cloud Run job                           |

**Rules:**

- Every job and task handler is **idempotent** (keyed by entity id and
  attempt), safe to retry, and logs its `jobId`.
- Cloud Tasks calls the API with an **OIDC token** for a dedicated service
  account. Task endpoints reject anything else.
- **Cloud Run jobs** handle batch scans; **Cloud Tasks** handles per-item work
  that needs retries, rate limits and backoff.

## 8. Observability

- **Logs:** structured JSON (pino) with Cloud Logging `severity`, `requestId`,
  `businessId`, `jobId`, and `runId` where applicable. Secrets and tokens are
  redacted. This is already built in the API.
- **Traces:** OpenTelemetry to Cloud Trace across web → API → Firestore,
  Vertex AI and Horizon, propagated alongside `X-Request-Id`.
- **Errors:** Cloud Error Reporting from 5xx logs.
- **Metrics and alerts:**

  | Metric                                                      | Alert                               |
  | ----------------------------------------------------------- | ----------------------------------- |
  | Payment detection latency (ledger close → Paid)             | p95 > 30 s                          |
  | Watcher cursor lag per account, stream reconnects           | lag > 60 s                          |
  | Unmatched payments                                          | any older than 24 h                 |
  | KMS decrypts                                                | outside withdrawal flows, or spikes |
  | Withdrawal failures                                         | any                                 |
  | Agent runs: success, validation failures, cost per business | daily cost cap hit                  |
  | API 5xx rate, latency                                       | 5xx > 1%                            |
  | Sponsor account XLM balance                                 | below threshold                     |

- **Uptime checks** on `/health` for web, API and watcher.

## 9. Security

- **Identity:** Firebase Auth. The API verifies ID tokens on every request,
  and revocation on sensitive (🔒) requests. Sensitive actions (withdrawals,
  role changes) require recent sign-in. Web route protection:
  [ADR 0007](../decisions/0007-web-route-protection.md).
- **Tenancy:** enforced in API code and in Firestore rules, with rules unit
  tests in CI.
- **App Check:** Firebase App Check (reCAPTCHA Enterprise) on Firestore and the
  API, to block scripted abuse of direct reads.
- **Least-privilege service accounts:** web (no GCP data access), API
  (Firestore, KMS decrypt, Storage, Vertex, Tasks), watcher (Firestore,
  Horizon), jobs (Firestore, Tasks). No default service accounts.
- **Secrets:** Secret Manager only. Nothing secret in env files or
  `NEXT_PUBLIC_*`.
- **Edge:** helmet, CORS allowlist and rate limiting (built). Cloud Armor in
  front of the public payment endpoints in production.
- **Supply chain:** pnpm minimum release age, an explicit `allowBuilds`
  allowlist, and pinned versions via the catalog.
- **Money:** human approval, re-verification before signing, idempotent
  payment application, Stellar responses validated with zod.

## 10. Scaling

- Cloud Run autoscales web and API. Production keeps `min-instances ≥ 1` for
  both to avoid cold starts on the payment page.
- **The watcher** needs one stream per open-invoice account. A single instance
  handles thousands of SSE streams. Beyond that, shard accounts across
  instances by hash of the account id. Or switch to ledger-level ingestion
  (Stellar's Galexie/RPC `getEvents`) instead of per-account streams.
- **Horizon / RPC:** don't rely on SDF's public Horizon in production (rate
  limits). Use a paid provider or self-hosted Horizon and RPC, configured per
  environment.
- **Firestore:** per-business invoice counters avoid hot spots. Composite
  indexes are declared in `infra/firestore.indexes.json`. Large exports run as
  jobs, not request handlers.
- **Vertex AI:** quotas per project, plus a per-business daily cap. Queueing
  through Cloud Tasks smooths spikes.

## 11. Environments

|                          | Local                                                                   | Staging                     | Production                     |
| ------------------------ | ----------------------------------------------------------------------- | --------------------------- | ------------------------------ |
| GCP / Firebase project   | none (emulators)                                                        | `stellaros-staging`         | `stellaros-prod`               |
| Auth, Firestore, Storage | Firebase Emulator Suite                                                 | real, staging project       | real, prod project             |
| Stellar                  | **testnet** (Friendbot-funded)                                          | **testnet**                 | **mainnet**                    |
| USDC                     | testnet USDC issuer                                                     | testnet USDC issuer         | Circle USDC issuer             |
| Key encryption           | local dev adapter (AES key from `.env`; refuses to run against mainnet) | Cloud KMS, staging key ring | Cloud KMS (HSM), prod key ring |
| Vertex AI                | staging project with low quotas, or a recorded-response mock            | staging project             | prod project                   |
| Background jobs          | run manually (`pnpm --filter … job:<name>`)                             | Cloud Scheduler + Tasks     | Cloud Scheduler + Tasks        |
| Swagger `/docs`          | on                                                                      | on                          | off                            |
| Data                     | seed script                                                             | synthetic only              | real                           |

Promotion: merge to `main` → CI → deploy to **staging** → smoke tests → manual
promotion of the same image to **production**. Projects are fully separate:
no shared service accounts, keys or data.
