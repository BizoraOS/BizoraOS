# Architecture Decision Records

Short records of significant decisions: what we chose, why, and what it
costs. Read them before reopening a settled question. To change a decision,
write a new ADR that supersedes the old one; never rewrite history.

| ADR                                          | Decision                                                         | Status   |
| -------------------------------------------- | ---------------------------------------------------------------- | -------- |
| [0001](0001-monorepo-turborepo-pnpm.md)      | Turborepo + pnpm monorepo                                        | Accepted |
| [0002](0002-nestjs-api.md)                   | NestJS for the API                                               | Accepted |
| [0003](0003-firestore-multi-tenancy.md)      | Firestore, scoped by `businessId`                                | Accepted |
| [0004](0004-stellar-usdc-payments.md)        | USDC on Stellar for payments                                     | Accepted |
| [0005](0005-stellar-key-custody.md)          | Server-side key custody with KMS and human approval              | Accepted |
| [0006](0006-web-reads-firestore-directly.md) | Web reads Firestore directly; all writes via the API             | Accepted |
| [0007](0007-web-route-protection.md)         | Optimistic proxy redirect instead of session cookies             | Accepted |
| [0008](0008-testnet-wallet-master-key.md)    | Testnet-only env master key instead of Cloud KMS for wallet keys | Accepted |

Smaller choices made along the way are recorded in [AGENTS.md](../../AGENTS.md)
and in commit messages: TypeScript 6 until tooling supports 7, tsdown for
library builds, a zod validation pipe instead of class-validator,
`packages/ui` consumed as source, and radix-ui pinned to respect pnpm's
minimum release age.

## Template

```md
# NNNN. Title in the imperative ("Use X for Y")

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD

## Context

What forces are at play? What problem are we solving, under which constraints?

## Decision

What we decided, stated plainly.

## Consequences

What becomes easier, what becomes harder, and what we must now do or watch.

## Alternatives considered

The serious options we rejected, and why.
```
