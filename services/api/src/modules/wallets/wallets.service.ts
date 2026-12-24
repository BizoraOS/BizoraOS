import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common";
import {
  buildOwnershipChallenge,
  challengeHash,
  createKeypair,
  rawSeed,
  StellarError,
  USDC_CODE,
  usdcAsset,
  verifyOwnershipChallenge,
} from "@stellaros/stellar";
import {
  type ConnectChallengeRequest,
  type ConnectChallengeResponse,
  paths,
  type Wallet,
  type WalletChallenge,
  WalletChallengeSchema,
  type WalletList,
  type WalletResource,
  WalletResourceSchema,
  WalletSchema,
  type WalletSecret,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { AuditService, userActor } from "../audit/audit.service.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { KmsService } from "../gcp/kms.service.js";
import { envelopeContext, sealSeed } from "./key-envelope.js";
import { SigningService } from "./signing.service.js";
import { StellarNetworkService } from "./stellar-network.service.js";

/** Shown in the wallet when it asks the owner to sign the challenge. */
const CHALLENGE_DOMAIN = "StellarOS";
export const MAX_CONNECTED_WALLETS = 5;

interface StoredWallet {
  id: string;
  wallet: Wallet;
}

/** Business wallets (ADR 0008): one managed wallet, plus connected ones. Owners only. */
@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(KmsService) private readonly kms: KmsService,
    @Inject(SigningService) private readonly signing: SigningService,
    @Inject(StellarNetworkService)
    private readonly stellar: StellarNetworkService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Creates the business's managed wallet, funds it with Friendbot and adds the USDC
   * trustline. Safe to retry: a wallet left in "provisioning" by a failed attempt is
   * picked up and finished instead of creating another.
   */
  async createManaged(
    business: BusinessContext,
    caller: AuthUser,
    label: string,
    requestId: string | null,
  ): Promise<WalletResource> {
    this.assertTestnet();
    const existing = (await this.readWallets(business.id)).find(
      ({ wallet }) => wallet.type === "custodial",
    );
    if (existing?.wallet.status === "active") throw walletLimitReached();
    const stored =
      existing ?? (await this.storeManaged(business, caller, label, requestId));
    return this.provision(business.id, stored);
  }

  /** Step 1 of connecting a wallet: a challenge for the wallet to sign. */
  async createChallenge(
    business: BusinessContext,
    caller: AuthUser,
    input: ConnectChallengeRequest,
  ): Promise<ConnectChallengeResponse> {
    this.assertTestnet();
    const wallets = await this.readWallets(business.id);
    if (wallets.some(({ wallet }) => wallet.publicKey === input.publicKey)) {
      throw alreadyConnected();
    }
    const challenge = buildOwnershipChallenge({
      publicKey: input.publicKey,
      nonce: randomBytes(48).toString("base64"),
      homeDomain: CHALLENGE_DOMAIN,
      config: this.stellar.config,
    });
    const now = new Date();
    const record: WalletChallenge = WalletChallengeSchema.parse({
      businessId: business.id,
      publicKey: input.publicKey,
      network: this.stellar.config.network,
      expiresAt: challenge.expiresAt,
      usedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: caller.uid,
    });
    await this.db
      .doc(
        `${paths.inBusiness(business.id, "walletChallenges")}/${challenge.hash}`,
      )
      .create(record);
    return {
      challengeXdr: challenge.xdr,
      networkPassphrase: this.stellar.config.networkPassphrase,
      expiresAt: challenge.expiresAt.toISOString(),
    };
  }

  /**
   * Step 2: checks the signed challenge and stores the wallet's public key. The
   * challenge is used up in the same transaction, so it can't be replayed.
   */
  async connect(
    business: BusinessContext,
    caller: AuthUser,
    input: { signedChallengeXdr: string; label: string },
    requestId: string | null,
  ): Promise<WalletResource> {
    this.assertTestnet();
    const hash = asHttp(() =>
      challengeHash(input.signedChallengeXdr, this.stellar.config),
    );
    const challengeRef = this.db.doc(
      `${paths.inBusiness(business.id, "walletChallenges")}/${hash}`,
    );
    const walletsRef = this.db.collection(
      paths.inBusiness(business.id, "wallets"),
    );
    const walletRef = walletsRef.doc(createId());

    const wallet = await this.db.runTransaction(async (transaction) => {
      const parsed = WalletChallengeSchema.safeParse(
        timestampsToDates((await transaction.get(challengeRef)).data()),
      );
      if (!parsed.success || parsed.data.usedAt !== null) {
        throw new BadRequestException({
          code: "CHALLENGE_INVALID",
          message: "This challenge is unknown or was already used",
        });
      }
      const challenge = parsed.data;
      asHttp(() => {
        verifyOwnershipChallenge({
          signedXdr: input.signedChallengeXdr,
          expectedHash: hash,
          publicKey: challenge.publicKey,
          config: this.stellar.config,
        });
      });

      const wallets = await this.readWallets(business.id, transaction);
      if (
        wallets.some(({ wallet }) => wallet.publicKey === challenge.publicKey)
      ) {
        throw alreadyConnected();
      }
      const connected = wallets.filter(
        ({ wallet }) => wallet.type === "connected",
      );
      if (connected.length >= MAX_CONNECTED_WALLETS) throw walletLimitReached();

      const now = new Date();
      const created = WalletSchema.parse({
        type: "connected",
        network: this.stellar.config.network,
        publicKey: challenge.publicKey,
        label: input.label,
        status: "active",
        trustlines: [],
        balances: [],
        balancesUpdatedAt: null,
        isDefaultReceiving: wallets.length === 0,
        verifiedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: caller.uid,
        deletedAt: null,
        deletedBy: null,
      });
      transaction.update(challengeRef, { usedAt: now, updatedAt: now });
      transaction.create(walletRef, created);
      this.audit.write(transaction, business.id, {
        action: "wallet.connected",
        actor: userActor(caller, business.role),
        target: { type: "wallet", id: walletRef.id },
        targetLabel: input.label,
        requestId,
        changes: { publicKey: challenge.publicKey },
      });
      return created;
    });
    return toResource(walletRef.id, wallet);
  }

  async list(business: BusinessContext): Promise<WalletList> {
    const wallets = await this.readWallets(business.id);
    return { data: wallets.map(({ id, wallet }) => toResource(id, wallet)) };
  }

  /** Generates the key, encrypts it and stores the wallet, its secret and the audit entry. */
  private async storeManaged(
    business: BusinessContext,
    caller: AuthUser,
    label: string,
    requestId: string | null,
  ): Promise<StoredWallet> {
    const walletId = createId();
    const keypair = createKeypair();
    const publicKey = keypair.publicKey();
    const seed = rawSeed(keypair);
    let sealed;
    try {
      sealed = await sealSeed(
        this.kms,
        seed,
        envelopeContext(business.id, walletId),
      );
    } finally {
      seed.fill(0);
    }

    const now = new Date();
    const audit = { createdAt: now, updatedAt: now, createdBy: caller.uid };
    const secret: WalletSecret = {
      businessId: business.id,
      walletId,
      publicKey,
      ...sealed,
      rotatedAt: null,
      ...audit,
    };
    const walletsRef = this.db.collection(
      paths.inBusiness(business.id, "wallets"),
    );
    const wallet = await this.db.runTransaction(async (transaction) => {
      // Re-checked inside the transaction so two clicks can't make two managed wallets.
      const wallets = await this.readWallets(business.id, transaction);
      if (wallets.some(({ wallet: other }) => other.type === "custodial")) {
        throw new ConflictException({
          code: "WALLET_PROVISIONING",
          message:
            "Your wallet is already being set up. Try again in a moment.",
        });
      }
      const created = WalletSchema.parse({
        type: "custodial",
        network: this.stellar.config.network,
        publicKey,
        label,
        status: "provisioning",
        trustlines: [
          {
            assetCode: USDC_CODE,
            issuer: usdcAsset(this.stellar.config.network).getIssuer(),
            status: "pending",
          },
        ],
        balances: [],
        balancesUpdatedAt: null,
        isDefaultReceiving: wallets.length === 0,
        verifiedAt: null,
        ...audit,
        deletedAt: null,
        deletedBy: null,
      });
      transaction.create(walletsRef.doc(walletId), created);
      transaction.create(this.db.doc(paths.walletSecret(walletId)), secret);
      this.audit.write(transaction, business.id, {
        action: "wallet.created",
        actor: userActor(caller, business.role),
        target: { type: "wallet", id: walletId },
        targetLabel: label,
        requestId,
        changes: { publicKey, type: "custodial" },
      });
      return created;
    });
    return { id: walletId, wallet };
  }

  /** Funds the account and adds the USDC trustline, skipping what's already done. */
  private async provision(
    businessId: string,
    { id, wallet }: StoredWallet,
  ): Promise<WalletResource> {
    try {
      let state = await this.stellar.accountState(wallet.publicKey);
      if (!state.exists) {
        await this.stellar.fund(wallet.publicKey);
        state = { exists: true, hasUsdcTrustline: false };
      }
      if (!state.hasUsdcTrustline) {
        const transaction = await this.stellar.buildUsdcTrustline(
          wallet.publicKey,
        );
        await this.signing.sign(businessId, id, transaction);
        await this.stellar.submit(transaction);
      }
    } catch (error) {
      this.logger.error(
        {
          businessId,
          walletId: id,
          code: error instanceof StellarError ? error.code : undefined,
        },
        "Managed wallet provisioning failed",
      );
      throw new HttpException(
        {
          code: "WALLET_PROVISIONING_FAILED",
          message:
            "Your wallet was created but isn't ready yet. Try again in a minute.",
        },
        HttpStatus.BAD_GATEWAY,
      );
    }

    const now = new Date();
    const active: Wallet = {
      ...wallet,
      status: "active",
      trustlines: wallet.trustlines.map((line) => ({
        ...line,
        status: "active" as const,
      })),
      updatedAt: now,
    };
    await this.db
      .doc(`${paths.inBusiness(businessId, "wallets")}/${id}`)
      .update({
        status: active.status,
        trustlines: active.trustlines,
        updatedAt: now,
      });
    return toResource(id, active);
  }

  /** The business's live wallets, oldest first. A business has only a handful. */
  private async readWallets(
    businessId: string,
    transaction?: Transaction,
  ): Promise<StoredWallet[]> {
    const ref = this.db.collection(paths.inBusiness(businessId, "wallets"));
    const snapshot =
      transaction === undefined ? await ref.get() : await transaction.get(ref);
    return snapshot.docs
      .map((doc) => ({
        id: doc.id,
        wallet: WalletSchema.parse(timestampsToDates(doc.data())),
      }))
      .filter(({ wallet }) => wallet.deletedAt === null)
      .sort(
        (a, b) => a.wallet.createdAt.getTime() - b.wallet.createdAt.getTime(),
      );
  }

  /** AGENTS.md: testnet only until the hackathon is over. */
  private assertTestnet(): void {
    if (this.stellar.config.network !== "testnet") {
      throw new HttpException(
        { code: "TESTNET_ONLY", message: "Wallets are testnet-only for now" },
        HttpStatus.NOT_IMPLEMENTED,
      );
    }
  }
}

function toResource(id: string, wallet: Wallet): WalletResource {
  return WalletResourceSchema.parse({
    id,
    ...(datesToIsoStrings(wallet) as object),
  });
}

/** Challenge errors from @stellaros/stellar as 400s with the same code. */
function asHttp<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (
      error instanceof StellarError &&
      (error.code === "CHALLENGE_INVALID" ||
        error.code === "CHALLENGE_EXPIRED" ||
        error.code === "SIGNATURE_INVALID")
    ) {
      throw new BadRequestException({
        code: error.code,
        message: error.message,
      });
    }
    throw error;
  }
}

function walletLimitReached(): ConflictException {
  return new ConflictException({
    code: "WALLET_LIMIT_REACHED",
    message: "This business already has the most wallets of this kind",
  });
}

function alreadyConnected(): ConflictException {
  return new ConflictException({
    code: "WALLET_ALREADY_CONNECTED",
    message: "This wallet is already connected to this business",
  });
}
