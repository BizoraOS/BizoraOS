import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../config/env.js";
import type { KmsService } from "../gcp/kms.service.js";
import { WalletKeyVault } from "./wallet-key-vault.service.js";

const SEED = "SBZVMB74Z76QZ3ZOY7UTDFYKMEGKW5XFJEB6PFKBF4UYSSWHG4EDH7PY";
const context = { businessId: "biz_1", walletId: "wal_1" };

function vault(masterKey: string | undefined, kms: Partial<KmsService> = {}) {
  const config = {
    GCP_PROJECT_ID: "p",
    KMS_LOCATION: "us-central1",
    KMS_KEY_RING: "stellaros",
    WALLET_MASTER_KEY: masterKey,
  } as AppConfig;
  return new WalletKeyVault(config, kms as KmsService);
}

describe("WalletKeyVault with WALLET_MASTER_KEY", () => {
  const masterKey = randomBytes(32).toString("base64");

  it("round-trips a seed without storing it in plain text", async () => {
    const sealed = await vault(masterKey).seal(SEED, context);
    expect(sealed).toMatchObject({ wrappedWith: "env", kmsKeyName: null });
    expect(JSON.stringify(sealed)).not.toContain(SEED);
    await expect(vault(masterKey).open(sealed, context)).resolves.toBe(SEED);
  });

  it("refuses to open a secret in another wallet's context", async () => {
    const sealed = await vault(masterKey).seal(SEED, context);
    await expect(
      vault(masterKey).open(sealed, { ...context, walletId: "wal_2" }),
    ).rejects.toThrow();
  });

  it("refuses to open with a different master key", async () => {
    const sealed = await vault(masterKey).seal(SEED, context);
    await expect(
      vault(randomBytes(32).toString("base64")).open(sealed, context),
    ).rejects.toThrow();
  });
});

describe("WalletKeyVault with Cloud KMS", () => {
  it("wraps the data key with KMS when no master key is set", async () => {
    const keys = new Map<string, Buffer>();
    const kms = {
      encrypt: vi.fn((_key: string, plaintext: Uint8Array, aad?: string) => {
        const token = Buffer.from(`wrapped:${String(keys.size)}`);
        keys.set(`${token.toString()}|${aad ?? ""}`, Buffer.from(plaintext));
        return Promise.resolve(token);
      }),
      decrypt: vi.fn((_key: string, ciphertext: Uint8Array, aad?: string) => {
        const key = keys.get(
          `${Buffer.from(ciphertext).toString()}|${aad ?? ""}`,
        );
        return key === undefined
          ? Promise.reject(new Error("bad"))
          : Promise.resolve(key);
      }),
    };
    const sealed = await vault(undefined, kms).seal(SEED, context);
    expect(sealed.wrappedWith).toBe("kms");
    expect(sealed.kmsKeyName).toBe(
      "projects/p/locations/us-central1/keyRings/stellaros/cryptoKeys/stellar-signing",
    );
    await expect(vault(undefined, kms).open(sealed, context)).resolves.toBe(
      SEED,
    );
  });
});
