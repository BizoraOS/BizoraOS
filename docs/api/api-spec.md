# API specification (services/api)

- **Status:** Specification. Implemented so far: `GET /health`, Swagger at
  `/docs` (non-production), the error envelope, request ids, CORS, Helmet,
  rate limiting, the auth guards and decorators below, `GET /v1/me`,
  `POST /v1/businesses`, `GET /v1/businesses/current`,
  `PATCH /v1/businesses/current/onboarding` and the two logo endpoints under
  Settings. The other `/v1` endpoints are to be built.
- **Date:** 2026-12-07
- **Related:** [AGENTS.md](../../AGENTS.md),
  [system architecture](../architecture/system-architecture.md),
  [Firestore schema](../database/firestore-schema.md),
  [agents](../agents/agents.md), [PRD](../roadmap/prd.md).

**Phase:** **MVP** = needed for the PRD's MVP features (F1–F6).
**Post** = post-MVP.

---

## 1. Conventions

### Base URL and versioning

- All product endpoints live under **`/v1`**. Operational endpoints stay
  unversioned: `GET /health`, `/docs` (Swagger, non-production only), and
  `/internal/*` (Cloud Tasks and Scheduler only).
- Within `/v1`, changes are **additive only**: new endpoints, new optional
  request fields, new response fields. Removing or renaming anything, or
  tightening validation, requires `/v2`. Clients must ignore unknown response
  fields.

### Authentication

```
Authorization: Bearer <Firebase ID token>
X-Business-Id: <businessId>          # every business-scoped endpoint
X-Request-Id: <optional caller id>   # echoed back; generated if absent
X-Firebase-AppCheck: <token>         # required in production
```

- **`FirebaseAuthGuard`** (global) verifies the ID token with the Admin SDK
  and attaches `request.user = { uid, email, claims, authTime, … }`
  (`@CurrentUser()`). Endpoints marked **Public** opt out with a `@Public()`
  decorator. Every route declares exactly one access level: `@Public()`,
  `@SignedIn()` (**User**: any signed-in user, no business) or `@Roles(min)`;
  a test (`route-coverage.test.ts`) fails the build otherwise. Revocation (`checkRevoked: true`, an extra call to Firebase Auth)
  is checked only on **sensitive endpoints** (🔒, `@Sensitive()`); elsewhere a
  revoked token works until it expires, at most an hour.
- **`BusinessGuard`** reads `X-Business-Id`, validates it with
  `BusinessIdSchema`, and resolves the caller's role:
  1. it takes the role from the token's custom claim `biz[businessId]`;
  2. for **sensitive endpoints** (marked 🔒), it instead reads
     `businesses/{id}/members/{uid}`. Claims can lag a removal until the token
     refreshes, so money and role changes never rely on claims alone. It also
     reads the membership when the claim is missing (a user who just joined).

  The guard sets `request.business = { id, role }` (`@CurrentBusiness()`).
  Services take the `businessId` **only** from here, never from the URL or
  body. It runs only on endpoints with `@Roles()`.

- **`RolesGuard`** enforces `@Roles(minimum)` per endpoint, where `minimum` is
  `"member"` (M), `"admin"` (A) or `"owner"` (O). Roles are ordered owner >
  admin > member, so `@Roles("admin")` admits admins and owners.
- The three guards are global, in this order: auth, business, roles
  (`services/api/src/common/guards`).
- **`RecentAuthGuard`** (🔐) requires the token's `auth_time` to be within the
  last **5 minutes**, for withdrawals, approving money movement and role
  changes. The client re-authenticates and retries.
- **Internal endpoints** (`/internal/*`) accept only Google-signed **OIDC
  tokens** for the Cloud Tasks and Scheduler service accounts
  (`OidcTaskGuard`), never Firebase tokens.

Role column values: **Public**, **User** (any signed-in user, no business
header), **M** (member or above), **A** (admin or owner), **O** (owner only),
**Internal**.

### Requests

- JSON bodies are validated by the global `ZodValidationPipe`. Every request
  schema is a `z.strictObject` (unknown keys are rejected), wrapped with
  `zodDto()`.
- Request schemas live in **`packages/types/src/api/<area>.ts`** (to be added
  with each endpoint). They are derived from the document schemas
  (`.pick()` / `.partial()` on `CustomerSchema`, `InvoiceSchema`, …) so field
  rules never diverge from storage. The names below are the names to use.
- Money is always `Money` (`{ amount: "<minor units>", currency }`), never a
  number.
- Dates: calendar dates are `YYYY-MM-DD`; instants are ISO 8601 UTC strings.

### Responses

- A single resource is returned as the document plus its `id`, with every
  timestamp as an ISO 8601 string. `packages/types` will export
  `apiResource(Schema)`, which adds `id: z.string()` and swaps `z.date()` for
  `z.iso.datetime()`. In the tables below, `Invoice` means
  `apiResource(InvoiceSchema)`, and so on.
- Lists return `{ "data": [ … ], "nextCursor": "…" | null }`.
- Commands that start async work return `202 { "id": "…", "status": "…" }`.
- Data a role may not see is **omitted**, not nulled: e.g. members get no
  `balances` on the dashboard.

### Pagination, filtering, sorting

```
GET /v1/invoices?status=overdue&sort=dueDate&limit=25&cursor=eyJ2Ijo…
```

- **Cursor pagination only.** `limit` defaults to 25 (max 100). `cursor` is
  opaque (base64url of the last item's sort key and id). Offsets are not
  supported.
- **Filters** are explicit, per-endpoint query parameters (listed below),
  validated with zod. Unknown parameters return `400 VALIDATION_FAILED`.
- **Sorting** uses `sort=<field>` (ascending) or `sort=-<field>`
  (descending), from a per-endpoint allowlist. **Every allowed
  filter-and-sort combination has a composite index** in
  `infra/firestore.indexes.json`. A new combination requires the index in the
  same PR.
- Soft-deleted documents never appear in lists.

### Idempotency

Every `POST` that creates or changes a **money-related record** requires:

```
Idempotency-Key: <uuid or other unique string, 8–128 chars>
```

These are marked **🔑** in the tables: invoices (create, send, void),
payments (assign), wallets (create), withdrawals, approvals, refunds,
ledger entries, and agent approval decisions.

- The key is scoped to `(businessId, uid, method, path)` and stored for
  **24 hours** with a SHA-256 of the request body and the response.
- **Same key and same body:** the stored response is replayed, with the
  header `Idempotent-Replay: true`.
- **Same key, different body:** `422 IDEMPOTENCY_KEY_REUSED`.
- **Same key while the first request is still running:**
  `409 IDEMPOTENCY_IN_PROGRESS`.
- **Missing key on a 🔑 endpoint:** `400 IDEMPOTENCY_KEY_REQUIRED`.
- Storage: an API-only collection
  `businesses/{b}/idempotency_keys/{sha256(key+scope)}` with a TTL policy.
  It must be added to the Firestore schema and rules when the first 🔑
  endpoint is built.

### Errors

Every error uses the standard shape (`ApiError` in `@stellaros/types`;
reference in [docs/api/errors.md](errors.md) once written):

```json
{
  "error": {
    "code": "INVOICE_NOT_DRAFT",
    "message": "Only draft invoices can be edited.",
    "details": null,
    "requestId": "plia06CLhL2GzjTZLeh3"
  }
}
```

**Common errors** (apply to every endpoint and are not repeated in the
tables):

| Status | Code                    | When                                                               |
| ------ | ----------------------- | ------------------------------------------------------------------ |
| 400    | `VALIDATION_FAILED`     | Body or query failed zod. `details: [{ path, message }]`           |
| 400    | `BUSINESS_REQUIRED`     | Missing or malformed `X-Business-Id` on a business-scoped endpoint |
| 401    | `UNAUTHENTICATED`       | Missing, invalid, expired or revoked ID token                      |
| 401    | `RECENT_LOGIN_REQUIRED` | 🔐 endpoint and `auth_time` older than 5 minutes                   |
| 403    | `NOT_A_MEMBER`          | Caller is not an active member of `X-Business-Id`                  |
| 403    | `FORBIDDEN`             | Member, but the role is too low                                    |
| 403    | `APP_CHECK_FAILED`      | Missing or invalid App Check token (production)                    |
| 404    | `NOT_FOUND`             | Resource doesn't exist in this business (or is soft-deleted)       |
| 429    | `TOO_MANY_REQUESTS`     | Rate limit (per IP and per user)                                   |
| 500    | `INTERNAL_ERROR`        | Unexpected. Details are only in the logs, under `requestId`        |

Endpoint-specific codes are listed per endpoint and collected in
[§4](#4-error-code-catalogue).

---

## 2. Endpoints

### Me

| Phase | Endpoint                                | Role | Request                                                                               | Response                                                                                                                                     | Errors           |
| ----- | --------------------------------------- | ---- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| MVP   | `GET /v1/me`                            | User |                                                                                       | `Me = { user: apiResource(UserSchema), memberships: { businessId, name, role, onboardingStep }[] }`. Creates `users/{uid}` on the first call | `EMAIL_REQUIRED` |
| Post  | `PATCH /v1/me/notification-preferences` | User | `UpdateNotificationPreferencesRequestSchema` (email on paid / overdue / agent drafts) | `Me`                                                                                                                                         |                  |

Theme and locale preferences are written by the client directly to
`users/{uid}.preferences` under the Firestore rules; there is no endpoint for
them.

### Businesses

| Phase | Endpoint                                              | Role | Request                                                                                                                                                           | Response                                                                                                                                                                                                                                                                 | Errors                                                        |
| ----- | ----------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| MVP   | `POST /v1/businesses`                                 | User | `CreateBusinessRequestSchema = BusinessSchema.pick({ name, type, country, timezone })` + `defaultCurrency: "USD" \| "USDC"`, optional `legalName, address, taxId` | `201 Business`. One transaction writes the business, `members/{uid}` (owner), an audit log (`business.created`) and `users/{uid}.memberships`. Claims are set right after the commit (they live in Firebase Auth, outside the transaction) and `claimsVersion` is bumped | `BUSINESS_LIMIT_REACHED` (25 memberships), `INVALID_TIMEZONE` |
| MVP   | `PATCH /v1/businesses/current/onboarding`             | O    | `UpdateOnboardingRequestSchema = { step: "team" \| "payments" \| "done", teamSize?, goals? }`                                                                     | `Business`. Saves onboarding progress; `"done"` sets `onboardingCompletedAt` and is final                                                                                                                                                                                |                                                               |
| MVP   | `GET /v1/businesses/current`                          | M    |                                                                                                                                                                   | `Business`                                                                                                                                                                                                                                                               |                                                               |
| MVP   | `PATCH /v1/businesses/current`                        | A    | `UpdateBusinessRequestSchema` (profile fields, partial)                                                                                                           | `Business`                                                                                                                                                                                                                                                               |                                                               |
| MVP   | `POST /v1/businesses/current/kyc`                     | O    | `{}`                                                                                                                                                              | `{ status, providerUrl }`: starts identity verification with the KYC provider (PRD 1.3, open question A4)                                                                                                                                                                | `KYC_ALREADY_VERIFIED`                                        |
| Post  | `POST /v1/businesses/current/transfer-ownership` 🔒🔐 | O    | `{ newOwnerUid }`                                                                                                                                                 | `Business`                                                                                                                                                                                                                                                               | `NOT_A_MEMBER`, `OWNER_REQUIRED`                              |
| Post  | `DELETE /v1/businesses/current` 🔒🔐                  | O    | `{ confirmName }`                                                                                                                                                 | `204`, soft delete; wallets must be empty                                                                                                                                                                                                                                | `WALLET_NOT_EMPTY`, `CONFIRMATION_MISMATCH`                   |

### Members and invitations

| Phase | Endpoint                       | Role                     | Request                                                                | Response                                            | Errors                                                                  |
| ----- | ------------------------------ | ------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| MVP   | `GET /v1/members`              | M                        |                                                                        | `{ data: Member[] }` (small; no pagination)         |                                                                         |
| MVP   | `PATCH /v1/members/{uid}` 🔒🔐 | O                        | `{ role: "admin" \| "member" }`                                        | `Member`. Claims updated and `claimsVersion` bumped | `CANNOT_CHANGE_OWNER`, `NOT_FOUND`                                      |
| MVP   | `DELETE /v1/members/{uid}` 🔒  | A (admins: members only) |                                                                        | `204`, soft delete; claim revoked                   | `CANNOT_REMOVE_OWNER`, `FORBIDDEN`                                      |
| MVP   | `GET /v1/invitations`          | A                        | `?status=pending`                                                      | `{ data: Invitation[] }` (without `tokenHash`)      |                                                                         |
| MVP   | `POST /v1/invitations`         | A                        | `CreateInvitationRequestSchema = { email, role: "admin" \| "member" }` | `201 Invitation`, email sent via Cloud Tasks        | `ALREADY_A_MEMBER`, `INVITATION_PENDING`                                |
| MVP   | `DELETE /v1/invitations/{id}`  | A                        |                                                                        | `204` (revoked)                                     |                                                                         |
| MVP   | `POST /v1/invitations/accept`  | User                     | `{ token }`                                                            | `Me` (new membership, refreshed claims)             | `INVITATION_INVALID`, `INVITATION_EXPIRED`, `INVITATION_EMAIL_MISMATCH` |

Admins may only invite or remove **members**. Only the owner manages admins.

### Customers

| Phase | Endpoint                            | Role | Request                                                                                                                                   | Response                                                                          | Errors                                    |
| ----- | ----------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------- |
| MVP   | `GET /v1/customers`                 | M    | `?q=` (name prefix), `?archived=false`, sort `nameLower`                                                                                  | `{ data: Customer[], nextCursor }`                                                |                                           |
| MVP   | `POST /v1/customers`                | M    | `CreateCustomerRequestSchema = CustomerSchema.pick({ name, companyName, email, phone, address, country, taxId, defaultCurrency, notes })` | `201 Customer` (+ `warnings: ["DUPLICATE_EMAIL"]` when applicable)                |                                           |
| MVP   | `GET /v1/customers/{id}`            | M    |                                                                                                                                           | `Customer & { stats: { outstanding: Money[], overdue: Money[], paid: Money[] } }` |                                           |
| MVP   | `PATCH /v1/customers/{id}`          | M    | `UpdateCustomerRequestSchema` (partial of create)                                                                                         | `Customer`                                                                        |                                           |
| MVP   | `POST /v1/customers/{id}/archive`   | M    |                                                                                                                                           | `Customer`                                                                        |                                           |
| MVP   | `POST /v1/customers/{id}/unarchive` | M    |                                                                                                                                           | `Customer`                                                                        |                                           |
| Post  | `DELETE /v1/customers/{id}`         | A    |                                                                                                                                           | `204`, soft delete                                                                | `CUSTOMER_HAS_INVOICES` (archive instead) |

### Invoices

| Phase | Endpoint                           | Role | Request                                                                                                                                                                                             | Response                                                                             | Errors                                                                                |
| ----- | ---------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| MVP   | `GET /v1/invoices`                 | M    | `?status=`, `?customerId=`, sort `-createdAt` (default), `dueDate` (with `status`), `-issueDate` (with `customerId`)                                                                                | `{ data: Invoice[], nextCursor }`                                                    |                                                                                       |
| MVP   | `POST /v1/invoices` 🔑             | M    | `CreateInvoiceRequestSchema = { customerId, currency, lineItems: DraftLineItem[], issueDate, dueDate, discount?: Money, notes, terms }`. Totals are computed server-side (`calculateInvoiceTotals`) | `201 Invoice` (`status: "draft"`)                                                    | `CUSTOMER_NOT_FOUND`, `CURRENCY_MISMATCH`                                             |
| MVP   | `POST /v1/invoices/preview-totals` | M    | Same body as create (without `customerId`)                                                                                                                                                          | `{ lineTotals: Money[], subtotal, discountTotal, taxTotal, total }`                  | `CURRENCY_MISMATCH`                                                                   |
| MVP   | `GET /v1/invoices/{id}`            | M    |                                                                                                                                                                                                     | `Invoice`                                                                            |                                                                                       |
| MVP   | `PATCH /v1/invoices/{id}`          | M    | `UpdateInvoiceRequestSchema` (partial of create)                                                                                                                                                    | `Invoice`                                                                            | `INVOICE_NOT_DRAFT`                                                                   |
| MVP   | `DELETE /v1/invoices/{id}`         | M    |                                                                                                                                                                                                     | `204`, soft delete (drafts only)                                                     | `INVOICE_NOT_DRAFT`                                                                   |
| MVP   | `POST /v1/invoices/{id}/send` 🔑   | M    | `{ message?: string }`                                                                                                                                                                              | `Invoice` (`status: "sent"`, `paymentReference`, `publicLinkId`). Queues PDF + email | `INVOICE_NOT_DRAFT`, `WALLET_NOT_READY` (USDC invoice and no active receiving wallet) |
| MVP   | `POST /v1/invoices/{id}/resend`    | M    | `{ toEmail?: string }`                                                                                                                                                                              | `202`                                                                                | `INVOICE_NOT_SENT`, `INVOICE_VOID`                                                    |
| MVP   | `POST /v1/invoices/{id}/void` 🔑   | A    | `{ reason }`                                                                                                                                                                                        | `Invoice` (`status: "void"`)                                                         | `INVOICE_HAS_PAYMENTS`, `INVOICE_ALREADY_VOID`                                        |
| MVP   | `GET /v1/invoices/{id}/pdf`        | M    |                                                                                                                                                                                                     | `{ url, expiresAt }` (signed Cloud Storage URL, 5 minutes)                           | `PDF_NOT_READY`                                                                       |
| Post  | `POST /v1/invoices/{id}/duplicate` | M    |                                                                                                                                                                                                     | `201 Invoice` (new draft)                                                            |                                                                                       |

Status transitions are API-only:
`draft → sent → partially_paid → paid`, `sent | partially_paid → overdue`
(by job), and `draft | sent | overdue → void`.

### Public payment page (payers, no account)

| Phase | Endpoint                                   | Role   | Request | Response                                                                                                                                                                                      | Errors                      |
| ----- | ------------------------------------------ | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| MVP   | `GET /v1/public/pay/{publicLinkId}`        | Public |         | `PublicInvoice = { businessName, logoUrl, number, lineItems, total, amountDue, currency, dueDate, status, payment: { network, destination, assetCode, assetIssuer, memo, amount, sep7Uri } }` | `NOT_FOUND`, `INVOICE_VOID` |
| MVP   | `GET /v1/public/pay/{publicLinkId}/status` | Public |         | `{ status, amountPaid, amountDue, paidAt }`                                                                                                                                                   | `NOT_FOUND`                 |
| MVP   | `POST /v1/public/pay/{publicLinkId}/check` | Public | `{}`    | `202`: triggers a targeted Horizon check (system architecture §6)                                                                                                                             | `TOO_MANY_REQUESTS`         |

These endpoints are rate-limited per IP more tightly (e.g. 30/min), sit behind
Cloud Armor in production, and return **no** customer email, notes or
internal ids.

### Payments (incoming USDC)

| Phase | Endpoint                           | Role | Request                                              | Response                                                                                | Errors                                                          |
| ----- | ---------------------------------- | ---- | ---------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| MVP   | `GET /v1/payments`                 | A    | `?matchStatus=`, `?invoiceId=`, sort `-receivedAt`   | `{ data: Payment[], nextCursor }`                                                       |                                                                 |
| MVP   | `GET /v1/payments/{id}`            | A    |                                                      | `Payment`                                                                               |                                                                 |
| MVP   | `POST /v1/payments/{id}/assign` 🔑 | A    | `AssignPaymentRequestSchema = { invoiceId, reason }` | `Payment` (`matchStatus: "manually_assigned"`); invoice updated in the same transaction | `PAYMENT_ALREADY_ASSIGNED`, `CURRENCY_MISMATCH`, `INVOICE_VOID` |
| Post  | `POST /v1/refunds` 🔑🔒            | O    | `{ paymentId, amount: Money, reason }`               | `201 Transaction` (`kind` refund, `status: "pending_approval"`)                         | `REFUND_EXCEEDS_PAYMENT`                                        |

### Wallets

| Phase | Endpoint                                | Role | Request                                                                                                                                                                     | Response                                                                                          | Errors                                                                                                            |
| ----- | --------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| MVP   | `POST /v1/wallets` 🔒                   | O    | `CreateWalletRequestSchema = { label? }`: a managed (custodial) testnet wallet. Funded by Friendbot and given a USDC trustline during the request; safe to retry (ADR 0008) | `201 Wallet` (`status: "active"`)                                                                 | `WALLET_LIMIT_REACHED`, `WALLET_PROVISIONING`, `WALLET_PROVISIONING_FAILED` (502), `TESTNET_ONLY`                 |
| MVP   | `GET /v1/wallets`                       | O    |                                                                                                                                                                             | `{ data: Wallet[] }` (public data only; never key material)                                       |                                                                                                                   |
| MVP   | `GET /v1/wallets/{id}`                  | A    |                                                                                                                                                                             | `Wallet`                                                                                          |                                                                                                                   |
| MVP   | `POST /v1/wallets/{id}/refresh`         | A    |                                                                                                                                                                             | `Wallet` (balances refreshed from Horizon)                                                        | `HORIZON_UNAVAILABLE`                                                                                             |
| MVP   | `GET /v1/payout-addresses`              | O    |                                                                                                                                                                             | `{ data: { id, label, address, createdAt }[] }`                                                   |                                                                                                                   |
| MVP   | `POST /v1/payout-addresses` 🔒🔐        | O    | `{ label, address: StellarPublicKey }`                                                                                                                                      | `201` (usable after a 24 h cool-off, PRD A5)                                                      | `ADDRESS_INVALID`, `ADDRESS_IS_OWN_WALLET`                                                                        |
| MVP   | `DELETE /v1/payout-addresses/{id}` 🔒   | O    |                                                                                                                                                                             | `204`                                                                                             |                                                                                                                   |
| MVP   | `POST /v1/wallets/connect/challenge` 🔒 | O    | `{ publicKey }`                                                                                                                                                             | `201 { challengeXdr, networkPassphrase, expiresAt }`: SEP-10 style, sequence 0, 5 min, single use | `WALLET_ALREADY_CONNECTED`                                                                                        |
| MVP   | `POST /v1/wallets/connect` 🔒           | O    | `{ signedChallengeXdr, label? }`                                                                                                                                            | `201 Wallet` (`type: "connected"`, public key only)                                               | `CHALLENGE_INVALID`, `CHALLENGE_EXPIRED`, `SIGNATURE_INVALID`, `WALLET_ALREADY_CONNECTED`, `WALLET_LIMIT_REACHED` |

### Transactions and withdrawals

| Phase | Endpoint                                    | Role | Request                                                                              | Response                                                                                     | Errors                                                                                  |
| ----- | ------------------------------------------- | ---- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| MVP   | `GET /v1/transactions`                      | A    | `?walletId=`, `?status=`, sort `-createdAt`                                          | `{ data: Transaction[], nextCursor }`                                                        |                                                                                         |
| MVP   | `GET /v1/transactions/{id}`                 | A    |                                                                                      | `Transaction`                                                                                |                                                                                         |
| MVP   | `POST /v1/withdrawals` 🔑🔒                 | O    | `CreateWithdrawalRequestSchema = { walletId, payoutAddressId, amount: Money, memo }` | `201 Transaction` (`status: "pending_approval"`, `unsignedXdr`, `proposalHash`, fee preview) | `KYC_REQUIRED`, `INSUFFICIENT_FUNDS`, `PAYOUT_ADDRESS_COOLING_OFF`, `CURRENCY_MISMATCH` |
| MVP   | `POST /v1/transactions/{id}/approve` 🔑🔒🔐 | O    | `{ proposalHash }` (must match what was displayed)                                   | `Transaction` (`approved` → `submitted`; confirmation arrives async)                         | `PROPOSAL_CHANGED`, `TRANSACTION_NOT_PENDING`, `APPROVAL_EXPIRED`, `INSUFFICIENT_FUNDS` |
| MVP   | `POST /v1/transactions/{id}/reject` 🔒      | O    | `{ reason? }`                                                                        | `Transaction` (`rejected`)                                                                   | `TRANSACTION_NOT_PENDING`                                                               |

Approve follows ADR 0005: it re-checks membership and role from Firestore,
verifies `proposalHash`, decrypts the key with KMS, signs, submits, and writes
an audit log.

### Products (post-MVP)

| Phase | Endpoint                         | Role | Request                                                                                                                      | Response                          | Errors           |
| ----- | -------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------- |
| Post  | `GET /v1/products`               | M    | `?q=`, `?archived=false`, sort `nameLower`                                                                                   | `{ data: Product[], nextCursor }` |                  |
| Post  | `POST /v1/products`              | A    | `CreateProductRequestSchema = ProductSchema.pick({ name, sku, description, unitPrice, unit, trackInventory, reorderPoint })` | `201 Product`                     | `SKU_TAKEN`      |
| Post  | `GET /v1/products/{id}`          | M    |                                                                                                                              | `Product`                         |                  |
| Post  | `PATCH /v1/products/{id}`        | A    | partial of create (not `stockQuantity`)                                                                                      | `Product`                         |                  |
| Post  | `POST /v1/products/{id}/archive` | A    |                                                                                                                              | `Product`                         |                  |
| Post  | `DELETE /v1/products/{id}`       | A    |                                                                                                                              | `204`, soft delete                | `PRODUCT_IN_USE` |

### Inventory (post-MVP)

| Phase | Endpoint                       | Role | Request                                                                                                                                                    | Response                                                            | Errors                                             |
| ----- | ------------------------------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Post  | `GET /v1/inventory/movements`  | M    | `?productId=`, sort `-createdAt`                                                                                                                           | `{ data: InventoryMovement[], nextCursor }`                         |                                                    |
| Post  | `POST /v1/inventory/movements` | A    | `CreateMovementRequestSchema = { productId, type: "purchase" \| "adjustment" \| "return", quantityDelta, unitCost?, note }`. Sales are created by invoices | `201 InventoryMovement` + updated `stockQuantity` (one transaction) | `STOCK_WOULD_GO_NEGATIVE`, `INVENTORY_NOT_TRACKED` |
| Post  | `GET /v1/inventory/low-stock`  | M    |                                                                                                                                                            | `{ data: Product[] }` (`stockQuantity <= reorderPoint`)             |                                                    |

### Ledger (post-MVP)

| Phase | Endpoint                                  | Role | Request                                                                                                           | Response                                               | Errors                                  |
| ----- | ----------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------- |
| Post  | `GET /v1/ledger/accounts`                 | A    |                                                                                                                   | `{ data: { code, name, type }[] }` (chart of accounts) |                                         |
| Post  | `GET /v1/ledger/entries`                  | A    | `?accountCode=`, `?from=&to=`, sort `-date`                                                                       | `{ data: LedgerEntry[], nextCursor }`                  |                                         |
| Post  | `POST /v1/ledger/entries` 🔑              | A    | `CreateLedgerEntryRequestSchema = LedgerEntrySchema.pick({ date, description, currency, lines, source })` (draft) | `201 LedgerEntry`                                      | `LEDGER_UNBALANCED`, `DUPLICATE_SOURCE` |
| Post  | `POST /v1/ledger/entries/{id}/post` 🔑    | A    |                                                                                                                   | `LedgerEntry` (`posted`)                               | `ENTRY_NOT_DRAFT`, `PERIOD_CLOSED`      |
| Post  | `POST /v1/ledger/entries/{id}/reverse` 🔑 | A    | `{ reason }`                                                                                                      | `201 LedgerEntry` (the reversing entry)                | `ENTRY_NOT_POSTED`, `ALREADY_REVERSED`  |

### Activity

| Phase | Endpoint           | Role | Request                                                                                        | Response                                             | Errors              |
| ----- | ------------------ | ---- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------- |
| MVP   | `GET /v1/activity` | A    | `ListActivityQuerySchema = ?type=invoice\|payment\|customer\|wallet\|agent_run&limit=&cursor=` | `{ data: ActivityItem[], nextCursor }`, newest first | `VALIDATION_FAILED` |

`ActivityItem = apiResource(AuditLogSchema.pick({ action, actor, actorName, target, targetLabel, amount, createdAt }))`.
The feed is the audit log: every module writes it through `AuditService`
(`services/api/src/modules/audit`), in the same transaction as the change where
there is one. Owners and admins only, like the `audit_logs` rule. The web keeps
the newest items live with a Firestore listener on `audit_logs` and pages older
ones through this endpoint. `type` filters on `target.type`.

### Reports

| Phase | Endpoint                            | Role | Request                                                   | Response                                                                                                                                                                                               | Errors            |
| ----- | ----------------------------------- | ---- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| MVP   | `GET /v1/reports/dashboard`         | M    |                                                           | `Dashboard = { outstanding: Money[], overdue: { count, amounts: Money[] }, paidThisMonth: Money[], balances?: Money[] /* A only */, recentActivity: ActivityItem[], pendingApprovals: int }` (PRD 5.1) |                   |
| MVP   | `POST /v1/exports`                  | A    | `{ type: "invoices" \| "payments", from, to, status? }`   | `202 { id, status: "running" }`                                                                                                                                                                        |                   |
| MVP   | `GET /v1/exports/{id}`              | A    |                                                           | `{ id, status, url?, expiresAt? }` (CSV with transaction hashes, PRD 3.5)                                                                                                                              | `EXPORT_FAILED`   |
| Post  | `GET /v1/reports/receivables-aging` | A    | `?asOf=`, `?currency=`                                    | `{ buckets: { label, amount: Money, count }[] }`                                                                                                                                                       |                   |
| Post  | `GET /v1/reports/revenue`           | A    | `?from=&to=&groupBy=day\|week\|month\|customer\|currency` | `{ series: { key, amount: Money }[] }`                                                                                                                                                                 | `RANGE_TOO_LARGE` |
| Post  | `GET /v1/reports/top-customers`     | A    | `?from=&to=&limit=`                                       | `{ data: { customerId, name, amount: Money }[] }`                                                                                                                                                      |                   |
| Post  | `GET /v1/reports/payment-speed`     | A    | `?from=&to=&customerCountry=`                             | `{ medianDays, p90Days, sampleSize }`                                                                                                                                                                  |                   |
| Post  | `GET /v1/reports/cash-position`     | A    |                                                           | `{ balances: Money[], expectedInflows: Money[] }`                                                                                                                                                      |                   |

Reports never convert between currencies. Amounts are grouped per currency.
The post-MVP reports also back the Business Analyst agent's tools.

### Agents

| Phase | Endpoint                                               | Role                                                                      | Request                                                                                        | Response                                                                                  | Errors                                                               |
| ----- | ------------------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| MVP   | `POST /v1/agent-runs`                                  | M (by agent: see [agents](../agents/agents.md))                           | `CreateAgentRunRequestSchema = { agent: AgentName, prompt }` (MVP: `invoice` only)             | `202 AgentRun` (`status: "created"`)                                                      | `AGENT_NOT_AVAILABLE`, `AGENT_BUDGET_EXCEEDED`, `AGENT_RATE_LIMITED` |
| MVP   | `GET /v1/agent-runs`                                   | M                                                                         | `?status=`, `?agent=`, sort `-createdAt`                                                       | `{ data: AgentRun[], nextCursor }`                                                        |                                                                      |
| MVP   | `GET /v1/agent-runs/{id}`                              | M                                                                         |                                                                                                | `AgentRun`                                                                                |                                                                      |
| MVP   | `GET /v1/agent-runs/{id}/messages`                     | M                                                                         | `?cursor=` (by `sequence`)                                                                     | `{ data: AgentMessage[], nextCursor }`                                                    |                                                                      |
| MVP   | `POST /v1/agent-runs/{id}/approvals/{approvalId}` 🔑🔒 | `requiredRole` from the approval request (🔐 when the action moves money) | `ApprovalDecisionRequestSchema = { decision: "approved" \| "rejected", reason?, payloadHash }` | `AgentRun` (re-queued)                                                                    | `APPROVAL_NOT_PENDING`, `APPROVAL_EXPIRED`, `PROPOSAL_CHANGED`       |
| MVP   | `POST /v1/agent-runs/{id}/review`                      | M                                                                         | `{ decision: "accepted" \| "edited" \| "rejected" }`                                           | `AgentRun`                                                                                | `RUN_NOT_COMPLETED`                                                  |
| MVP   | `POST /v1/agent-runs/{id}/cancel`                      | M (initiator or A)                                                        |                                                                                                | `AgentRun` (`completed`, `outcome: "cancelled"`)                                          | `RUN_ALREADY_FINISHED`                                               |
| Post  | `GET /v1/agents/usage`                                 | A                                                                         | `?from=&to=`                                                                                   | `{ byAgent: { agent, runs, costMicrosUsd }[], dailyBudgetMicrosUsd, usedTodayMicrosUsd }` |                                                                      |

Live progress: the web subscribes to `agent_runs/{id}` and its
`agent_messages` in Firestore (ADR 0006). There is no streaming endpoint.

### Notifications

| Phase | Endpoint                          | Role | Request                           | Response                                                                               | Errors |
| ----- | --------------------------------- | ---- | --------------------------------- | -------------------------------------------------------------------------------------- | ------ |
| MVP   | `POST /v1/notifications/read-all` | User | `{ businessId? }`                 | `{ updated: int }` (batch; single notifications are marked read directly in Firestore) |        |
| Post  | `GET /v1/notifications`           | User | `?unread=true`, sort `-createdAt` | `{ data: UserNotification[], nextCursor }` (for clients without Firestore)             |        |

### Settings

| Phase | Endpoint                            | Role | Request                                                                                                       | Response                                                                                    | Errors                               |
| ----- | ----------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------ |
| MVP   | `GET /v1/settings`                  | M    |                                                                                                               | `Settings = { invoiceSettings, timezone, defaultCurrency, logoUrl, branding }`              |                                      |
| MVP   | `PATCH /v1/settings`                | A    | `UpdateSettingsRequestSchema = BusinessSchema.pick({ invoiceSettings, timezone, defaultCurrency }).partial()` | `Settings`                                                                                  | `INVALID_TIMEZONE`                   |
| MVP   | `POST /v1/settings/logo-upload`     | A    | `{ contentType: "image/png" \| "image/jpeg" \| "image/svg+xml", sizeBytes }`                                  | `{ uploadUrl, headers, path, expiresAt }` (signed PUT, ≤ 1 MB; send `headers` with the PUT) | `FILE_TOO_LARGE`, `UNSUPPORTED_TYPE` |
| MVP   | `PUT /v1/settings/logo`             | A    | `{ path }` (after upload)                                                                                     | `Business` until `GET /v1/settings` exists                                                  | `UPLOAD_NOT_FOUND`                   |
| Post  | `GET /v1/settings/agents` / `PATCH` | O    | `{ enabledAgents, dailyBudgetMicrosUsd }` (within plan limits)                                                | `AgentSettings`                                                                             | `PLAN_LIMIT_EXCEEDED`                |

### Operational and internal

| Phase | Endpoint                                      | Role                         | Purpose                                                          |
| ----- | --------------------------------------------- | ---------------------------- | ---------------------------------------------------------------- |
| Built | `GET /health`                                 | Public                       | `{ status, version, uptime }` for uptime checks                  |
| Built | `GET /docs`                                   | Public (non-production only) | Swagger UI                                                       |
| MVP   | `POST /internal/tasks/render-invoice-pdf`     | Internal                     | Cloud Tasks: render, upload and set `pdfPath`                    |
| MVP   | `POST /internal/tasks/send-email`             | Internal                     | Cloud Tasks: invoices, reminders, invitations                    |
| MVP   | `POST /internal/tasks/agent-run`              | Internal                     | Cloud Tasks: execute or resume an agent run                      |
| MVP   | `POST /internal/tasks/check-account-payments` | Internal                     | Targeted Horizon check for one wallet (payment page "I've paid") |
| MVP   | `POST /internal/jobs/reconcile-payments`      | Internal                     | Cloud Scheduler, every 5 minutes                                 |
| MVP   | `POST /internal/jobs/mark-overdue`            | Internal                     | Cloud Scheduler, hourly                                          |
| MVP   | `POST /internal/jobs/draft-reminders`         | Internal                     | Cloud Scheduler, daily per business timezone                     |
| MVP   | `POST /internal/jobs/sponsor-balance-check`   | Internal                     | Cloud Scheduler, every 15 minutes                                |
| Post  | `POST /internal/jobs/expire-approvals`        | Internal                     | Daily: expire approval requests older than 7 days                |

Internal endpoints are not exposed in Swagger, sit behind the `OidcTaskGuard`,
and are idempotent (system architecture §7).

---

## 3. Webhooks and events

### Inbound webhooks (third parties → us)

| Phase | Endpoint                             | From                                   | Verification                                                                    | Effect                                                                                          |
| ----- | ------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| MVP   | `POST /v1/webhooks/kyc/{provider}`   | KYC provider (open question A4)        | Provider signature (HMAC) + timestamp tolerance; raw body kept for verification | Updates `businesses/{b}.kycStatus` and notifies the owner                                       |
| Post  | `POST /v1/webhooks/email/{provider}` | Email provider                         | Provider signature                                                              | Delivery, bounce and complaint status on invoices and reminders. Bounces surface on the invoice |
| Post  | `POST /v1/webhooks/anchor/{anchor}`  | Stellar anchor (fiat off-ramp, PRD A3) | Anchor-specific (SEP-24 callbacks / JWT)                                        | Withdrawal-to-bank status                                                                       |

Webhook endpoints are **Public** at the auth layer, but they reject anything
without a valid signature (`401 WEBHOOK_SIGNATURE_INVALID`). They are
idempotent by the provider's event id and respond within 5 seconds, deferring
work to Cloud Tasks.

**Stellar is not a webhook source.** Incoming payments are detected by our
`payments-watcher` stream plus the reconcile job (system architecture §6), not
by callbacks.

### Domain events (internal)

The API and watcher emit these events through Cloud Tasks. They trigger
notifications and event-triggered agent runs, and later feed outbound
webhooks:

| Event                                                                        | Emitted when                     | Consumers (MVP → post)                          |
| ---------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------- |
| `invoice.sent`                                                               | Send succeeds                    | notification · audit log                        |
| `invoice.overdue`                                                            | Overdue job                      | notification · reminder drafting                |
| `payment.received`                                                           | Payment applied (matched or not) | notification · dashboard · Payment agent (post) |
| `payment.unmatched`                                                          | No memo or unknown memo          | notification to A · Payment agent (post)        |
| `invoice.paid` / `invoice.partially_paid`                                    | Payment applied                  | notification · Bookkeeping agent (post)         |
| `withdrawal.pending_approval` / `withdrawal.completed` / `withdrawal.failed` | Withdrawal lifecycle             | notification to O                               |
| `agent_run.waiting_for_approval` / `agent_run.completed`                     | Run lifecycle                    | notification                                    |
| `member.invited` / `member.joined` / `member.removed`                        | Team changes                     | email · audit log                               |

### Outbound webhooks to businesses (post-MVP)

For businesses integrating StellarOS with their own systems:

| Phase | Endpoint                               | Role | Request                                | Response                         |
| ----- | -------------------------------------- | ---- | -------------------------------------- | -------------------------------- |
| Post  | `GET /v1/webhook-endpoints`            | O    |                                        | `{ data: WebhookEndpoint[] }`    |
| Post  | `POST /v1/webhook-endpoints` 🔒        | O    | `{ url (https), events: EventType[] }` | `201 { …, secret }` (shown once) |
| Post  | `DELETE /v1/webhook-endpoints/{id}`    | O    |                                        | `204`                            |
| Post  | `POST /v1/webhook-endpoints/{id}/test` | O    |                                        | `202`                            |

Deliveries are `POST`s with body `{ id, type, createdAt, businessId, data }`
and a `StellarOS-Signature: t=<ts>,v1=<HMAC-SHA256(secret, t + "." + body)>`
header. Retries use exponential backoff for 24 hours, and failures appear in
the endpoint's delivery log. Payloads carry ids and amounts, never personal
data beyond what the business already has.

---

## 4. Error code catalogue

Common codes are in [§1](#errors). These are the domain codes, grouped by
status:

| Status  | Codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 400     | `IDEMPOTENCY_KEY_REQUIRED`, `RANGE_TOO_LARGE`, `UNSUPPORTED_TYPE`, `FILE_TOO_LARGE`, `INVALID_TIMEZONE`, `CONFIRMATION_MISMATCH`, `ADDRESS_INVALID`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 401     | `WEBHOOK_SIGNATURE_INVALID`, `SIGNATURE_INVALID`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 403     | `EMAIL_REQUIRED`, `KYC_REQUIRED`, `OWNER_REQUIRED`, `CANNOT_CHANGE_OWNER`, `CANNOT_REMOVE_OWNER`, `PLAN_LIMIT_EXCEEDED`, `AGENT_NOT_AVAILABLE`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 404     | `CUSTOMER_NOT_FOUND`, `UPLOAD_NOT_FOUND`, `INVITATION_INVALID`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 409     | `IDEMPOTENCY_IN_PROGRESS`, `INVOICE_NOT_DRAFT`, `INVOICE_NOT_SENT`, `INVOICE_ALREADY_VOID`, `INVOICE_VOID`, `INVOICE_HAS_PAYMENTS`, `PAYMENT_ALREADY_ASSIGNED`, `TRANSACTION_NOT_PENDING`, `PROPOSAL_CHANGED`, `APPROVAL_NOT_PENDING`, `RUN_NOT_COMPLETED`, `RUN_ALREADY_FINISHED`, `ENTRY_NOT_DRAFT`, `ENTRY_NOT_POSTED`, `ALREADY_REVERSED`, `DUPLICATE_SOURCE`, `ALREADY_A_MEMBER`, `INVITATION_PENDING`, `KYC_ALREADY_VERIFIED`, `SKU_TAKEN`, `PRODUCT_IN_USE`, `CUSTOMER_HAS_INVOICES`, `WALLET_NOT_EMPTY`, `WALLET_NOT_READY`, `PDF_NOT_READY`, `ADDRESS_IS_OWN_WALLET`, `PAYOUT_ADDRESS_COOLING_OFF`, `INSUFFICIENT_FUNDS`, `STOCK_WOULD_GO_NEGATIVE`, `INVENTORY_NOT_TRACKED`, `PERIOD_CLOSED` |
| 410     | `APPROVAL_EXPIRED`, `INVITATION_EXPIRED`, `CHALLENGE_EXPIRED`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 422     | `IDEMPOTENCY_KEY_REUSED`, `CURRENCY_MISMATCH`, `LEDGER_UNBALANCED`, `REFUND_EXCEEDS_PAYMENT`, `INVITATION_EMAIL_MISMATCH`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 429     | `AGENT_BUDGET_EXCEEDED`, `AGENT_RATE_LIMITED`, `BUSINESS_LIMIT_REACHED`, `WALLET_LIMIT_REACHED`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 502/503 | `HORIZON_UNAVAILABLE`, `EXPORT_FAILED`, `MODEL_UNAVAILABLE`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Codes are part of the contract. Adding a code is fine; renaming or removing
one is a breaking change.

## 5. Implementation checklist (per endpoint)

- [ ] Request schema in `packages/types/src/api/<area>.ts`, a `z.strictObject`
      derived from the document schema; response via `apiResource(...)`.
- [ ] Controller in `services/api/src/modules/<area>/` with `@Roles(...)`, and
      `@Public()`, 🔒, 🔐 and 🔑 decorators as marked.
- [ ] `businessId` comes from `request.business` only.
- [ ] Sort and filter combinations have indexes; lists use cursor pagination.
- [ ] Domain errors are thrown with the codes above.
- [ ] Audit log entries for money, role and approval actions.
- [ ] Swagger schema generated from zod ([issue #10](https://github.com/BizoraOS/StellarOS/issues/10)).
- [ ] e2e tests covering roles (owner, admin, member, non-member,
      unauthenticated), validation, idempotency replay, and the error shape
      ([issue #9](https://github.com/BizoraOS/StellarOS/issues/9)).
