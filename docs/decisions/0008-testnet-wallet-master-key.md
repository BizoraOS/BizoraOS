# 0008. On testnet, allow an environment master key to wrap wallet keys instead of Cloud KMS

- **Status:** Accepted (testnet only; temporary)
- **Date:** 2026-12-27
- **Related:** [ADR 0005](0005-stellar-key-custody.md) (key custody)

## Context

ADR 0005 wraps each wallet's data key with Cloud KMS. Cloud KMS needs a Google
Cloud billing account, and for the Stellar Hacks: Full Orbit deadline the team
has no card Google accepts. Without a wrapping key, wallets managed by
StellarOS can't be created, and the demo path (receiving a USDC payment) has
no wallet to pay into. Testnet USDC has no value.

## Decision

1. `WalletKeyVault` (`services/api/src/modules/wallets`) keeps ADR 0005's
   envelope encryption: each secret seed is encrypted with its own random data
   key (AES-256-GCM).
2. When `WALLET_MASTER_KEY` (base64 of 32 random bytes) is set, the data key is
   wrapped with AES-256-GCM under that key instead of Cloud KMS. Otherwise
   Cloud KMS is used, as in ADR 0005.
3. Both layers bind `businessId/walletId` as additional authenticated data, so
   a ciphertext can't be moved to another tenant or wallet.
4. Each `wallet_secrets` document records `wrappedWith: "kms" | "env"`, so
   KMS-wrapped and env-wrapped keys can coexist and be migrated later.
5. **Testnet only.** The API refuses to start with `WALLET_MASTER_KEY` set when
   `STELLAR_NETWORK=mainnet`.
6. The master key is a secret: it lives only in the API host's secret settings,
   never in git, logs or `.env.example`.

## Consequences

- Wallets work without Google Cloud billing, so the demo can run on free hosts.
- Weaker than KMS: anyone who obtains the master key and a copy of
  `wallet_secrets` can decrypt every wallet. There is no per-decrypt audit log
  and no hardware protection. Acceptable only because testnet funds have no
  value.
- Before mainnet: remove the variable, re-wrap every `wrappedWith: "env"` data
  key with KMS (decrypt with the master key, encrypt with KMS, in the API), and
  delete this fallback.

## Alternatives considered

- **Connected wallets only (Freighter):** no server-held keys, but StellarOS
  could no longer set up a wallet for the owner, and withdrawals through a
  managed wallet would be dropped from the MVP.
- **Plaintext seeds in Firestore:** rejected; a database read would expose
  every key.
- **Get billing working and use KMS:** preferred, and the code still does this
  whenever `WALLET_MASTER_KEY` is unset.
