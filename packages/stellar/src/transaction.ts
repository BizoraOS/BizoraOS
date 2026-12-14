import {
  BASE_FEE,
  rpc,
  TransactionBuilder,
  type TransactionSource,
  type FeeBumpTransaction,
  type Memo,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { StellarError } from "./errors.js";
import type { NetworkConfig } from "./network.js";

export interface BuildTransactionOptions {
  /** Source account with its current sequence number, e.g. from loadAccount. */
  source: TransactionSource;
  config: NetworkConfig;
  operations: readonly xdr.Operation[];
  /** Max fee per operation in stroops. Defaults to the network minimum (100). */
  fee?: string;
  /** Seconds until the network rejects the transaction. Defaults to 300. */
  timeoutSeconds?: number;
  memo?: Memo;
}

/**
 * Builds an unsigned transaction. Signing is deliberately separate: the server
 * signs only after a human approves (AGENTS.md, AI agents and money).
 * Building increments `source`'s in-memory sequence number.
 */
export function buildTransaction(
  options: BuildTransactionOptions,
): Transaction {
  const builder = new TransactionBuilder(options.source, {
    fee: options.fee ?? BASE_FEE,
    networkPassphrase: options.config.networkPassphrase,
  });
  for (const operation of options.operations) {
    builder.addOperation(operation);
  }
  if (options.memo !== undefined) {
    builder.addMemo(options.memo);
  }
  return builder.setTimeout(options.timeoutSeconds ?? 300).build();
}

export interface SimulationResult {
  /** The transaction with Soroban resources, auth and fee filled in, ready to sign. */
  transaction: Transaction;
  /** Resource fee in stroops, already included in the transaction's fee. */
  minResourceFee: string;
  /** The contract call's return value, if any. */
  returnValue?: xdr.ScVal;
}

/**
 * Simulates a Soroban (smart contract) transaction and returns it assembled.
 * Classic-only transactions such as payments or trustlines need no simulation.
 */
export async function simulateTransaction(
  server: rpc.Server,
  transaction: Transaction,
): Promise<SimulationResult> {
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new StellarError(
      "SIMULATION_FAILED",
      `Simulation failed: ${simulation.error}`,
      { error: simulation.error },
    );
  }
  if (rpc.Api.isSimulationRestore(simulation)) {
    throw new StellarError(
      "SIMULATION_FAILED",
      "Simulation failed: contract state has been archived and must be restored first",
      { restoreRequired: true },
    );
  }
  return {
    transaction: rpc.assembleTransaction(transaction, simulation).build(),
    minResourceFee: simulation.minResourceFee,
    ...(simulation.result && { returnValue: simulation.result.retval }),
  };
}

export interface SubmitResult {
  hash: string;
  ledger: number;
  /** The contract call's return value, for Soroban transactions. */
  returnValue?: xdr.ScVal;
}

/**
 * Submits a signed transaction through Stellar RPC and waits until it is in a
 * ledger. Throws SUBMISSION_FAILED if the network rejects it outright,
 * TRANSACTION_FAILED if it is applied but fails, and TRANSACTION_TIMEOUT if it is
 * not seen within `attempts` polls (one per second).
 */
export async function submitTransaction(
  server: rpc.Server,
  transaction: Transaction | FeeBumpTransaction,
  { attempts = 30 }: { attempts?: number } = {},
): Promise<SubmitResult> {
  const sent = await server.sendTransaction(transaction);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new StellarError(
      "SUBMISSION_FAILED",
      sent.status === "ERROR"
        ? `Transaction rejected: ${resultCode(sent.errorResult)}`
        : "Transaction not accepted: the network is busy, try again later",
      {
        hash: sent.hash,
        status: sent.status,
        resultCode: resultCode(sent.errorResult),
        resultXdr: sent.errorResult?.toXdr("base64"),
      },
    );
  }

  // PENDING, or DUPLICATE when this exact transaction was already sent.
  const result = await server.pollTransaction(sent.hash, { attempts });
  switch (result.status) {
    case rpc.Api.GetTransactionStatus.SUCCESS:
      return {
        hash: sent.hash,
        ledger: result.ledger,
        ...(result.returnValue && { returnValue: result.returnValue }),
      };
    case rpc.Api.GetTransactionStatus.FAILED:
      throw new StellarError(
        "TRANSACTION_FAILED",
        `Transaction failed: ${resultCode(result.resultXdr)}`,
        {
          hash: sent.hash,
          ledger: result.ledger,
          resultCode: resultCode(result.resultXdr),
          resultXdr: result.resultXdr.toXdr("base64"),
        },
      );
    case rpc.Api.GetTransactionStatus.NOT_FOUND:
      throw new StellarError(
        "TRANSACTION_TIMEOUT",
        `Transaction ${sent.hash} was not found after ${String(attempts)} attempts`,
        { hash: sent.hash },
      );
  }
}

/** The transaction result code, e.g. "txBadSeq" or "txFailed". */
function resultCode(result: xdr.TransactionResult | undefined): string {
  return result?.result.type ?? "unknown";
}
