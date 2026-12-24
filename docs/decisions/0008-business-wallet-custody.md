# 0008. Offer managed (custodial) and connected (non-custodial) business wallets

- **Status:** Accepted
- **Date:** 2026-12-24
- **Builds on:** [ADR 0005](0005-stellar-key-custody.md) (key custody with KMS
  and human approval), which stays in force.

## Context

The demo path ends with a customer paying an invoice in USDC, so every business
needs a Stellar account that can receive USDC. Most owners have never held a
crypto wallet and should not have to. Some already use Freighter and would
rather StellarOS never hold their keys.

ADR 0005 chose server-side custody and deferred user-connected wallets to after
the MVP. This ADR records how custody is actually implemented, adds connected
wallets now, and states the risks of holding keys plainly.

## Decision

A business can have **one managed wallet** and **up to five connected
wallets**. Only owners can list, create or connect wallets (`@Roles("owner")`;
the POSTs are also `@Sensitive()`, so revoked tokens and stale role claims are
rejected). Testnet only until the hackathon scope ends.

### A. Managed wallet (custodial)

1. **Generation.** `POST /v1/wallets` generates an ed25519 keypair in the API.
   Our code only ever handles the raw 32-byte seed as a `Buffer`, never as an
   `S…` string, so it can be zeroed.
2. **Envelope encryption.** Each seed is encrypted locally with a fresh random
   256-bit data key (AES-256-GCM, 96-bit IV). Only the data key goes to Cloud
   KMS, where the `stellar-signing` key wraps it. Both the GCM additional data
   and the KMS additional authenticated data are
   `stellaros:wallet:{businessId}:{walletId}`, so a ciphertext copied to another
   wallet or business fails to decrypt. The plaintext data key is zeroed as soon
   as it is wrapped.
3. **Storage.** The ciphertext, IV, auth tag, wrapped data key and KMS key name
   go in `wallet_secrets/{walletId}`. That is a top-level collection with no
   Firestore rule, so every client is denied, owners included (tested in
   `infra/tests`). The public key and metadata go in
   `businesses/{b}/wallets/{walletId}` (`WalletSchema`, public data only).
4. **Decryption only in the signing service.** `SigningService` is the only
   code that decrypts, and `WalletsModule` doesn't export it. It decrypts into
   a `Buffer` for one signature and zeroes the seed and data key in `finally`,
   whether signing succeeds or fails. It refuses a secret whose `businessId`
   doesn't match the caller's, and it checks that the decrypted key matches the
   wallet's public key before trusting it. Failures surface as a generic
   `Signing failed` with no `cause`, because crypto and SDK errors can quote
   their input. The seed is never logged, returned, thrown or stored in
   plaintext.
5. **Provisioning (testnet).** Friendbot funds the account. The API then builds
   the USDC trustline transaction, `SigningService` signs it and the API
   submits it. The owner's request is the human approval for this one
   transaction (ADR 0005, point 3). Provisioning runs during the request
   (about 5–10 s) and returns `201` with an `active` wallet. If it fails, the
   wallet stays `provisioning`, the API returns
   `502 WALLET_PROVISIONING_FAILED`, and the next `POST` reuses the stored key
   and finishes only the steps still missing.

### B. Connected wallet (non-custodial)

1. `POST /v1/wallets/connect/challenge { publicKey }` returns a SEP-10 style
   challenge: a transaction from the owner's account with sequence number 0
   (so the network always rejects it), one `manage_data` operation holding a
   48-byte random nonce, and five-minute time bounds.
2. Unlike SEP-10, the challenge has no server signature, so there is no signing
   key to hold. Instead the API stores the challenge's transaction hash in
   `businesses/{b}/wallet_challenges/{hash}` (API-only, no rule) and accepts only
   that exact transaction. A signature doesn't change a transaction's hash.
3. The web app connects Freighter through the Stellar Wallets Kit and has the
   owner sign the challenge with the passphrase the API returned. Only the kit's
   Freighter module is loaded, on demand.
4. `POST /v1/wallets/connect { signedChallengeXdr }` checks the hash against a
   challenge issued to this business, the time bounds, and an ed25519 signature
   by that public key. In one transaction it marks the challenge used and
   stores the wallet with `verifiedAt`. StellarOS stores the public key only.

### Changes from earlier documents

- Testnet reserves come from Friendbot. The planned platform sponsor account
  (system architecture §5) is still needed before mainnet.
- `POST /v1/wallets` is synchronous (`201`) instead of async (`202`), because
  there is no job runner yet.
- Connected wallets ship now instead of after the MVP, and `GET /v1/wallets`
  is owner-only instead of owner and admin.
- The connect endpoint is `POST /v1/wallets/connect`, not `/connect/verify`.

## Risks of custodial keys

Holding keys is the riskiest thing StellarOS does. Encryption limits who can
use a key, but it doesn't make custody safe. These risks are accepted for
testnet and must each have an answer before mainnet:

- **A compromised API can sign for every managed wallet.** The API service
  account can decrypt every data key, by design. Remote code execution in the
  API, a malicious dependency, or a stolen service-account identity could
  decrypt and sign for all businesses at once. Cloud Audit Logs record every
  decrypt, which helps detection but prevents nothing.
- **Plaintext in memory can't be fully wiped.** We zero our own buffers, but
  the Stellar SDK's `Keypair` keeps the seed and derived key material in its
  own state, and JavaScript gives no way to erase that before garbage
  collection. Heap dumps,
  core dumps or a debugger attached to production would expose keys.
  Production must disable heap and core dumps and never attach a debugger.
- **Supply chain.** `@stellar/stellar-sdk` and its crypto dependencies run in
  the same process as the decrypted seed. Every upgrade of those packages
  touches key handling.
- **One KMS key holds everything.** Destroying or losing access to
  `stellar-signing` (or its key ring or project) makes every managed wallet's
  funds unrecoverable, because the keys only exist wrapped by it. KMS key
  material can't be exported for backup. Key rotation must leave old versions
  enabled, and we have no re-wrapping job yet (`rotatedAt` is a placeholder).
- **Availability.** A KMS outage or permission mistake blocks all signing:
  provisioning now, withdrawals later.
- **Regulation and liability.** Holding keys to business funds can make
  StellarOS a custodian (a VASP or money transmitter) in some jurisdictions.
  This needs legal review, insurance and incident runbooks before mainnet
  (ADR 0005, Consequences).
- **Concentration.** Every business's keys sit behind the same service account.
  One breach is everyone's breach.

Planned reductions, in order: move to Cloud KMS native ed25519 signing
(`EC_SIGN_ED25519`) so the seed never leaves KMS at all, which removes the
memory and supply-chain risks for managed keys; add per-wallet withdrawal limits
and the payout-address cool-off; then multisig with a platform co-signer for
large amounts.

## Consequences

- Owners with no crypto experience get a working USDC wallet in one click.
  Owners who want self-custody can use their own wallet, and StellarOS never
  sees their key.
- A Firestore leak exposes only ciphertext and public keys. Decrypting needs
  the API's KMS identity, and every decrypt is audited.
- Tests in `services/api/src/modules/wallets/wallets.test.ts` start the real
  controller, validation pipe, error filter and pino logger at `trace` level.
  They check that no form of a generated secret (`S…`, hex, base64,
  base64url) appears in any response, log line or console output, including
  on failure paths. Planting a leak in a log line or a response makes them
  fail.
- The managed flow needs real Cloud KMS. There is no KMS emulator, so local
  development needs Application Default Credentials for a project with the key
  ring from `scripts/gcp-setup.sh`. Connected wallets work offline against the
  emulators.
- The Wallets Kit brings in WalletConnect and a few native add-ons. Their
  install scripts are denied in `allowBuilds`, and the JS fallbacks are used.
  The kit calls Freighter "Varial" since its rebrand (`FREIGHTER_ID` is a
  deprecated alias) and talks to the extension through the official
  `@stellar/freighter-api`.

## Alternatives considered

- **KMS native ed25519 signing now:** the strongest option for managed keys,
  but its availability with HSM protection in our region is unconfirmed (system
  architecture §5). It's the first planned upgrade.
- **Third-party custody or MPC (Fireblocks and similar):** moves key risk to a
  specialist but adds cost, vendor lock-in and onboarding friction a hackathon
  can't absorb.
- **Full SEP-10 with a server signing key:** challenges could be verified
  without stored state, but that's one more secret to protect. Storing a hash
  for each single-use challenge is simpler.
- **SEP-53 message signing instead of a challenge transaction:** cleaner, but
  wallet support varies. Signing a transaction works in every Stellar wallet,
  and it can't move funds.
- **Plaintext keys in Secret Manager:** rejected in ADR 0005. Anyone who can
  read the secret gets the raw key.
