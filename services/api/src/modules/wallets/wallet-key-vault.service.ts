import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { WalletSecret } from "@stellaros/types";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";
import { KMS_KEYS, KmsService } from "../gcp/kms.service.js";

/** The encrypted fields of a wallet_secrets document. */
export type SealedSecret = Pick<
  WalletSecret,
  | "algorithm"
  | "wrappedWith"
  | "kmsKeyName"
  | "wrappedDataKey"
  | "iv"
  | "ciphertext"
  | "authTag"
>;

/** Binds a ciphertext to its tenant and wallet, so it can't be reused elsewhere. */
export interface SecretContext {
  businessId: string;
  walletId: string;
}

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

/**
 * Envelope encryption for Stellar secret seeds (ADR 0005, ADR 0008). Each seed is
 * encrypted with its own random data key (AES-256-GCM). The data key is then wrapped by
 * Cloud KMS, or on testnet by WALLET_MASTER_KEY when it is set. Both layers use
 * "businessId/walletId" as additional authenticated data.
 *
 * Plaintext seeds and data keys exist only in memory here; never log or return them.
 */
@Injectable()
export class WalletKeyVault {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(KmsService) private readonly kms: KmsService,
  ) {}

  async seal(
    secretSeed: string,
    context: SecretContext,
  ): Promise<SealedSecret> {
    const aad = aadFor(context);
    const dataKey = randomBytes(32);
    try {
      const sealed = aesSeal(dataKey, Buffer.from(secretSeed, "utf8"), aad);
      const masterKey = this.masterKey();
      const wrappedDataKey =
        masterKey === null
          ? await this.kms.encrypt(
              KMS_KEYS.stellarSigning,
              dataKey,
              aad.toString(),
            )
          : packWrapped(aesSeal(masterKey, dataKey, aad));
      return {
        algorithm: "AES-256-GCM",
        wrappedWith: masterKey === null ? "kms" : "env",
        kmsKeyName: masterKey === null ? this.kmsKeyName() : null,
        wrappedDataKey: wrappedDataKey.toString("base64"),
        iv: sealed.iv.toString("base64"),
        ciphertext: sealed.ciphertext.toString("base64"),
        authTag: sealed.authTag.toString("base64"),
      };
    } finally {
      dataKey.fill(0);
    }
  }

  /** The secret seed ("S…"). Throws if the context or any byte doesn't match. */
  async open(secret: SealedSecret, context: SecretContext): Promise<string> {
    const aad = aadFor(context);
    const wrapped = Buffer.from(secret.wrappedDataKey, "base64");
    let dataKey: Buffer;
    if (secret.wrappedWith === "kms") {
      dataKey = await this.kms.decrypt(
        KMS_KEYS.stellarSigning,
        wrapped,
        aad.toString(),
      );
    } else {
      const masterKey = this.masterKey();
      if (masterKey === null) {
        throw new Error(
          "This wallet key was wrapped with WALLET_MASTER_KEY, which is not set",
        );
      }
      dataKey = aesOpen(masterKey, unpackWrapped(wrapped), aad);
    }
    try {
      return aesOpen(
        dataKey,
        {
          iv: Buffer.from(secret.iv, "base64"),
          ciphertext: Buffer.from(secret.ciphertext, "base64"),
          authTag: Buffer.from(secret.authTag, "base64"),
        },
        aad,
      ).toString("utf8");
    } finally {
      dataKey.fill(0);
    }
  }

  private masterKey(): Buffer | null {
    const value = this.config.WALLET_MASTER_KEY;
    return value === undefined ? null : Buffer.from(value, "base64");
  }

  private kmsKeyName(): string {
    const { GCP_PROJECT_ID, KMS_LOCATION, KMS_KEY_RING } = this.config;
    return `projects/${GCP_PROJECT_ID}/locations/${KMS_LOCATION}/keyRings/${KMS_KEY_RING}/cryptoKeys/${KMS_KEYS.stellarSigning}`;
  }
}

interface Sealed {
  iv: Buffer;
  ciphertext: Buffer;
  authTag: Buffer;
}

function aadFor({ businessId, walletId }: SecretContext): Buffer {
  return Buffer.from(`${businessId}/${walletId}`, "utf8");
}

function aesSeal(key: Buffer, plaintext: Buffer, aad: Buffer): Sealed {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { iv, ciphertext, authTag: cipher.getAuthTag() };
}

function aesOpen(key: Buffer, sealed: Sealed, aad: Buffer): Buffer {
  const decipher = createDecipheriv(ALGORITHM, key, sealed.iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(sealed.authTag);
  return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]);
}

/** A master-key-wrapped data key in one field: iv (12) | authTag (16) | ciphertext. */
function packWrapped({ iv, ciphertext, authTag }: Sealed): Buffer {
  return Buffer.concat([iv, authTag, ciphertext]);
}

function unpackWrapped(packed: Buffer): Sealed {
  return {
    iv: packed.subarray(0, IV_BYTES),
    authTag: packed.subarray(IV_BYTES, IV_BYTES + 16),
    ciphertext: packed.subarray(IV_BYTES + 16),
  };
}
