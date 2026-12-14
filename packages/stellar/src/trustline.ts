import {
  Operation,
  type TransactionSource,
  type Transaction,
} from "@stellar/stellar-sdk";
import { usdcAsset } from "./assets.js";
import type { NetworkConfig } from "./network.js";
import { buildTransaction } from "./transaction.js";

/**
 * An unsigned transaction that adds a USDC trustline to `source`, with no limit
 * other than the maximum. Each trustline reserves 0.5 XLM of the account's balance.
 * Sign it, then send it with submitTransaction. No simulation is needed.
 */
export function buildUsdcTrustlineTransaction(
  source: TransactionSource,
  config: NetworkConfig,
): Transaction {
  return buildTransaction({
    source,
    config,
    operations: [Operation.changeTrust({ asset: usdcAsset(config.network) })],
  });
}
