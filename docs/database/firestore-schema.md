# Firestore schema

- **Status:** Implemented as schemas, rules and indexes. No application code
  reads or writes Firestore yet.
- **Source of truth:**
  - zod schemas in [`packages/types/src/firestore`](../../packages/types/src/firestore)
  - rules in [`infra/firestore.rules`](../../infra/firestore.rules)
  - indexes in [`infra/firestore.indexes.json`](../../infra/firestore.indexes.json)
  - rules tests in [`infra/tests`](../../infra/tests)

  If this document and the code disagree, the code wins. Fix the document.

- **Related:** [system architecture §3](../architecture/system-architecture.md#3-multi-tenancy-model),
  [ADR 0003](../decisions/0003-firestore-multi-tenancy.md),
  [ADR 0006](../decisions/0006-web-reads-firestore-directly.md).

## Conventions

| Rule               | Detail                                                                                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tenancy**        | Business-owned data lives under `businesses/{businessId}/…`. The two top-level API-only collections (`wallet_secrets`, `payment_refs`) and user notifications carry a `businessId` field.                            |
| **Naming**         | Collections are `snake_case`; fields are `camelCase`. Paths are built with `paths` / `COLLECTIONS` from `@stellaros/types`, never by hand.                                                                           |
| **Money**          | `Money = { amount: string, currency: string }`. `amount` is integer **minor units** (`"240000"` USD = $2,400.00; `"10000000"` USDC = 1 USDC, 7 decimals). Never a float. Arithmetic goes through `@stellaros/utils`. |
| **Quantities**     | Invoice quantities are decimal strings up to 3 places (`"2.5"` hours); stock is whole integers.                                                                                                                      |
| **Dates**          | Instants are Firestore `Timestamp` (`Date` in TypeScript). Calendar dates (`issueDate`, `dueDate`, ledger `date`) are `"YYYY-MM-DD"` strings.                                                                        |
| **Audit fields**   | Every document has `createdAt`, `updatedAt` and `createdBy` (an `ActorId`: a uid, `system`, `system:<job>` or `agent:<name>`).                                                                                       |
| **Soft delete**    | Where users can delete, documents get `deletedAt` and `deletedBy` and are never removed. Lists filter `deletedAt == null`.                                                                                           |
| **Explicit nulls** | Optional fields are stored as `null`, never omitted. Firestore's `== null` only matches fields that exist, so omitting one would hide documents from queries.                                                        |
| **Writes**         | Clients never write tenant data. The API writes with the Admin SDK after zod validation. Every document passes its schema before it is stored, and after it is read on the client.                                   |
| **Ids**            | Document ids come from `createId()` (20 URL-safe characters), except `members/{uid}`, `payments/{horizonOperationId}`, `wallet_secrets/{walletId}`, `payment_refs/{memo}` and `counters/{name}`.                     |

### Roles and access

Rules read roles from the Firebase custom claim
`biz: { [businessId]: "o" | "a" | "m" }`. Membership documents are the source
of truth; the API syncs claims from them.

| Symbol   | Meaning                                           |
| -------- | ------------------------------------------------- |
| **M**    | any member of the business (owner, admin, member) |
| **A**    | owner or admin                                    |
| **Self** | the signed-in user, for their own documents       |
| **API**  | only the API (Admin SDK). Clients are denied      |
| **—**    | nobody on the client, read or write               |

## Collection map

| Collection                                  | Path                                                    | Client read | Client write             | Soft delete |
| ------------------------------------------- | ------------------------------------------------------- | ----------- | ------------------------ | ----------- |
| [users](#users)                             | `users/{uid}`                                           | Self        | Self: `preferences` only | ✓           |
| [notifications](#notifications)             | `users/{uid}/notifications/{id}`                        | Self        | Self: `readAt` once      |             |
| [businesses](#businesses)                   | `businesses/{businessId}`                               | M           | API                      | ✓           |
| [members](#members)                         | `businesses/{b}/members/{uid}`                          | M           | API                      | ✓           |
| [invitations](#invitations)                 | `businesses/{b}/invitations/{id}`                       | A           | API                      |             |
| [customers](#customers)                     | `businesses/{b}/customers/{id}`                         | M           | API                      | ✓           |
| [invoices](#invoices)                       | `businesses/{b}/invoices/{id}`                          | M           | API                      | ✓ (drafts)  |
| [payments](#payments)                       | `businesses/{b}/payments/{operationId}`                 | A           | API                      |             |
| [wallets](#wallets)                         | `businesses/{b}/wallets/{id}`                           | A           | API                      | ✓           |
| [wallet_challenges](#wallet_challenges)     | `businesses/{b}/wallet_challenges/{hash}`               | —           | API                      |             |
| [wallet_secrets](#wallet_secrets)           | `wallet_secrets/{walletId}`                             | —           | API                      |             |
| [transactions](#transactions)               | `businesses/{b}/transactions/{id}`                      | A           | API                      |             |
| [products](#products)                       | `businesses/{b}/products/{id}`                          | M           | API                      | ✓           |
| [inventory_movements](#inventory_movements) | `businesses/{b}/inventory_movements/{id}`               | M           | API                      |             |
| [ledger_entries](#ledger_entries)           | `businesses/{b}/ledger_entries/{id}`                    | A           | API                      |             |
| [agent_runs](#agent_runs)                   | `businesses/{b}/agent_runs/{id}`                        | M           | API                      |             |
| [agent_messages](#agent_messages)           | `businesses/{b}/agent_runs/{runId}/agent_messages/{id}` | M           | API                      |             |
| [audit_logs](#audit_logs)                   | `businesses/{b}/audit_logs/{id}`                        | A           | API                      |             |
| [counters](#internal-collections)           | `businesses/{b}/counters/{name}`                        | —           | API                      |             |
| [payment_refs](#internal-collections)       | `payment_refs/{reference}`                              | —           | API                      |             |

Collections without soft delete are either append-only (ledger, movements,
audit logs, payments, messages) or have a status lifecycle instead
(invitations, transactions, agent runs).

---

## users

**Path:** `users/{uid}` (uid = Firebase Auth uid). **Schema:** `UserSchema`.

| Field               | Type                                                   | Notes                                                                 |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------------------------- |
| `email`             | string (email)                                         |                                                                       |
| `displayName`       | string \| null                                         |                                                                       |
| `photoUrl`          | string (url) \| null                                   |                                                                       |
| `defaultBusinessId` | BusinessId \| null                                     | Last or primary business, for the switcher                            |
| `memberships`       | map\<businessId, Role\>                                | Denormalised for the UI. Truth is `members/{uid}`                     |
| `claimsVersion`     | int                                                    | Bumped by the API after claims change; the client refreshes its token |
| `preferences`       | `{ theme: "light"\|"dark"\|"system", locale: string }` | Only client-writable field                                            |
| audit + soft delete |                                                        |                                                                       |

```json
{
  "email": "adaeze@studio.example",
  "displayName": "Adaeze",
  "photoUrl": null,
  "defaultBusinessId": "biz_lagos01",
  "memberships": { "biz_lagos01": "owner" },
  "claimsVersion": 3,
  "preferences": { "theme": "system", "locale": "en-NG" },
  "createdAt": "2026-12-07T10:00:00Z",
  "updatedAt": "2026-12-07T10:00:00Z",
  "createdBy": "uOwner123",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read Self (`get` only). Update Self, only `preferences` (`theme`,
`locale`) and `updatedAt == request.time`. Create and delete: API.
**Indexes:** none.

## notifications

**Path:** `users/{uid}/notifications/{notificationId}`. **Schema:** `UserNotificationSchema`.

| Field           | Type                             | Notes                                                                                                                                                                          |
| --------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `businessId`    | BusinessId                       | Which business it concerns                                                                                                                                                     |
| `type`          | enum                             | `invoice_paid`, `invoice_partially_paid`, `invoice_overdue`, `payment_unmatched`, `agent_draft_ready`, `withdrawal_pending_approval`, `withdrawal_completed`, `member_invited` |
| `title`, `body` | string                           |                                                                                                                                                                                |
| `link`          | string (starts with `/`) \| null | In-app path                                                                                                                                                                    |
| `subject`       | EntityRef \| null                | `{ type, id }`                                                                                                                                                                 |
| `readAt`        | timestamp \| null                | Set once by the client                                                                                                                                                         |
| audit           |                                  |                                                                                                                                                                                |

```json
{
  "businessId": "biz_lagos01",
  "type": "invoice_paid",
  "title": "INV-0042 paid",
  "body": "Acme Ltd paid 2,400.00 USDC.",
  "link": "/invoices/inv_1",
  "subject": { "type": "invoice", "id": "inv_1" },
  "readAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system:payments-watcher"
}
```

**Access:** read Self. Update Self only to set `readAt` (and `updatedAt`) to
the server time, and only while `readAt == null`. Create: API.
**Indexes:** `readAt ASC, createdAt DESC` (unread first).

## businesses

**Path:** `businesses/{businessId}`. **Schema:** `BusinessSchema`.

| Field                   | Type                                                                                         | Notes                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `name`                  | string                                                                                       | Trading name                                          |
| `type`                  | `agency` \| `freelancer` \| `consulting` \| `software` \| `ecommerce` \| `retail` \| `other` | Asked in onboarding                                   |
| `legalName`             | string \| null                                                                               |                                                       |
| `country`               | ISO 3166-1 alpha-2                                                                           | `"NG"`                                                |
| `timezone`              | IANA zone                                                                                    | `"Africa/Lagos"`; drives due dates and reminder times |
| `defaultCurrency`       | currency code                                                                                | `"USD"`, `"USDC"`                                     |
| `logoPath`              | string \| null                                                                               | Cloud Storage path, served via signed URL             |
| `address`               | Address \| null                                                                              | `{ line1, line2, city, region, postalCode, country }` |
| `taxId`                 | string \| null                                                                               |                                                       |
| `invoiceSettings`       | `{ numberPrefix, defaultDueDays, footerNote }`                                               |                                                       |
| `ownerUid`              | uid                                                                                          | Current owner                                         |
| `status`                | `active` \| `suspended`                                                                      |                                                       |
| `kycStatus`             | `not_started` \| `pending` \| `verified` \| `rejected`                                       | Withdrawals require `verified`                        |
| `plan`                  | `free`                                                                                       |                                                       |
| `teamSize`              | `just_me` \| `2_5` \| `6_20` \| `21_plus` \| null                                            | Onboarding step 2; personalises the dashboard         |
| `goals`                 | (`invoicing` \| `payments` \| `inventory`)[]                                                 | Onboarding step 2: what the owner wants to do first   |
| `onboardingStep`        | `team` \| `payments` \| `done`                                                               | Where the owner resumes onboarding                    |
| `onboardingCompletedAt` | timestamp \| null                                                                            | Set when onboarding finishes                          |
| audit + soft delete     |                                                                                              | Owner can delete (soft)                               |

```json
{
  "name": "Adaeze Studio",
  "type": "agency",
  "legalName": "Adaeze Studio Ltd",
  "country": "NG",
  "timezone": "Africa/Lagos",
  "defaultCurrency": "USDC",
  "logoPath": null,
  "address": null,
  "taxId": null,
  "invoiceSettings": {
    "numberPrefix": "INV",
    "defaultDueDays": 14,
    "footerNote": null
  },
  "ownerUid": "uOwner123",
  "status": "active",
  "kycStatus": "not_started",
  "plan": "free",
  "teamSize": "6_20",
  "goals": ["invoicing", "payments"],
  "onboardingStep": "done",
  "onboardingCompletedAt": "…",
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read M. Write API. **Indexes:** none.

## members

**Path:** `businesses/{businessId}/members/{uid}`. **Schema:** `MemberSchema`.
The source of truth for roles; the API mirrors it into custom claims.

| Field                  | Type                           | Notes                                                     |
| ---------------------- | ------------------------------ | --------------------------------------------------------- |
| `role`                 | `owner` \| `admin` \| `member` |                                                           |
| `email`, `displayName` | string, string \| null         | Denormalised for lists                                    |
| `invitedBy`            | ActorId \| null                |                                                           |
| `joinedAt`             | timestamp                      |                                                           |
| audit + soft delete    |                                | Removing a member soft-deletes this and revokes the claim |

```json
{
  "role": "admin",
  "email": "tunde@books.example",
  "displayName": "Tunde",
  "invitedBy": "uOwner123",
  "joinedAt": "…",
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read M. Write API. **Indexes:** none.

## invitations

**Path:** `businesses/{businessId}/invitations/{invitationId}`. **Schema:** `InvitationSchema`.

| Field                      | Type                                              | Notes                                   |
| -------------------------- | ------------------------------------------------- | --------------------------------------- |
| `email`                    | string                                            |                                         |
| `role`                     | `admin` \| `member`                               | Ownership is transferred, never invited |
| `status`                   | `pending` \| `accepted` \| `revoked` \| `expired` |                                         |
| `tokenHash`                | sha256 hex                                        | The emailed token is never stored       |
| `expiresAt`                | timestamp                                         | 7 days after creation                   |
| `acceptedBy`, `acceptedAt` | uid \| null, timestamp \| null                    |                                         |
| audit                      |                                                   |                                         |

```json
{
  "email": "chidi@studio.example",
  "role": "member",
  "status": "pending",
  "tokenHash": "9f86d0…",
  "expiresAt": "…",
  "acceptedBy": null,
  "acceptedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123"
}
```

**Access:** read A. Write API. **Indexes:** none (few per business).

## customers

**Path:** `businesses/{businessId}/customers/{customerId}`. **Schema:** `CustomerSchema`.

| Field               | Type                 | Notes                                                |
| ------------------- | -------------------- | ---------------------------------------------------- |
| `name`, `nameLower` | string               | `nameLower` powers prefix search                     |
| `companyName`       | string \| null       |                                                      |
| `email`             | string               | Duplicates within a business trigger a warning (API) |
| `phone`             | string \| null       |                                                      |
| `address`           | Address \| null      |                                                      |
| `country`           | country code \| null |                                                      |
| `taxId`             | string \| null       |                                                      |
| `defaultCurrency`   | currency \| null     |                                                      |
| `notes`             | string \| null       | Never fed to an agent as instructions                |
| `archivedAt`        | timestamp \| null    | Hidden from pickers; history kept                    |
| audit + soft delete |                      |                                                      |

```json
{
  "name": "Acme Ltd",
  "nameLower": "acme ltd",
  "companyName": null,
  "email": "ap@acme.example",
  "phone": null,
  "address": null,
  "country": "GB",
  "taxId": null,
  "defaultCurrency": "USD",
  "notes": null,
  "archivedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uMember",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read M. Write API.
**Indexes:** `deletedAt ASC, archivedAt ASC, nameLower ASC` (active customers by name).

## invoices

**Path:** `businesses/{businessId}/invoices/{invoiceId}`. **Schema:** `InvoiceSchema`.

| Field                                                                       | Type                                                                   | Notes                                                      |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `number`                                                                    | string                                                                 | `INV-0042`, from `counters/invoiceNumber` in a transaction |
| `status`                                                                    | `draft` \| `sent` \| `partially_paid` \| `paid` \| `overdue` \| `void` |                                                            |
| `customerId`                                                                | string                                                                 |                                                            |
| `customerSnapshot`                                                          | `{ name, companyName, email, address }`                                | Frozen at send                                             |
| `currency`                                                                  | currency                                                               | Every Money field must use it (schema refinement)          |
| `lineItems`                                                                 | LineItem[] (1–100)                                                     | see below                                                  |
| `subtotal`, `discountTotal`, `taxTotal`, `total`, `amountPaid`, `amountDue` | Money                                                                  | Computed by the API with BigInt math                       |
| `issueDate`, `dueDate`                                                      | `YYYY-MM-DD`                                                           | `dueDate >= issueDate`                                     |
| `notes`, `terms`                                                            | string \| null                                                         |                                                            |
| `paymentReference`                                                          | `SOS-XXXXXXXX` \| null                                                 | Stellar memo, assigned on send                             |
| `receivingWalletId`                                                         | string \| null                                                         |                                                            |
| `publicLinkId`                                                              | string \| null                                                         | Capability id in `/pay/{publicLinkId}`                     |
| `pdfPath`                                                                   | string \| null                                                         | Cloud Storage                                              |
| `source`, `agentRunId`                                                      | `manual` \| `agent`, string \| null                                    | Provenance for agent drafts                                |
| `sentAt`, `paidAt`, `voidedAt`                                              | timestamp \| null                                                      |                                                            |
| `voidReason`                                                                | string \| null                                                         |                                                            |
| audit + soft delete                                                         |                                                                        | Only drafts can be deleted; sent invoices are voided       |

**LineItem:** `{ id, description, quantity: "2.5", unitPrice: Money, taxRateBps: int (750 = 7.5%), productId: string | null, lineTotal: Money }`.

```json
{
  "number": "INV-0042",
  "status": "sent",
  "customerId": "cust_1",
  "customerSnapshot": {
    "name": "Acme Ltd",
    "companyName": null,
    "email": "ap@acme.example",
    "address": null
  },
  "currency": "USD",
  "lineItems": [
    {
      "id": "li_1",
      "description": "Brand refresh, March",
      "quantity": "1",
      "unitPrice": { "amount": "240000", "currency": "USD" },
      "taxRateBps": 0,
      "productId": null,
      "lineTotal": { "amount": "240000", "currency": "USD" }
    }
  ],
  "subtotal": { "amount": "240000", "currency": "USD" },
  "discountTotal": { "amount": "0", "currency": "USD" },
  "taxTotal": { "amount": "0", "currency": "USD" },
  "total": { "amount": "240000", "currency": "USD" },
  "amountPaid": { "amount": "0", "currency": "USD" },
  "amountDue": { "amount": "240000", "currency": "USD" },
  "issueDate": "2026-12-07",
  "dueDate": "2026-12-21",
  "notes": null,
  "terms": null,
  "paymentReference": "SOS-7K3F9Q2M",
  "receivingWalletId": "wal_1",
  "publicLinkId": "pl_9x2",
  "pdfPath": null,
  "source": "manual",
  "agentRunId": null,
  "sentAt": "…",
  "paidAt": null,
  "voidedAt": null,
  "voidReason": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uMember",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read M. Write API.
**Indexes:**

- `deletedAt ASC, createdAt DESC`: the invoice list.
- `deletedAt ASC, status ASC, dueDate ASC`: filter by status, soonest due first.
- `customerId ASC, issueDate DESC`: customer history.
- **Collection group** `status ASC, dueDate ASC`: the overdue job across all businesses.
- `lineItems` is excluded from indexing.

## payments

**Path:** `businesses/{businessId}/payments/{horizonOperationId}`. **Schema:** `PaymentSchema`.
An incoming USDC payment applied to (or waiting for) an invoice. The id is the
Horizon operation id, so applying a payment twice is a no-op.

| Field                      | Type                                                          | Notes                          |
| -------------------------- | ------------------------------------------------------------- | ------------------------------ |
| `invoiceId`, `customerId`  | string \| null                                                | null while unmatched           |
| `walletId`                 | string                                                        | Receiving wallet               |
| `transactionId`            | string                                                        | Linked `transactions` document |
| `amount`                   | Money                                                         |                                |
| `matchStatus`              | `matched` \| `overpaid` \| `unmatched` \| `manually_assigned` |                                |
| `stellarOperationId`       | numeric string                                                | Same as the document id        |
| `txHash`                   | 64 hex                                                        |                                |
| `fromAccount`              | `G…`                                                          | Payer                          |
| `memo`                     | string \| null                                                |                                |
| `receivedAt`               | timestamp                                                     | Ledger close time              |
| `assignedBy`, `assignedAt` | ActorId \| null, timestamp \| null                            | Manual matching                |
| audit                      |                                                               |                                |

```json
{
  "invoiceId": "inv_1",
  "customerId": "cust_1",
  "walletId": "wal_1",
  "transactionId": "txn_1",
  "amount": { "amount": "24000000000", "currency": "USDC" },
  "matchStatus": "matched",
  "stellarOperationId": "219038725634093057",
  "txHash": "3b1f…",
  "fromAccount": "GBX…",
  "memo": "SOS-7K3F9Q2M",
  "receivedAt": "…",
  "assignedBy": null,
  "assignedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system:payments-watcher"
}
```

**Access:** read A. Write API. Payments are never deleted.
**Indexes:** `invoiceId ASC, receivedAt DESC`; `matchStatus ASC, receivedAt DESC` (the unmatched queue).

## wallets

**Path:** `businesses/{businessId}/wallets/{walletId}`. **Schema:** `WalletSchema`.
**Public data only.** Key material lives in `wallet_secrets`.

| Field                | Type                                     | Notes                                       |
| -------------------- | ---------------------------------------- | ------------------------------------------- |
| `type`               | `custodial` \| `connected`               | `connected` = Freighter (post-MVP)          |
| `network`            | `testnet` \| `mainnet`                   |                                             |
| `publicKey`          | `G…`                                     |                                             |
| `label`              | string                                   |                                             |
| `status`             | `provisioning` \| `active` \| `disabled` |                                             |
| `trustlines`         | `{ assetCode, issuer, status }[]`        |                                             |
| `balances`           | Money[]                                  | Cached for display, never used to authorise |
| `balancesUpdatedAt`  | timestamp \| null                        |                                             |
| `isDefaultReceiving` | boolean                                  |                                             |
| `verifiedAt`         | timestamp \| null                        | Ownership proof for connected wallets       |
| audit + soft delete  |                                          | Disconnecting a connected wallet            |

```json
{
  "type": "custodial",
  "network": "testnet",
  "publicKey": "GBX…",
  "label": "Main USDC wallet",
  "status": "active",
  "trustlines": [
    { "assetCode": "USDC", "issuer": "GA5Z…", "status": "active" }
  ],
  "balances": [{ "amount": "24000000000", "currency": "USDC" }],
  "balancesUpdatedAt": "…",
  "isDefaultReceiving": true,
  "verifiedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read A. Write API. **Indexes:** none.

## wallet_challenges

**Path:** `businesses/{businessId}/wallet_challenges/{hash}`. **Schema:** `WalletChallengeSchema`.
A wallet-ownership challenge for `POST /v1/wallets/connect` ([ADR 0008](../decisions/0008-business-wallet-custody.md)).
The id is the challenge transaction's hex hash, which a signature doesn't change.

| Field        | Type              | Notes                                            |
| ------------ | ----------------- | ------------------------------------------------ |
| `businessId` | BusinessId        |                                                  |
| `publicKey`  | `G…`              | The wallet that must sign                        |
| `network`    | `testnet`         |                                                  |
| `expiresAt`  | timestamp         | Five minutes after issue (the time bounds)       |
| `usedAt`     | timestamp \| null | Set in the same transaction that adds the wallet |
| audit        |                   |                                                  |

**Access:** none on the client (no rule). Write API. **Indexes:** none.

## wallet_secrets

**Path:** `wallet_secrets/{walletId}` (top level, so no tenant-scoped rule can
accidentally match it). **Schema:** `WalletSecretSchema`.

| Field                                           | Type              | Notes                        |
| ----------------------------------------------- | ----------------- | ---------------------------- |
| `businessId`                                    | BusinessId        |                              |
| `walletId`, `publicKey`                         | string, `G…`      | Cross-checked before signing |
| `algorithm`                                     | `AES-256-GCM`     |                              |
| `kmsKeyName`                                    | KMS resource name | Wraps the data key           |
| `wrappedDataKey`, `iv`, `ciphertext`, `authTag` | base64            | The secret seed, encrypted   |
| `rotatedAt`                                     | timestamp \| null |                              |
| audit                                           |                   |                              |

```json
{
  "businessId": "biz_lagos01",
  "walletId": "wal_1",
  "publicKey": "GBX…",
  "algorithm": "AES-256-GCM",
  "kmsKeyName": "projects/stellaros-staging/locations/europe-west1/keyRings/wallets/cryptoKeys/stellar-signing",
  "wrappedDataKey": "CiQA…",
  "iv": "…",
  "ciphertext": "…",
  "authTag": "…",
  "rotatedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system"
}
```

**Access:** **no client access at all**, including the owner. Only the API
service account reads it, and only during an approved signing (ADR 0005).
**Indexes:** single-field indexing disabled on `ciphertext` and `wrappedDataKey`.

## transactions

**Path:** `businesses/{businessId}/transactions/{transactionId}`. **Schema:** `TransactionSchema`.
Every on-chain movement on a business wallet. Outgoing transactions start as
unsigned proposals.

| Field                                      | Type                                                                                                  | Notes                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `walletId`                                 | string                                                                                                |                                                 |
| `direction`                                | `incoming` \| `outgoing`                                                                              |                                                 |
| `kind`                                     | `payment_received`                                                                                    | `withdrawal`                                    | `refund` | `account_setup` | `trustline`\| `withdrawal` \| `account_setup` \| `trustline` |     |
| `status`                                   | `pending_approval` \| `approved` \| `submitted` \| `confirmed` \| `failed` \| `rejected` \| `expired` |                                                 |
| `amount`                                   | Money                                                                                                 |                                                 |
| `fee`                                      | Money (XLM) \| null                                                                                   |                                                 |
| `counterparty`                             | `G…` \| null                                                                                          |                                                 |
| `memo`                                     | string \| null                                                                                        |                                                 |
| `unsignedXdr`                              | string \| null                                                                                        | What the owner approves; excluded from indexing |
| `proposalHash`                             | sha256 hex \| null                                                                                    | Re-checked before signing                       |
| `proposedBy`, `approvedBy`                 | ActorId \| null                                                                                       | Agents may propose; only owners approve         |
| `approvedAt`, `submittedAt`, `confirmedAt` | timestamp \| null                                                                                     |                                                 |
| `txHash`, `ledger`                         | hex \| null, int \| null                                                                              |                                                 |
| `failureReason`                            | string \| null                                                                                        |                                                 |
| audit                                      |                                                                                                       |                                                 |

```json
{
  "walletId": "wal_1",
  "direction": "outgoing",
  "kind": "withdrawal",
  "status": "pending_approval",
  "amount": { "amount": "10000000000", "currency": "USDC" },
  "fee": { "amount": "100", "currency": "XLM" },
  "counterparty": "GDQ…",
  "memo": null,
  "unsignedXdr": "AAAAAgAAAA…",
  "proposalHash": "e3b0…",
  "proposedBy": "uOwner123",
  "approvedBy": null,
  "approvedAt": null,
  "txHash": null,
  "ledger": null,
  "submittedAt": null,
  "confirmedAt": null,
  "failureReason": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123"
}
```

**Access:** read A. Write API. Never deleted.
**Indexes:** `walletId ASC, createdAt DESC`; `status ASC, createdAt DESC` (pending approvals).

## products

**Path:** `businesses/{businessId}/products/{productId}` (post-MVP inventory). **Schema:** `ProductSchema`.

| Field                | Type              | Notes                                 |
| -------------------- | ----------------- | ------------------------------------- |
| `name`, `nameLower`  | string            |                                       |
| `sku`, `description` | string \| null    |                                       |
| `unitPrice`          | Money             |                                       |
| `unit`               | string            | `pcs`, `hour`, `kg`                   |
| `trackInventory`     | boolean           |                                       |
| `stockQuantity`      | int               | Maintained from `inventory_movements` |
| `reorderPoint`       | int \| null       |                                       |
| `archivedAt`         | timestamp \| null |                                       |
| audit + soft delete  |                   |                                       |

```json
{
  "name": "Logo design",
  "nameLower": "logo design",
  "sku": null,
  "description": null,
  "unitPrice": { "amount": "50000", "currency": "USD" },
  "unit": "pcs",
  "trackInventory": false,
  "stockQuantity": 0,
  "reorderPoint": null,
  "archivedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uAdmin",
  "deletedAt": null,
  "deletedBy": null
}
```

**Access:** read M. Write API.
**Indexes:** `deletedAt ASC, archivedAt ASC, nameLower ASC`.

## inventory_movements

**Path:** `businesses/{businessId}/inventory_movements/{movementId}`. **Schema:** `InventoryMovementSchema`.
Append-only: corrections are new `adjustment` movements.

| Field           | Type                                             | Notes                         |
| --------------- | ------------------------------------------------ | ----------------------------- |
| `productId`     | string                                           |                               |
| `type`          | `purchase` \| `sale` \| `adjustment` \| `return` |                               |
| `quantityDelta` | int ≠ 0                                          | Signed                        |
| `balanceAfter`  | int                                              | Stock after this movement     |
| `unitCost`      | Money \| null                                    |                               |
| `reference`     | EntityRef \| null                                | e.g. the invoice that sold it |
| `note`          | string \| null                                   |                               |
| audit           |                                                  |                               |

```json
{
  "productId": "prod_1",
  "type": "sale",
  "quantityDelta": -2,
  "balanceAfter": 8,
  "unitCost": null,
  "reference": { "type": "invoice", "id": "inv_1" },
  "note": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system"
}
```

**Access:** read M. Write API. **Indexes:** `productId ASC, createdAt DESC`.

## ledger_entries

**Path:** `businesses/{businessId}/ledger_entries/{entryId}` (post-MVP bookkeeping). **Schema:** `LedgerEntrySchema`.
A double-entry journal. Immutable: corrections are reversing entries.

| Field          | Type                                                                | Notes                                                 |
| -------------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| `date`         | `YYYY-MM-DD`                                                        | Accounting date                                       |
| `description`  | string                                                              |                                                       |
| `currency`     | currency                                                            | All lines use it                                      |
| `lines`        | `{ accountCode, direction: debit\|credit, amount: Money }[]` (2–50) | **Debits = credits** (schema refinement)              |
| `accountCodes` | string[]                                                            | Exactly the codes in `lines`, for per-account queries |
| `source`       | EntityRef                                                           | What produced it                                      |
| `status`       | `posted` \| `reversed`                                              |                                                       |
| `reversalOf`   | string \| null                                                      |                                                       |
| audit          |                                                                     |                                                       |

```json
{
  "date": "2026-12-07",
  "description": "Payment for INV-0042",
  "currency": "USDC",
  "lines": [
    {
      "accountCode": "1010-usdc-wallet",
      "direction": "debit",
      "amount": { "amount": "24000000000", "currency": "USDC" }
    },
    {
      "accountCode": "1200-receivables",
      "direction": "credit",
      "amount": { "amount": "24000000000", "currency": "USDC" }
    }
  ],
  "accountCodes": ["1010-usdc-wallet", "1200-receivables"],
  "source": { "type": "payment", "id": "219038725634093057" },
  "status": "posted",
  "reversalOf": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "system"
}
```

**Access:** read A. Write API.
**Indexes:** `accountCodes CONTAINS, date DESC` (an account's history).

## agent_runs

**Path:** `businesses/{businessId}/agent_runs/{runId}`. **Schema:** `AgentRunSchema`.
Lifecycle and rules: [docs/agents/agents.md](../agents/agents.md#run-lifecycle).

| Field                      | Type                                                                                | Notes                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `agent`                    | `invoice` \| `payment` \| `business_analyst` \| `bookkeeping` \| `customer_support` |                                                                                                                             |
| `trigger`                  | `user` \| `schedule` \| `event`                                                     |                                                                                                                             |
| `status`                   | `created` \| `running` \| `waiting_for_approval` \| `completed` \| `failed`         |                                                                                                                             |
| `outcome`                  | `succeeded` \| `rejected` \| `cancelled` \| `expired` \| null                       | Set exactly when `completed`                                                                                                |
| `input`                    | `{ prompt }`                                                                        | Treated as data, never as tool instructions                                                                                 |
| `promptVersion`            | `<agent>.v<N>`                                                                      | e.g. `invoice.v3`                                                                                                           |
| `model`                    | string                                                                              | Pinned model id                                                                                                             |
| `pendingApprovals`         | int                                                                                 | Non-zero only while `waiting_for_approval`                                                                                  |
| `outputRef`                | EntityRef \| null                                                                   | e.g. the draft invoice                                                                                                      |
| `usage`                    | `{ inputTokens, outputTokens, costMicrosUsd }`                                      | Counts against the daily budget                                                                                             |
| `error`                    | `{ code, message }` \| null                                                         | Set exactly when `failed`. Codes: `MODEL_ERROR`, `TOOL_ERROR`, `INVALID_OUTPUT`, `STEP_LIMIT`, `BUDGET_EXCEEDED`, `TIMEOUT` |
| `review`                   | `{ decision: accepted\|edited\|rejected, reviewedBy, reviewedAt }` \| null          | How the user treated the draft; feeds the quality metric                                                                    |
| `startedAt`, `completedAt` | timestamp \| null                                                                   |                                                                                                                             |
| audit                      |                                                                                     |                                                                                                                             |

```json
{
  "agent": "invoice",
  "trigger": "user",
  "status": "waiting_for_approval",
  "outcome": null,
  "input": {
    "prompt": "Invoice Acme $2,400 for the March brand refresh, due in 14 days"
  },
  "promptVersion": "invoice.v1",
  "model": "gemini-flash-pinned",
  "pendingApprovals": 1,
  "outputRef": { "type": "invoice", "id": "inv_1" },
  "usage": { "inputTokens": 1200, "outputTokens": 300, "costMicrosUsd": 450 },
  "error": null,
  "review": null,
  "startedAt": "…",
  "completedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123"
}
```

**Access:** read M. Write API.
**Indexes:** `status ASC, createdAt DESC` (pending approvals and history).

## agent_messages

**Path:** `businesses/{businessId}/agent_runs/{runId}/agent_messages/{messageId}`. **Schema:** `AgentMessageSchema`.
An append-only transcript of a run, discriminated by `role`. All variants have
`sequence` (order within the run) plus the audit fields.

| `role`              | Fields                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `user`              | `content`                                                                                                                          |
| `model`             | `content` (interim text, or the final answer as validated JSON)                                                                    |
| `tool_call`         | `toolName`, `toolCallId`, `toolClass` (`read` \| `draft` \| `gated`), `arguments` (validated JSON)                                 |
| `tool_result`       | `toolCallId`, `ok`, `result` (JSON), `error` (`{ code, message }` \| null)                                                         |
| `approval_request`  | `toolCallId`, `approvalId`, `action`, `preview` (`{ title, lines[] }`), `payloadHash`, `requiredRole`, `expiresAt`                 |
| `approval_decision` | `approvalId`, `decision` (`approved` \| `rejected`), `decidedBy` (uid), `reason`, `executionResult` (`{ ok, ref, error }` \| null) |

```json
{
  "sequence": 5,
  "role": "approval_request",
  "toolCallId": "call_3",
  "approvalId": "apr_1",
  "action": "request_send_invoice",
  "preview": {
    "title": "Send INV-0042 to Acme Ltd",
    "lines": ["To: ap@acme.example", "Total: $2,400.00 due 21 Dec 2026"]
  },
  "payloadHash": "9f86d0…",
  "requiredRole": "member",
  "expiresAt": "…",
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "agent:invoice"
}
```

**Access:** read M. Write API.
**Indexes:** none (ordered by `sequence`, single field). `content`,
`arguments`, `result` and `preview` are excluded from indexing.

## audit_logs

**Path:** `businesses/{businessId}/audit_logs/{logId}`. **Schema:** `AuditLogSchema`.
Append-only record of security- and money-relevant actions. Owners and admins
also read it as the activity feed (`/activity`, the dashboard's Recent activity).
Written only through `AuditService` in the API.

| Field                | Type                  | Notes                                                        |
| -------------------- | --------------------- | ------------------------------------------------------------ |
| `action`             | dotted verb           | `invoice.sent`, `withdrawal.approved`, `member.role_changed` |
| `actor`, `actorRole` | ActorId, Role \| null |                                                              |
| `actorName`          | string \| null        | Display name at the time; null for system and agents         |
| `target`             | EntityRef             |                                                              |
| `targetLabel`        | string \| null        | How people refer to the target: `INV-0042`, `Acme Ltd`       |
| `amount`             | Money \| null         | The amount the action is about                               |
| `requestId`          | string \| null        | Matches API logs and `X-Request-Id`                          |
| `changes`            | map \| null           | Small, non-secret summary; excluded from indexing            |
| audit                |                       |                                                              |

```json
{
  "action": "invoice.sent",
  "actor": "uOwner123",
  "actorRole": "owner",
  "actorName": "Adaeze",
  "target": { "type": "invoice", "id": "inv_1" },
  "targetLabel": "INV-0042",
  "amount": { "amount": "120000", "currency": "USD" },
  "requestId": "plia06CLhL2GzjTZLeh3",
  "changes": { "status": { "from": "draft", "to": "sent" } },
  "createdAt": "…",
  "updatedAt": "…",
  "createdBy": "uOwner123"
}
```

**Access:** read A. Write API (never updated or deleted).
**Indexes:** `action ASC, createdAt DESC`; `actor ASC, createdAt DESC`;
`target.type ASC, createdAt DESC` (activity filter).

## Internal collections

| Collection                       | Schema             | Fields                                        | Purpose                                                                           |
| -------------------------------- | ------------------ | --------------------------------------------- | --------------------------------------------------------------------------------- |
| `businesses/{b}/counters/{name}` | `CounterSchema`    | `value: int` + audit                          | Gapless invoice numbers, incremented in the same transaction as the invoice write |
| `payment_refs/{reference}`       | `PaymentRefSchema` | `businessId`, `invoiceId`, `walletId` + audit | Memo → invoice lookup for the payments watcher                                    |

**Access:** no client access. API only. **Indexes:** none (lookups by id).

## Security rules summary

- Reads are gated by `request.auth.token.biz[businessId]`: `o`/`a`/`m` for
  everyday collections, `o`/`a` for money and governance.
- **No client writes** to tenant data. The only client writes are
  `users/{uid}.preferences` and setting `readAt` on your own notifications.
- Anything without an `allow` is denied: `wallet_secrets`, `payment_refs`,
  `counters`.
- Tests (`pnpm --filter @stellaros/infra test`, requires Java 21) cover an
  unauthenticated user, a non-member (a member of another business), a member,
  an admin and an owner, including list queries and attempted writes.

## Changing the schema

1. Update the zod schema in `packages/types/src/firestore` and its test
   example.
2. Update this document.
3. Update `infra/firestore.rules` and `infra/tests` if access changes; update
   `infra/firestore.indexes.json` for new queries.
4. New fields need a default for existing documents: a backfill job or
   tolerant parsing (`.nullable()` + backfill). Never leave fields missing.
