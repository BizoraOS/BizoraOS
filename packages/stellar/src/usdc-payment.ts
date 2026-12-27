import {
  type Horizon,
  Memo,
  Operation,
  TransactionBuilder,
  type TransactionSource,
  type Transaction,
} from "@stellar/stellar-sdk";
import { z } from "zod";
import { usdcAsset } from "./assets.js";
import { StellarError } from "./errors.js";
import type { NetworkConfig } from "./network.js";
import { buildTransaction } from "./transaction.js";

export interface UsdcPaymentOptions {
  destination: string;
  /** Stellar decimal string, e.g. "2400.5". */
  amount: string;
  /** Text memo, e.g. the invoice's payment reference. */
  memo: string;
}

/** An unsigned USDC payment from `source`, e.g. for Freighter to sign. */
export function buildUsdcPaymentTransaction(
  source: TransactionSource,
  config: NetworkConfig,
  options: UsdcPaymentOptions,
): Transaction {
  return buildTransaction({
    source,
    config,
    operations: [
      Operation.payment({
        destination: options.destination,
        asset: usdcAsset(config.network),
        amount: options.amount,
      }),
    ],
    memo: Memo.text(options.memo),
  });
}

const HorizonErrorSchema = z.object({
  response: z.object({
    data: z.object({
      extras: z.object({
        result_codes: z.object({
          transaction: z.string(),
          operations: z.array(z.string()).optional(),
        }),
      }),
    }),
  }),
});

/** Why a payment failed, for people (docs/design/ux.md, Microcopy). */
export type PaymentFailure =
  | "PAYER_NO_USDC"
  | "INSUFFICIENT_USDC"
  | "INSUFFICIENT_XLM_FOR_FEES"
  | "DESTINATION_NO_TRUSTLINE"
  | "DESTINATION_MISSING"
  | "EXPIRED"
  | "OTHER";

/** Maps Horizon result codes to a PaymentFailure. */
export function paymentFailure(codes: {
  transaction: string;
  operations?: readonly string[];
}): PaymentFailure {
  const ops = codes.operations ?? [];
  if (ops.includes("op_src_no_trust")) return "PAYER_NO_USDC";
  if (ops.includes("op_underfunded")) return "INSUFFICIENT_USDC";
  if (ops.includes("op_no_trust") || ops.includes("op_not_authorized")) {
    return "DESTINATION_NO_TRUSTLINE";
  }
  if (ops.includes("op_no_destination")) return "DESTINATION_MISSING";
  if (
    codes.transaction === "tx_insufficient_balance" ||
    codes.transaction === "tx_insufficient_fee"
  ) {
    return "INSUFFICIENT_XLM_FOR_FEES";
  }
  if (codes.transaction === "tx_too_late") return "EXPIRED";
  return "OTHER";
}

/**
 * Submits a signed classic transaction (XDR) through Horizon and waits for the result.
 * Throws TRANSACTION_FAILED with details { resultCodes, failure } when the network
 * rejects it.
 */
export async function submitSignedXdr(
  horizon: Horizon.Server,
  signedXdr: string,
  config: NetworkConfig,
): Promise<{ hash: string; ledger: number }> {
  const transaction = TransactionBuilder.fromXdr(
    signedXdr,
    config.networkPassphrase,
  );
  try {
    const result = await horizon.submitTransaction(transaction);
    return { hash: result.hash, ledger: result.ledger };
  } catch (error) {
    const parsed = HorizonErrorSchema.safeParse(error);
    if (!parsed.success) throw error;
    const resultCodes = parsed.data.response.data.extras.result_codes;
    throw new StellarError(
      "TRANSACTION_FAILED",
      `Transaction failed: ${resultCodes.transaction} ${(resultCodes.operations ?? []).join(",")}`,
      { resultCodes, failure: paymentFailure(resultCodes) },
      { cause: error },
    );
  }
}
