# 0005. Keep Stellar signing keys server-side, encrypted with Cloud KMS, and require human approval to sign

- **Status:** Accepted (partly implemented: key generation and encryption in `services/api/src/modules/wallets`; approval-gated signing not yet. On testnet the KMS step may be replaced by [ADR 0008](0008-testnet-wallet-master-key.md))
- **Date:** 2026-12-06

## Context

To pay suppliers and refund customers on Stellar ([ADR 0004](0004-stellar-usdc-payments.md)),
someone must sign transactions with a business's secret key (`S…`). Whoever
holds that key can move all of the business's funds. Meanwhile, AI agents
will propose payments automatically. A compromised browser, a leaked key, a
prompt-injected agent or a buggy loop must not be able to drain an account.

## Decision

1. **Keys never leave the server.** Each business's Stellar secret key is
   generated in the API and stored only in encrypted form, using envelope
   encryption with a **Cloud KMS** key. The plaintext key exists only in API
   memory for the duration of one signing operation, and is never logged,
   returned or persisted.
2. **Least privilege.** Only the API's service account can call KMS decrypt
   on that key ring. Every decrypt is recorded in Cloud Audit Logs.
3. **Agents propose, humans approve.** AI agents may build an **unsigned**
   transaction and store it as a proposal. Nothing is signed until an
   authorised member of that business approves it in the UI.
4. **Approve exactly what was shown.** On approval, the API re-verifies the
   user, their membership in `businessId`, and that the proposal (amount,
   asset, destination, memo) is unchanged since it was displayed. Only then
   does it decrypt the key, sign and submit.
5. **Audit trail.** Every approval records who approved it, when, the
   transaction hash, the proposal and the `businessId`.
6. LLM output is untrusted input. Agent proposals are validated with zod and
   checked against business rules (known payees, limits) before they are even
   shown for approval.

## Consequences

- No browser, agent or prompt can move money alone. The worst an agent can
  do is create a proposal a human rejects.
- A database leak exposes only ciphertext. Decryption requires the API's
  identity in KMS, and every decrypt is audited.
- Cost: StellarOS becomes a custodian of signing keys, with the security,
  operational and regulatory responsibility that brings. This needs a security
  review, key rotation procedures, and incident runbooks before mainnet.
- Cost: every outgoing payment needs a human click, which is deliberate
  friction. Rules like "auto-approve under $X to known payees" would require
  a new ADR.

## Alternatives considered

- **Non-custodial (user wallets such as Freighter sign in the browser):** the
  strongest custody story, but small business owners must manage wallets and
  seed phrases, and agents cannot prepare signed-ready flows as smoothly. It
  may be offered later as an option for advanced users.
- **Store keys in Secret Manager in plaintext:** simpler, but every reader of
  the secret gets the raw key. KMS envelope encryption limits and audits use.
- **Multisig (business key + platform key):** a strong future upgrade,
  requiring two signatures for large payments. It adds UX and operational
  complexity we do not need on day one.
- **Let agents sign within limits:** rejected. Humans approve every payment
  (AGENTS.md).
