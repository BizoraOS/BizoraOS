import { z } from "zod";
import { BusinessIdSchema } from "../ids.js";
import { MoneySchema } from "../money.js";
import {
  AuditFieldsSchema,
  SoftDeleteFieldsSchema,
  StellarNetworkSchema,
  StellarPublicKeySchema,
} from "./common.js";

/** businesses/{businessId}/wallets/{walletId}: public data only, never key material. */
export const WalletSchema = z.object({
  /** custodial: key held by StellarOS (KMS-encrypted). connected: user's Freighter wallet. */
  type: z.enum(["custodial", "connected"]),
  network: StellarNetworkSchema,
  publicKey: StellarPublicKeySchema,
  label: z.string().min(1).max(60),
  status: z.enum(["provisioning", "active", "disabled"]),
  trustlines: z.array(
    z.object({
      assetCode: z.string().regex(/^[A-Za-z0-9]{1,12}$/),
      issuer: StellarPublicKeySchema,
      status: z.enum(["pending", "active"]),
    }),
  ),
  /** Cached from Horizon, for display only. Never used to authorise a payment. */
  balances: z.array(MoneySchema),
  balancesUpdatedAt: z.date().nullable(),
  isDefaultReceiving: z.boolean(),
  /** For connected wallets: when ownership was proven with a signed challenge. */
  verifiedAt: z.date().nullable(),
  ...AuditFieldsSchema.shape,
  ...SoftDeleteFieldsSchema.shape,
});
export type Wallet = z.infer<typeof WalletSchema>;

/**
 * businesses/{businessId}/wallet_challenges/{hash}: API-only. A wallet-ownership
 * challenge issued for POST /v1/wallets/connect, keyed by its transaction hash. Used once.
 */
export const WalletChallengeSchema = z.object({
  businessId: BusinessIdSchema,
  publicKey: StellarPublicKeySchema,
  network: StellarNetworkSchema,
  expiresAt: z.date(),
  usedAt: z.date().nullable(),
  ...AuditFieldsSchema.shape,
});
export type WalletChallenge = z.infer<typeof WalletChallengeSchema>;

const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, "Invalid base64");

/**
 * wallet_secrets/{walletId}: top level, API-only, denied to every client.
 * The Stellar secret seed is encrypted with a per-wallet data key (AES-256-GCM); the data key
 * is wrapped by Cloud KMS (ADR 0005). Decryption happens only inside the API.
 */
export const WalletSecretSchema = z.object({
  businessId: BusinessIdSchema,
  walletId: z.string().min(1).max(128),
  publicKey: StellarPublicKeySchema,
  algorithm: z.literal("AES-256-GCM"),
  /** Full KMS key resource name used to wrap the data key. */
  kmsKeyName: z
    .string()
    .regex(
      /^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+\/cryptoKeys\/[^/]+$/,
    ),
  wrappedDataKey: base64,
  iv: base64,
  ciphertext: base64,
  authTag: base64,
  rotatedAt: z.date().nullable(),
  ...AuditFieldsSchema.shape,
});
export type WalletSecret = z.infer<typeof WalletSecretSchema>;
