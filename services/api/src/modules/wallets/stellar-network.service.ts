import { Inject, Injectable } from "@nestjs/common";
import {
  buildUsdcTrustlineTransaction,
  createHorizonServer,
  createRpcServer,
  fundWithFriendbot,
  getNetworkConfig,
  hasTrustline,
  loadAccount,
  type NetworkConfig,
  StellarError,
  type StellarTransaction,
  submitTransaction,
  usdcAsset,
} from "@stellaros/stellar";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";

export type AccountState =
  { exists: false } | { exists: true; hasUsdcTrustline: boolean };

/** The Stellar calls wallet provisioning makes, behind one provider so tests can fake them. */
@Injectable()
export class StellarNetworkService {
  readonly config: NetworkConfig;
  private readonly horizon;
  private readonly rpc;

  constructor(@Inject(APP_CONFIG) appConfig: AppConfig) {
    this.config = getNetworkConfig(appConfig.STELLAR_NETWORK);
    this.horizon = createHorizonServer(this.config);
    this.rpc = createRpcServer(this.config);
  }

  async accountState(publicKey: string): Promise<AccountState> {
    try {
      const account = await loadAccount(this.horizon, publicKey);
      return {
        exists: true,
        hasUsdcTrustline: hasTrustline(account, usdcAsset(this.config.network)),
      };
    } catch (error) {
      if (error instanceof StellarError && error.code === "ACCOUNT_NOT_FOUND") {
        return { exists: false };
      }
      throw error;
    }
  }

  async fund(publicKey: string): Promise<void> {
    await fundWithFriendbot(publicKey, this.config);
  }

  /** An unsigned USDC trustline transaction from the account's current sequence. */
  async buildUsdcTrustline(publicKey: string): Promise<StellarTransaction> {
    const account = await loadAccount(this.horizon, publicKey);
    return buildUsdcTrustlineTransaction(account, this.config);
  }

  async submit(transaction: StellarTransaction): Promise<string> {
    return (await submitTransaction(this.rpc, transaction)).hash;
  }
}
