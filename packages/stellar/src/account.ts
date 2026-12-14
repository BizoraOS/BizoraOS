import { NotFoundError, type Asset, type Horizon } from "@stellar/stellar-sdk";
import type { Money } from "@stellaros/types";
import { z } from "zod";
import { toStroops } from "./amount.js";
import { USDC_CODE, usdcAsset } from "./assets.js";
import { StellarError } from "./errors.js";
import type { StellarNetwork } from "./network.js";

/** Throws ACCOUNT_NOT_FOUND when the account does not exist (e.g. not yet funded). */
export async function loadAccount(
  horizon: Horizon.Server,
  publicKey: string,
): Promise<Horizon.AccountResponse> {
  try {
    return await horizon.loadAccount(publicKey);
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new StellarError(
        "ACCOUNT_NOT_FOUND",
        `Stellar account ${publicKey} does not exist`,
        { publicKey },
        { cause: error },
      );
    }
    throw error;
  }
}

/** Only the fields we read from Horizon's balance lines; other fields pass through. */
const BalanceLineSchema = z.looseObject({
  asset_type: z.string(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  balance: z.string(),
});
const BalancesSchema = z.array(BalanceLineSchema);
type BalanceLine = z.infer<typeof BalanceLineSchema>;

export interface Balances {
  xlm: Money;
  /** null when the account has no USDC trustline, so it cannot hold USDC yet. */
  usdc: Money | null;
}

/**
 * XLM and USDC balances in stroops, from a loaded account. Pure: pass the result
 * of `loadAccount`. Ignores USDC issued by anyone but Circle.
 */
export function readBalances(
  account: { balances: unknown },
  network: StellarNetwork,
): Balances {
  const lines = parseBalances(account.balances);
  const native = lines.find((line) => line.asset_type === "native");
  if (native === undefined) {
    throw new StellarError(
      "INVALID_RESPONSE",
      "Horizon returned an account without a native balance",
    );
  }
  const usdc = findLine(lines, usdcAsset(network));
  return {
    xlm: { amount: toStroops(native.balance), currency: "XLM" },
    usdc:
      usdc === undefined
        ? null
        : { amount: toStroops(usdc.balance), currency: USDC_CODE },
  };
}

/** Whether a loaded account trusts `asset` (true for native XLM). */
export function hasTrustline(
  account: { balances: unknown },
  asset: Asset,
): boolean {
  if (asset.isNative()) return true;
  return findLine(parseBalances(account.balances), asset) !== undefined;
}

function parseBalances(balances: unknown): BalanceLine[] {
  const result = BalancesSchema.safeParse(balances);
  if (!result.success) {
    throw new StellarError(
      "INVALID_RESPONSE",
      "Horizon returned malformed account balances",
      { issues: result.error.issues },
    );
  }
  return result.data;
}

function findLine(lines: BalanceLine[], asset: Asset): BalanceLine | undefined {
  return lines.find(
    (line) =>
      line.asset_code === asset.getCode() &&
      line.asset_issuer === asset.getIssuer(),
  );
}
