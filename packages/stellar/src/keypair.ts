import { Keypair } from "@stellar/stellar-sdk";
import { StellarError } from "./errors.js";
import { createRpcServer, type NetworkConfig } from "./network.js";

/**
 * A new random keypair. The secret (`keypair.secret()`) must be encrypted with
 * Cloud KMS before it is stored, and never logged (AGENTS.md, Secrets).
 */
export function createKeypair(): Keypair {
  return Keypair.random();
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
