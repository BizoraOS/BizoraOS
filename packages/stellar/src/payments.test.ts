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
