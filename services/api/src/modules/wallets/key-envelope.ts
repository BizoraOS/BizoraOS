import { createCipheriv, randomBytes } from "node:crypto";
import type { WalletSecret } from "@stellaros/types";
import { KMS_KEYS, type KmsService } from "../gcp/kms.service.js";

export const ENVELOPE_ALGORITHM = "aes-256-gcm";
export const IV_BYTES = 12;

/**
 * Binds a ciphertext to one wallet of one business. Used as AES-GCM additional data and
 * as KMS additional authenticated data, so a secret copied to another wallet or tenant
 * fails to decrypt.
 */
export function envelopeContext(businessId: string, walletId: string): string {
  return `stellaros:wallet:${businessId}:${walletId}`;
}

export type SealedSeed = Pick<
  WalletSecret,
  | "algorithm"
  | "kmsKeyName"
  | "wrappedDataKey"
  | "iv"
  | "ciphertext"
  | "authTag"
>;

/**
 * Envelope encryption (ADR 0005, ADR 0008): the seed is encrypted locally with a fresh
 * random 256-bit data key (AES-256-GCM), and only the data key goes to Cloud KMS to be
 * wrapped. The plaintext data key is zeroed before returning. The caller zeroes `seed`.
 */
export async function sealSeed(
  kms: KmsService,
  seed: Uint8Array,
  context: string,
): Promise<SealedSeed> {
  const dataKey = randomBytes(32);
  try {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ENVELOPE_ALGORITHM, dataKey, iv);
    cipher.setAAD(Buffer.from(context, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(seed), cipher.final()]);
    const wrappedDataKey = await kms.encrypt(
      KMS_KEYS.stellarSigning,
      dataKey,
      context,
    );
    return {
      algorithm: "AES-256-GCM",
      kmsKeyName: kms.keyPath(KMS_KEYS.stellarSigning),
      wrappedDataKey: wrappedDataKey.toString("base64"),
      iv: iv.toString("base64"),
      ciphertext: ciphertext.toString("base64"),
      authTag: cipher.getAuthTag().toString("base64"),
    };
  } finally {
    dataKey.fill(0);
  }
}
