import { Keypair, type Transaction } from "@stellar/stellar-sdk";
import { StellarError } from "./errors.js";
import { createRpcServer, type NetworkConfig } from "./network.js";

/**
 * A new random keypair. The secret (`keypair.secret()`) must be encrypted with
 * Cloud KMS before it is stored, and never logged (AGENTS.md, Secrets).
 */
export function createKeypair(): Keypair {
  return Keypair.random();
}

/**
 * Signs `transaction` in place with a secret seed ("S…"). Call only after a human
 * approved it, or for setup the owner asked for (e.g. a new wallet's USDC trustline).
 */
export function signWithSecret(
  transaction: Transaction,
  secretSeed: string,
): void {
  transaction.sign(Keypair.fromSecret(secretSeed));
}

export interface FundResult {
  /** Hash of Friendbot's create-account transaction. */
  hash: string;
}

/**
 * Creates and funds `publicKey` with test XLM from Friendbot. Testnet only. Throws
 * FRIENDBOT_FAILED if the account already exists or Friendbot is down.
 */
export async function fundWithFriendbot(
  publicKey: string,
  config: NetworkConfig,
): Promise<FundResult> {
  if (config.friendbotUrl === null) {
    throw new StellarError(
      "FRIENDBOT_UNAVAILABLE",
      `Friendbot is not available on ${config.network}`,
    );
  }
  try {
    const response = await createRpcServer(config).fundAddress(
      publicKey,
      config.friendbotUrl,
    );
    return { hash: response.txHash };
  } catch (error) {
    throw new StellarError(
      "FRIENDBOT_FAILED",
      `Friendbot could not fund ${publicKey}: ${error instanceof Error ? error.message : String(error)}`,
      { publicKey },
      { cause: error },
    );
  }
}
