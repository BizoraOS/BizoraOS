import type { Money } from "@stellaros/types";

/** The amount in `currency` from a per-currency list; zero if there is none. */
export function amountIn(list: readonly Money[], currency: string): Money {
  return (
    list.find((money) => money.currency === currency) ?? {
      amount: "0",
      currency,
    }
  );
}

/**
 * Percent change from `previous` to `current`, to one decimal, for display only.
 * Null when there was nothing to compare with (previous is zero), since "+∞%" means
 * nothing to anyone.
 */
export function percentChange(
  current: Money | number,
  previous: Money | number,
): number | null {
  const now =
    typeof current === "number" ? BigInt(current) : BigInt(current.amount);
  const then =
    typeof previous === "number" ? BigInt(previous) : BigInt(previous.amount);
  if (then === 0n) return now === 0n ? 0 : null;
  const tenths = ((now - then) * 1000n) / (then < 0n ? -then : then);
  return Number(tenths) / 10;
}
