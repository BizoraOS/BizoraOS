import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import {
  buildUsdcTrustlineTransaction,
  createKeypair,
  createHorizonServer,
  createRpcServer,
  fundWithFriendbot,
  getNetworkConfig,
  hasTrustline,
  loadAccount,
  type NetworkConfig,
  readBalances,
  signWithSecret,
  StellarError,
  submitTransaction,
  USDC_CODE,
  usdcAsset,
} from "@stellaros/stellar";
import {
  type AuditLog,
  CounterSchema,
  type CreateWalletRequest,
  paths,
  type Wallet,
  type WalletList,
  type WalletResource,
  WalletResourceSchema,
  WalletSchema,
  type WalletSecret,
  WalletSecretSchema,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import type { Firestore } from "firebase-admin/firestore";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { WalletKeyVault } from "./wallet-key-vault.service.js";

/** One wallet managed by StellarOS per business for now (WALLET_LIMIT_REACHED). */
export const MAX_CUSTODIAL_WALLETS = 1;

/** counters/{name} doc that serialises wallet creation, so the limit can't be raced. */
const WALLET_COUNTER = "custodialWallets";

@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);
  private readonly network: NetworkConfig;
  /** Wallets this process is provisioning now, so two calls don't race each other. */
  private readonly provisioning = new Map<string, Promise<void>>();

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(WalletKeyVault) private readonly vault: WalletKeyVault,
  ) {
    this.network = getNetworkConfig(config.STELLAR_NETWORK);
  }

  /**
   * Creates the wallet record and its encrypted key in one transaction, then sets the
   * account up on Stellar in the background (fund, USDC trustline). Returns at once
   * with status "provisioning"; the web watches the document until it is "active".
   */
  async create(
    context: BusinessContext,
    input: CreateWalletRequest,
    actor: string,
    requestId: string | null,
  ): Promise<WalletResource> {
    if (this.network.friendbotUrl === null) {
      // Mainnet needs sponsored reserves, which aren't built yet.
      throw new HttpException(
        {
          code: "WALLET_NETWORK_UNSUPPORTED",
          message: "Wallets can only be created in test mode for now.",
        },
        HttpStatus.NOT_IMPLEMENTED,
      );
    }

    const walletId = createId();
    const keypair = createKeypair();
    const sealed = await this.vault.seal(keypair.secret(), {
      businessId: context.id,
      walletId,
    });
    const now = new Date();
    const audit = { createdAt: now, updatedAt: now, createdBy: actor };
    const usdc = usdcAsset(this.network.network);
    const wallet: Wallet = WalletSchema.parse({
      type: "custodial",
      network: this.network.network,
      publicKey: keypair.publicKey(),
      label: input.label,
      status: "provisioning",
      trustlines: [
        {
          assetCode: usdc.getCode(),
          issuer: usdc.getIssuer(),
          status: "pending",
        },
      ],
      balances: [],
      balancesUpdatedAt: null,
      isDefaultReceiving: true,
      verifiedAt: null,
      ...audit,
      deletedAt: null,
      deletedBy: null,
    });
    const secret: WalletSecret = WalletSecretSchema.parse({
      businessId: context.id,
      walletId,
      publicKey: keypair.publicKey(),
      ...sealed,
      rotatedAt: null,
      ...audit,
    });
    const auditLog: AuditLog = {
      action: "wallet.created",
      actor,
      actorRole: context.role,
      target: { type: "wallet", id: walletId },
      requestId,
      changes: { label: input.label, publicKey: keypair.publicKey() },
      ...audit,
    };

    const counterRef = this.db.doc(
      `${paths.inBusiness(context.id, "counters")}/${WALLET_COUNTER}`,
    );
    await this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(counterRef);
      const counter = snapshot.exists
        ? CounterSchema.parse(timestampsToDates(snapshot.data()))
        : { value: 0, createdAt: now, createdBy: actor };
      if (counter.value >= MAX_CUSTODIAL_WALLETS) {
        throw new HttpException(
          {
            code: "WALLET_LIMIT_REACHED",
            message: "This business already has a USDC wallet.",
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      transaction.set(counterRef, {
        value: counter.value + 1,
        createdAt: counter.createdAt,
        updatedAt: now,
        createdBy: counter.createdBy,
      });
      transaction.create(this.walletRef(context.id, walletId), wallet);
      transaction.create(this.db.doc(paths.walletSecret(walletId)), secret);
      transaction.create(
        this.db
          .collection(paths.inBusiness(context.id, "auditLogs"))
          .doc(createId()),
        auditLog,
      );
    });

    this.provisionInBackground(context.id, walletId);
    return toResource(walletId, wallet);
  }

  async list(context: BusinessContext): Promise<WalletList> {
    const snapshot = await this.db
      .collection(paths.inBusiness(context.id, "wallets"))
      .where("deletedAt", "==", null)
      .get();
    return {
      data: snapshot.docs.map((doc) =>
        toResource(doc.id, parseWallet(doc.data())),
      ),
    };
  }

  async get(
    context: BusinessContext,
    walletId: string,
  ): Promise<WalletResource> {
    return toResource(walletId, await this.read(context.id, walletId));
  }

  /**
   * Reloads balances from Horizon. A wallet still being set up is set up first, so
   * this is also how a failed setup is retried.
   */
  async refresh(
    context: BusinessContext,
    walletId: string,
  ): Promise<WalletResource> {
    const wallet = await this.read(context.id, walletId);
    if (wallet.status === "provisioning") {
      await this.provision(context.id, walletId);
    } else {
      await this.updateBalances(context.id, walletId, wallet);
    }
    return this.get(context, walletId);
  }

  private provisionInBackground(businessId: string, walletId: string): void {
    this.provision(businessId, walletId).catch((error: unknown) => {
      this.logger.error(
        { err: error, businessId, walletId },
        "Wallet setup failed; POST /v1/wallets/{id}/refresh retries it",
      );
    });
  }

  /** Funds the account and adds the USDC trustline. Safe to repeat. */
  private provision(businessId: string, walletId: string): Promise<void> {
    const running = this.provisioning.get(walletId);
    if (running !== undefined) return running;
    const task = this.runProvisioning(businessId, walletId).finally(() => {
      this.provisioning.delete(walletId);
    });
    this.provisioning.set(walletId, task);
    return task;
  }

  private async runProvisioning(
    businessId: string,
    walletId: string,
  ): Promise<void> {
    const wallet = await this.read(businessId, walletId);
    if (wallet.status !== "provisioning") return;
    const horizon = createHorizonServer(this.network);
    const usdc = usdcAsset(this.network.network);

    let account = await this.withHorizon(() =>
      loadAccount(horizon, wallet.publicKey).catch((error: unknown) => {
        if (
          error instanceof StellarError &&
          error.code === "ACCOUNT_NOT_FOUND"
        ) {
          return null;
        }
        throw error;
      }),
    );
    if (account === null) {
      await fundWithFriendbot(wallet.publicKey, this.network);
      account = await this.withHorizon(() =>
        loadAccount(horizon, wallet.publicKey),
      );
    }

    if (!hasTrustline(account, usdc)) {
      const seed = await this.openSecret(
        businessId,
        walletId,
        wallet.publicKey,
      );
      const transaction = buildUsdcTrustlineTransaction(account, this.network);
      signWithSecret(transaction, seed);
      await submitTransaction(createRpcServer(this.network), transaction);
      account = await this.withHorizon(() =>
        loadAccount(horizon, wallet.publicKey),
      );
    }

    const balances = readBalances(account, this.network.network);
    const now = new Date();
    await this.walletRef(businessId, walletId).update({
      status: "active",
      trustlines: wallet.trustlines.map((line) =>
        line.assetCode === USDC_CODE ? { ...line, status: "active" } : line,
      ),
      balances: balanceList(balances),
      balancesUpdatedAt: now,
      updatedAt: now,
    });
    this.logger.log({ businessId, walletId }, "Wallet is ready");
  }

  private async updateBalances(
    businessId: string,
    walletId: string,
    wallet: Wallet,
  ): Promise<void> {
    const account = await this.withHorizon(() =>
      loadAccount(createHorizonServer(this.network), wallet.publicKey),
    );
    const now = new Date();
    await this.walletRef(businessId, walletId).update({
      balances: balanceList(readBalances(account, this.network.network)),
      balancesUpdatedAt: now,
      updatedAt: now,
    });
  }

  /** Decrypts the wallet's seed after checking the secret belongs to this wallet. */
  private async openSecret(
    businessId: string,
    walletId: string,
    publicKey: string,
  ): Promise<string> {
    const snapshot = await this.db.doc(paths.walletSecret(walletId)).get();
    const secret = WalletSecretSchema.parse(timestampsToDates(snapshot.data()));
    if (secret.businessId !== businessId || secret.publicKey !== publicKey) {
      throw new Error(`Wallet secret ${walletId} does not match its wallet`);
    }
    return this.vault.open(secret, { businessId, walletId });
  }

  /** Maps network failures to 503 HORIZON_UNAVAILABLE; Stellar errors pass through. */
  private async withHorizon<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof StellarError) throw error;
      throw new HttpException(
        {
          code: "HORIZON_UNAVAILABLE",
          message: "Can't reach the network right now. Try again in a minute.",
        },
        HttpStatus.SERVICE_UNAVAILABLE,
        { cause: error },
      );
    }
  }

  private async read(businessId: string, walletId: string): Promise<Wallet> {
    const snapshot = await this.walletRef(businessId, walletId).get();
    if (!snapshot.exists) throw walletNotFound();
    const wallet = parseWallet(snapshot.data());
    if (wallet.deletedAt !== null) throw walletNotFound();
    return wallet;
  }

  private walletRef(businessId: string, walletId: string) {
    return this.db.doc(
      `${paths.inBusiness(businessId, "wallets")}/${walletId}`,
    );
  }
}

function balanceList(balances: ReturnType<typeof readBalances>) {
  return balances.usdc === null
    ? [balances.xlm]
    : [balances.usdc, balances.xlm];
}

function parseWallet(data: unknown): Wallet {
  return WalletSchema.parse(timestampsToDates(data));
}

function toResource(id: string, wallet: Wallet): WalletResource {
  return WalletResourceSchema.parse({
    id,
    ...(datesToIsoStrings(wallet) as object),
  });
}

function walletNotFound(): NotFoundException {
  return new NotFoundException({
    code: "NOT_FOUND",
    message: "This wallet doesn't exist",
  });
}
