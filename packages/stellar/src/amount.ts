import { StellarError } from "./errors.js";

/** Stellar amounts have 7 decimal places: 1 XLM (or 1 USDC) = 10,000,000 stroops. */
export const STELLAR_DECIMALS = 7;

/** Amounts are signed 64-bit integers on the ledger. */
const MAX_STROOPS = 2n ** 63n - 1n;

const DISPLAY_AMOUNT = /^(\d+)(?:\.(\d{1,7}))?$/;

/**
 * Display string -> stroops, as the integer string used by `Money.amount`.
 * Exact, with no floating point: "1.5" -> "15000000", "0.0000001" -> "1".
 * Throws on negatives, more than 7 decimals, exponents, separators or overflow,
 * rather than silently rounding.
 */
export function toStroops(amount: string): string {
  const match = DISPLAY_AMOUNT.exec(amount);
  if (!match) {
    throw new StellarError(
      "INVALID_AMOUNT",
      `Invalid amount "${amount}": expected a non-negative decimal with at most ${String(STELLAR_DECIMALS)} decimal places`,
    );
  }
  const [, whole = "0", fraction = ""] = match;
  const stroops =
    BigInt(whole) * 10n ** BigInt(STELLAR_DECIMALS) +
    BigInt(fraction.padEnd(STELLAR_DECIMALS, "0"));
  if (stroops > MAX_STROOPS) {
    throw new StellarError(
      "INVALID_AMOUNT",
      `Amount "${amount}" exceeds the Stellar maximum`,
    );
  }
  return stroops.toString();
}

/**
 * Stroops -> display string, the format Stellar operations accept:
 * "15000000" -> "1.5", "10000000" -> "1", "1" -> "0.0000001".
 */
export function fromStroops(stroops: string | bigint): string {
  if (typeof stroops === "string" && !/^\d+$/.test(stroops)) {
    throw new StellarError(
      "INVALID_AMOUNT",
      `Invalid stroops "${stroops}": expected a non-negative integer string`,
    );
  }
  const value = BigInt(stroops);
  if (value < 0n || value > MAX_STROOPS) {
    throw new StellarError(
      "INVALID_AMOUNT",
      `Stroops out of range: ${value.toString()}`,
    );
  }
  const padded = value.toString().padStart(STELLAR_DECIMALS + 1, "0");
  const whole = padded.slice(0, -STELLAR_DECIMALS);
  const fraction = padded.slice(-STELLAR_DECIMALS).replace(/0+$/, "");
  return fraction === "" ? whole : `${whole}.${fraction}`;
}
