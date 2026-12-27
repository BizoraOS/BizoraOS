import type { Money } from "@stellaros/types";

/** Stellar assets are not ISO 4217 currencies; Intl does not know their decimals. */
const ASSET_DIGITS: Readonly<Record<string, number>> = { USDC: 7, XLM: 7 };

/** Decimal places of the currency's minor unit: USD 2, JPY 0, USDC 7 (Stellar). */
export function minorUnitDigits(currency: string): number {
  if (Object.hasOwn(ASSET_DIGITS, currency)) {
    return ASSET_DIGITS[currency] ?? 0;
  }
  // Throws RangeError for codes that are neither ISO 4217 nor a known asset.
  const options = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return options.maximumFractionDigits ?? 2;
}

/**
 * Formats money for display without floating point: the minor units are turned into
 * an exact decimal string, which Intl.NumberFormat formats losslessly.
 *   formatMoney({ amount: "123456", currency: "USD" }) -> "$1,234.56"
 *   formatMoney({ amount: "15000000", currency: "USDC" }) -> "1.50 USDC"
 */
export function formatMoney(money: Money, locale = "en-US"): string {
  const digits = minorUnitDigits(money.currency);
  const value = toDecimalString(
    BigInt(money.amount),
    digits,
  ) as Intl.StringNumericLiteral;

  if (Object.hasOwn(ASSET_DIGITS, money.currency)) {
    const number = new Intl.NumberFormat(locale, {
      minimumFractionDigits: Math.min(2, digits),
      maximumFractionDigits: digits,
    }).format(value);
    return `${number} ${money.currency}`;
  }
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: money.currency,
  }).format(value);
}

/**
 * A decimal string typed by a person -> Money, exactly: parseMoney("2,400.5", "USD")
 * -> { amount: "240050", currency: "USD" }. Commas are ignored. Returns null for
 * anything that isn't a non-negative number with at most the currency's decimals.
 */
export function parseMoney(input: string, currency: string): Money | null {
  const digits = minorUnitDigits(currency);
  const match = /^(\d+)(?:\.(\d*))?$/.exec(input.trim().replaceAll(",", ""));
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  if (fraction.length > digits) return null;
  const minor =
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.padEnd(digits, "0") || "0");
  return withAmount({ amount: "0", currency }, minor);
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return withAmount(a, BigInt(a.amount) + BigInt(b.amount));
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return withAmount(a, BigInt(a.amount) - BigInt(b.amount));
}

/** Multiplies by a whole number (e.g. quantity x unit price). */
export function multiplyMoney(money: Money, factor: number | bigint): Money {
  if (typeof factor === "number" && !Number.isSafeInteger(factor)) {
    throw new RangeError(
      `Factor must be a safe integer, got ${String(factor)}`,
    );
  }
  return withAmount(money, BigInt(money.amount) * BigInt(factor));
}

/** -1, 0 or 1, for sorting and comparisons. */
export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  const diff = BigInt(a.amount) - BigInt(b.amount);
  if (diff === 0n) return 0;
  return diff < 0n ? -1 : 1;
}

function withAmount(money: Money, amount: bigint): Money {
  return { amount: amount.toString(), currency: money.currency };
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

/** 123456n with 2 digits -> "1234.56"; -5n with 2 digits -> "-0.05". */
function toDecimalString(minor: bigint, digits: number): string {
  const sign = minor < 0n ? "-" : "";
  const abs = (minor < 0n ? -minor : minor).toString();
  if (digits === 0) return `${sign}${abs}`;
  const padded = abs.padStart(digits + 1, "0");
  return `${sign}${padded.slice(0, -digits)}.${padded.slice(-digits)}`;
}
