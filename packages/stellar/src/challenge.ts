import {
  Account,
  BASE_FEE,
  FeeBumpTransaction,
  Keypair,
  Operation,
  StrKey,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { StellarError } from "./errors.js";
import type { NetworkConfig } from "./network.js";

/** How long a wallet-ownership challenge stays valid. */
export const CHALLENGE_TTL_SECONDS = 300;

export interface OwnershipChallenge {
  /** Unsigned transaction XDR (base64) for the wallet to sign. */
  xdr: string;
  /** Hex hash of the transaction. Signing does not change it, so it identifies the challenge. */
  hash: string;
  expiresAt: Date;
}

/**
 * A SEP-10 style ownership challenge: a transaction from `publicKey` with sequence
 * number 0, so the network would always reject it, holding one manage_data operation
 * with a random nonce. Signing it proves control of the key without moving funds.
 * Unlike SEP-10 it carries no server signature: the server keeps the hash instead and
 * accepts only that exact transaction, once.
 */
export function buildOwnershipChallenge(options: {
  publicKey: string;
  /** Random, base64: 48 random bytes make 64 characters, the manage_data maximum. */
  nonce: string;
  /** Names the service in the operation, e.g. "stellaros.app". */
  homeDomain: string;
  config: NetworkConfig;
  now?: Date;
}): OwnershipChallenge {
  if (!StrKey.isValidEd25519PublicKey(options.publicKey)) {
    throw new StellarError("CHALLENGE_INVALID", "Invalid Stellar public key");
  }
  if (!/^[A-Za-z0-9+/]{64}$/.test(options.nonce)) {
    throw new StellarError(
      "CHALLENGE_INVALID",
      "The nonce must be 64 base64 characters",
    );
  }
  const minTime = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const maxTime = minTime + CHALLENGE_TTL_SECONDS;
  // Sequence "-1" makes the built transaction's sequence 0: never valid on chain.
  const transaction = new TransactionBuilder(
    new Account(options.publicKey, "-1"),
    {
      fee: BASE_FEE,
      networkPassphrase: options.config.networkPassphrase,
      timebounds: { minTime, maxTime },
    },
  )
    .addOperation(
      Operation.manageData({
        source: options.publicKey,
        name: `${options.homeDomain} auth`.slice(0, 64),
        value: options.nonce,
      }),
    )
    .build();
  return {
    xdr: transaction.toXdr(),
    hash: toHex(transaction.hash()),
    expiresAt: new Date(maxTime * 1000),
  };
}

/**
 * A classic transaction from base64 XDR, e.g. one a wallet signed. Throws
 * CHALLENGE_INVALID for anything else, fee bumps included.
 */
export function parseTransaction(
  xdr: string,
  config: NetworkConfig,
): Transaction {
  return parseChallenge(xdr, config);
}

/** The hex hash of a challenge transaction, signed or not. Throws CHALLENGE_INVALID. */
export function challengeHash(xdr: string, config: NetworkConfig): string {
  return toHex(parseChallenge(xdr, config).hash());
}

/**
 * Checks that `signedXdr` is the challenge with hash `expectedHash`, still inside its
 * time bounds, and signed by `publicKey`. Throws CHALLENGE_INVALID, CHALLENGE_EXPIRED
 * or SIGNATURE_INVALID.
 */
export function verifyOwnershipChallenge(options: {
  signedXdr: string;
  expectedHash: string;
  publicKey: string;
  config: NetworkConfig;
  now?: Date;
}): void {
  const transaction = parseChallenge(options.signedXdr, options.config);
  const hash = transaction.hash();
  if (toHex(hash) !== options.expectedHash) {
    throw new StellarError(
      "CHALLENGE_INVALID",
      "This is not the challenge that was issued",
    );
  }
  const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const bounds = transaction.timeBounds;
  if (
    bounds === undefined ||
    now < Number(bounds.minTime) ||
    now > Number(bounds.maxTime)
  ) {
    throw new StellarError("CHALLENGE_EXPIRED", "The challenge has expired");
  }
  const signer = Keypair.fromPublicKey(options.publicKey);
  const hint = signer.signatureHint();
  const signed = transaction.signatures.some(
    (signature) =>
      sameBytes(signature.hint.value, hint) &&
      signer.verify(hash, signature.signature),
  );
  if (!signed) {
    throw new StellarError(
      "SIGNATURE_INVALID",
      "The challenge is not signed by this wallet",
    );
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function parseChallenge(xdr: string, config: NetworkConfig): Transaction {
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXdr(xdr, config.networkPassphrase);
  } catch (error) {
    throw new StellarError(
      "CHALLENGE_INVALID",
      "The challenge is not a valid transaction",
      undefined,
      { cause: error },
    );
  }
  if (parsed instanceof FeeBumpTransaction) {
    throw new StellarError(
      "CHALLENGE_INVALID",
      "The challenge is not a valid transaction",
    );
  }
  return parsed;
}
