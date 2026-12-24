import { KeyManagementServiceClient } from "@google-cloud/kms";
import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";

/** Symmetric keys in KMS_KEY_RING, created by scripts/gcp-setup.sh. */
export const KMS_KEYS = {
  /** Wraps the data keys that encrypt Stellar secret keys (ADR 0005). */
  stellarSigning: "stellar-signing",
} as const;

export type KmsKeyName = (typeof KMS_KEYS)[keyof typeof KMS_KEYS];

/**
 * Encrypts and decrypts small payloads (up to 64 KiB) with a named Cloud KMS key. The key
 * material never leaves KMS. Pass the same additionalAuthenticatedData to both calls,
 * e.g. the businessId, so a ciphertext cannot be decrypted in another tenant's context.
 */
@Injectable()
export class KmsService implements OnModuleDestroy {
  private readonly client = new KeyManagementServiceClient();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async encrypt(
    key: KmsKeyName,
    plaintext: Uint8Array,
    additionalAuthenticatedData?: string,
  ): Promise<Buffer> {
    const [response] = await this.client.encrypt({
      name: this.keyPath(key),
      plaintext,
      additionalAuthenticatedData,
    });
    return toBuffer(response.ciphertext, "ciphertext");
  }

  async decrypt(
    key: KmsKeyName,
    ciphertext: Uint8Array,
    additionalAuthenticatedData?: string,
  ): Promise<Buffer> {
    const [response] = await this.client.decrypt({
      name: this.keyPath(key),
      ciphertext,
      additionalAuthenticatedData,
    });
    return toBuffer(response.plaintext, "plaintext");
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.close();
  }

  /** The key's full resource name, e.g. to record which key wrapped a data key. */
  keyPath(key: KmsKeyName): string {
    return this.client.cryptoKeyPath(
      this.config.GCP_PROJECT_ID,
      this.config.KMS_LOCATION,
      this.config.KMS_KEY_RING,
      key,
    );
  }
}

// The client returns bytes, or base64 text when it falls back to the REST transport.
function toBuffer(
  value: Uint8Array | string | null | undefined,
  field: string,
): Buffer {
  if (value === null || value === undefined) {
    throw new Error(`Cloud KMS response has no ${field}`);
  }
  return typeof value === "string"
    ? Buffer.from(value, "base64")
    : Buffer.from(value);
}
