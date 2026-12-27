import { describe, expect, it } from "vitest";
import { calculateInvoiceTotals } from "./invoice-totals.js";

const usd = (amount: string) => ({ amount, currency: "USD" });

describe("calculateInvoiceTotals", () => {
  it("multiplies decimal quantities and rounds half-up per line", () => {
    const totals = calculateInvoiceTotals("USD", [
      { quantity: "2.5", unitPrice: usd("1999"), taxRateBps: 0 },
      { quantity: "0.333", unitPrice: usd("100"), taxRateBps: 0 },
    ]);
    // 2.5 x 19.99 = 49.975 -> 49.98; 0.333 x 1.00 = 0.333 -> 0.33
    expect(totals.lineTotals).toEqual([usd("4998"), usd("33")]);
    expect(totals.subtotal).toEqual(usd("5031"));
    expect(totals.total).toEqual(usd("5031"));
  });

  it("charges tax per line and takes the discount off the subtotal", () => {
    const totals = calculateInvoiceTotals(
      "USD",
      [{ quantity: "1", unitPrice: usd("10000"), taxRateBps: 750 }],
      usd("1000"),
    );
    expect(totals).toEqual({
      lineTotals: [usd("10000")],
      subtotal: usd("10000"),
      discountTotal: usd("1000"),
      taxTotal: usd("750"),
      total: usd("9750"),
    });
  });

  it("works in USDC's 7 decimals", () => {
    const totals = calculateInvoiceTotals("USDC", [
      {
        quantity: "3",
        unitPrice: { amount: "8000000000", currency: "USDC" },
        taxRateBps: 0,
      },
    ]);
    expect(totals.total).toEqual({ amount: "24000000000", currency: "USDC" });
  });

  it("refuses mixed currencies and discounts above the subtotal", () => {
    expect(() =>
      calculateInvoiceTotals("USDC", [
        { quantity: "1", unitPrice: usd("100"), taxRateBps: 0 },
      ]),
    ).toThrow(TypeError);
    expect(() =>
      calculateInvoiceTotals(
        "USD",
        [{ quantity: "1", unitPrice: usd("100"), taxRateBps: 0 }],
        usd("101"),
      ),
    ).toThrow(RangeError);
  });
});

describe("parseMoney", async () => {
  const { parseMoney } = await import("./money.js");
  it("parses typed decimals exactly into minor units", () => {
    expect(parseMoney("2,400.5", "USD")).toEqual(usd("240050"));
    expect(parseMoney("19.99", "USD")).toEqual(usd("1999"));
    expect(parseMoney("1.5", "USDC")).toEqual({
      amount: "15000000",
      currency: "USDC",
    });
  });
  it("rejects too many decimals, negatives and junk", () => {
    expect(parseMoney("1.999", "USD")).toBeNull();
    expect(parseMoney("-1", "USD")).toBeNull();
    expect(parseMoney("abc", "USD")).toBeNull();
    expect(parseMoney("", "USD")).toBeNull();
  });
});
