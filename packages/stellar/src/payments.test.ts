import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { buildSep7PayUri } from "./payments.js";

describe("buildSep7PayUri", () => {
  it("builds a percent-encoded SEP-7 pay URI with a text memo", () => {
    expect(
      buildSep7PayUri({
        destination: "GDEST",
        amount: "2400.5",
        assetCode: "USDC",
        assetIssuer: "GISSUER",
        memo: "SOS-7K3F9Q2M",
        networkPassphrase: Networks.TESTNET,
      }),
    ).toBe(
      "web+stellar:pay?destination=GDEST&amount=2400.5&asset_code=USDC&asset_issuer=GISSUER&memo=SOS-7K3F9Q2M&memo_type=MEMO_TEXT&network_passphrase=Test%20SDF%20Network%20%3B%20September%202015",
    );
  });
});

describe("paymentFailure", () => {
  it("names the reasons a payer can fix", async () => {
    const { paymentFailure } = await import("./usdc-payment.js");
    const op = (code: string) => ({
      transaction: "tx_failed",
      operations: [code],
    });
    expect(paymentFailure(op("op_src_no_trust"))).toBe("PAYER_NO_USDC");
    expect(paymentFailure(op("op_underfunded"))).toBe("INSUFFICIENT_USDC");
    expect(paymentFailure(op("op_no_trust"))).toBe("DESTINATION_NO_TRUSTLINE");
    expect(paymentFailure({ transaction: "tx_insufficient_balance" })).toBe(
      "INSUFFICIENT_XLM_FOR_FEES",
    );
    expect(paymentFailure({ transaction: "tx_bad_seq" })).toBe("OTHER");
  });
});
