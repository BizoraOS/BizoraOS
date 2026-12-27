import type { Money } from "@stellaros/types";
import { addMoney, subtractMoney } from "./money.js";

/** A line as entered: quantity is a decimal string with up to 3 places ("2.5"). */
export interface TotalsLineInput {
  quantity: string;
  unitPrice: Money;
  /** Basis points: 750 = 7.5%. */
  taxRateBps: number;
}

export interface InvoiceTotals {
  lineTotals: Money[];
  subtotal: Money;
  discountTotal: Money;
  taxTotal: Money;
  total: Money;
}

/**
 * Invoice totals in integer minor units, never floating point (docs/api/api-spec.md,
 * calculateInvoiceTotals). Each line total is quantity x unit price and each line's tax
 * is its total x rate, both rounded half-up to the minor unit. The discount comes off
 * the subtotal; tax is charged on the line totals before the discount.
 * Throws TypeError if any amount is not in `currency`, or the discount exceeds the subtotal.
 */
export function calculateInvoiceTotals(
  currency: string,
  lines: readonly TotalsLineInput[],
  discount?: Money,
): InvoiceTotals {
  const zero: Money = { amount: "0", currency };
  const lineTotals = lines.map((line) => {
    if (line.unitPrice.currency !== currency) {
      throw new TypeError(
        `Currency mismatch: ${line.unitPrice.currency} vs ${currency}`,
      );
    }
    const thousandths = quantityInThousandths(line.quantity);
    return withAmount(
      currency,
      divideHalfUp(BigInt(line.unitPrice.amount) * thousandths, 1000n),
    );
  });
  const subtotal = lineTotals.reduce(addMoney, zero);
  const taxTotal = lineTotals.reduce(
    (sum, lineTotal, index) =>
      addMoney(
        sum,
        withAmount(
          currency,
          divideHalfUp(
            BigInt(lineTotal.amount) * BigInt(lines[index]?.taxRateBps ?? 0),
            10_000n,
          ),
        ),
      ),
    zero,
  );
  const discountTotal = discount ?? zero;
  if (BigInt(discountTotal.amount) > BigInt(subtotal.amount)) {
    throw new RangeError("Discount exceeds the subtotal");
  }
  return {
    lineTotals,
    subtotal,
    discountTotal,
    taxTotal,
    total: addMoney(subtractMoney(subtotal, discountTotal), taxTotal),
  };
}

/** "2.5" -> 2500n. Accepts up to 3 decimal places. */
function quantityInThousandths(quantity: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(quantity);
  if (!match) throw new RangeError(`Invalid quantity "${quantity}"`);
  const [, whole = "0", fraction = ""] = match;
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"));
}

/** Non-negative numerator / denominator, rounded half-up. */
function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) {
    return -divideHalfUp(-numerator, denominator);
  }
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function withAmount(currency: string, amount: bigint): Money {
  return { amount: amount.toString(), currency };
}
