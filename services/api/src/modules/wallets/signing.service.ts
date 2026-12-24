import { createDecipheriv } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { signWithSeed, type StellarTransaction } from "@stellaros/stellar";
import { paths, type WalletSecret, WalletSecretSchema } from "@stellaros/types";
import type { Firestore } from "firebase-admin/firestore";
import { timestampsToDates } from "../../common/firestore/timestamps.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { KMS_KEYS, KmsService } from "../gcp/kms.service.js";
import { ENVELOPE_ALGORITHM, envelopeContext } from "./key-envelope.js";

/**
 * The signing service: the only code that decrypts a managed wallet's secret
 * (ADR 0008). The seed exists as a Buffer in this process for one signature and is
 * zeroed in `finally`, success or failure. It is never logged, returned, thrown or
 * stored. Callers pass a transaction and get it back signed.
 *
 * Callers must have done the approval checks first: a human approved this exact
 * transaction (AGENTS.md, AI agents and money). Provisioning a wallet's USDC trustline
 * is approved by the owner's own POST /v1/wallets.
 */
@Injectable()
export class SigningService {
  private readonly logger = new Logger(SigningService.name);

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(KmsService) private readonly kms: KmsService,
  ) {}

  async sign(
    businessId: string,
    walletId: string,
    transaction: StellarTransaction,
  ): Promise<void> {
    const secret = await this.readSecret(businessId, walletId);
    const context = envelopeContext(businessId, walletId);
    let dataKey: Buffer | null = null;
    let seed: Buffer | null = null;
    try {
      dataKey = await this.kms.decrypt(
        KMS_KEYS.stellarSigning,
        Buffer.from(secret.wrappedDataKey, "base64"),
        context,
      );
      const decipher = createDecipheriv(
        ENVELOPE_ALGORITHM,
        dataKey,
        Buffer.from(secret.iv, "base64"),
      );
      decipher.setAAD(Buffer.from(context, "utf8"));
      decipher.setAuthTag(Buffer.from(secret.authTag, "base64"));
      seed = Buffer.concat([
        decipher.update(Buffer.from(secret.ciphertext, "base64")),
        decipher.final(),
      ]);
      const signer = signWithSeed(transaction, seed);
      if (signer !== secret.publicKey) {
        throw new Error("Decrypted key does not match the wallet");
      }
    } catch (error) {
      // Never pass the underlying error on: crypto and SDK errors can quote their input.
      this.logger.error(
        { businessId, walletId, errorName: errorName(error) },
        "Signing with a managed wallet failed",
      );
      // eslint-disable-next-line preserve-caught-error -- the cause can quote key material
      throw new Error("Signing failed");
    } finally {
      seed?.fill(0);
      dataKey?.fill(0);
    }
  }

  private async readSecret(
    businessId: string,
    walletId: string,
  ): Promise<WalletSecret> {
    const snapshot = await this.db.doc(paths.walletSecret(walletId)).get();
    const secret = WalletSecretSchema.safeParse(
      timestampsToDates(snapshot.data()),
    );
    // A secret of another business must never be usable, even by a buggy caller.
    if (!secret.success || secret.data.businessId !== businessId) {
      throw new Error("No managed key for this wallet");
    }
    return secret.data;
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
