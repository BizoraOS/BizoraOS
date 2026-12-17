import { describe, expect, it } from "vitest";
import { amountIn, percentChange } from "./summary-math";

const usdc = (minor: string) => ({ amount: minor, currency: "USDC" });

describe("amountIn", () => {
  it("picks the currency, or zero in it", () => {
    const list = [{ amount: "100", currency: "USD" }, usdc("5")];
    expect(amountIn(list, "USDC")).toEqual(usdc("5"));
    expect(amountIn([], "USDC")).toEqual(usdc("0"));
  });
});

describe("percentChange", () => {
  it("compares money exactly, to one decimal", () => {
    expect(percentChange(usdc("1250"), usdc("1000"))).toBe(25);
    expect(percentChange(usdc("1000"), usdc("3000"))).toBe(-66.6);
    expect(percentChange(usdc("1000"), usdc("1000"))).toBe(0);
    // Beyond Number's safe range, still exact.
    expect(
      percentChange(usdc("90000000000000000000"), usdc("60000000000000000000")),
    ).toBe(50);
  });

  it("has nothing to say when last month was zero", () => {
    expect(percentChange(usdc("500"), usdc("0"))).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(3, 2)).toBe(50);
  });

  it("measures against the size of a negative previous value", () => {
    expect(percentChange(usdc("-50"), usdc("-100"))).toBe(50);
  });
});
