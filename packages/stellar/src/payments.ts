import type { Horizon } from "@stellar/stellar-sdk";
import { z } from "zod";
import { toStroops } from "./amount.js";
import { StellarError } from "./errors.js";

/** Operation types that can deliver an asset into an account. */
const PAYMENT_TYPES = new Set([
  "payment",
  "path_payment_strict_receive",
  "path_payment_strict_send",
]);

/** The fields we use from a Horizon payments record joined with its transaction. */
const PaymentRecordSchema = z.looseObject({
  id: z.string().regex(/^\d{1,20}$/),
  paging_token: z.string().min(1),
  type: z.string(),
  transaction_successful: z.boolean(),
  transaction_hash: z.string().regex(/^[a-f0-9]{64}$/),
  created_at: z.string(),
  // Only on payment-type operations:
  from: z.string().optional(),
  to: z.string().optional(),
  amount: z.string().optional(),
  asset_type: z.string().optional(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  // The joined transaction (?join=transactions); the SDK names it transaction_attr.
  transaction_attr: z
    .looseObject({
      memo_type: z.string(),
      memo: z.string().optional(),
    })
    .optional(),
});

/** One operation on the account's payment history, already validated. */
export interface IncomingPayment {
  /** Horizon operation id: unique and stable, so it makes recording idempotent. */
  operationId: string;
  pagingToken: string;
  txHash: string;
  createdAt: Date;
  /** False for operations that are not an asset arriving in `account` (skip them). */
  isIncoming: boolean;
  from: string | null;
  /** Amount in stroops (7 decimals), as Money.amount expects. */
  amount: string | null;
  assetCode: string | null;
  assetIssuer: string | null;
  /** Text memo, if the transaction had one; other memo types are null. */
  memo: string | null;
}

export interface PaymentsPage {
  payments: IncomingPayment[];
  /** Paging token to resume from: the last record's, or the input cursor if none. */
  nextCursor: string | null;
}

/**
 * The account's payment operations after `cursor`, oldest first. Callers apply each one
 * and then store nextCursor. Only successful operations are returned; anything that is
 * not an asset arriving in `account` comes back with isIncoming false, so the cursor
 * still moves past it.
 */
export async function listPayments(
  horizon: Horizon.Server,
  account: string,
  cursor: string | null,
  limit = 100,
): Promise<PaymentsPage> {
  let builder = horizon
    .payments()
    .forAccount(account)
    .order("asc")
    .limit(limit)
    .join("transactions");
  if (cursor !== null) builder = builder.cursor(cursor);
  const page = await builder.call();

  const parsed = z.array(PaymentRecordSchema).safeParse(page.records);
  if (!parsed.success) {
    throw new StellarError(
      "INVALID_RESPONSE",
      "Horizon returned malformed payment records",
      { issues: parsed.error.issues },
    );
  }
  const payments = parsed.data
    .filter((record) => record.transaction_successful)
    .map((record): IncomingPayment => {
      const isIncoming =
        PAYMENT_TYPES.has(record.type) &&
        record.to === account &&
        record.amount !== undefined &&
        record.asset_type !== "native";
      const memo =
        record.transaction_attr?.memo_type === "text"
          ? (record.transaction_attr.memo ?? null)
          : null;
      return {
        operationId: record.id,
        pagingToken: record.paging_token,
        txHash: record.transaction_hash,
        createdAt: new Date(record.created_at),
        isIncoming,
        from: record.from ?? null,
        amount:
          isIncoming && record.amount !== undefined
            ? toStroops(record.amount)
            : null,
        assetCode: record.asset_code ?? null,
        assetIssuer: record.asset_issuer ?? null,
        memo,
      };
    });
  const last = parsed.data.at(-1);
  return { payments, nextCursor: last?.paging_token ?? cursor };
}

export interface Sep7PayOptions {
  destination: string;
  /** Stellar decimal string, e.g. "2400.5". */
  amount: string;
  assetCode: string;
  assetIssuer: string;
  memo: string;
  networkPassphrase: string;
}

/**
 * A SEP-7 "pay" URI that wallets open to prefill a payment:
 * https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md
 */
export function buildSep7PayUri(options: Sep7PayOptions): string {
  const params: [string, string][] = [
    ["destination", options.destination],
    ["amount", options.amount],
    ["asset_code", options.assetCode],
    ["asset_issuer", options.assetIssuer],
    ["memo", options.memo],
    ["memo_type", "MEMO_TEXT"],
    ["network_passphrase", options.networkPassphrase],
  ];
  const query = params
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return `web+stellar:pay?${query}`;
}
