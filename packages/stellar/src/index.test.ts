import {
  Account,
  Keypair,
  Networks,
  Operation,
  rpc,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  buildTransaction,
  buildUsdcTrustlineTransaction,
  createKeypair,
  fromStroops,
  fundWithFriendbot,
  getNetworkConfig,
  hasTrustline,
  readBalances,
  StellarError,
  submitTransaction,
  toStroops,
  USDC_ISSUERS,
  usdcAsset,
} from "./index.js";

const testnet = getNetworkConfig("testnet");
const source = () => new Account(Keypair.random().publicKey(), "100");

function expectStellarError(fn: () => unknown, code: StellarError["code"]) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(StellarError);
    expect((error as StellarError).code).toBe(code);
    return;
  }
  expect.fail(`expected StellarError ${code}`);
}

describe("network config", () => {
  it("defaults to testnet and selects mainnet by name", () => {
    expect(getNetworkConfig().network).toBe("testnet");
    expect(getNetworkConfig(undefined).networkPassphrase).toBe(
      Networks.TESTNET,
    );
    expect(getNetworkConfig("mainnet")).toMatchObject({
      networkPassphrase: Networks.PUBLIC,
      horizonUrl: "https://horizon.stellar.org",
      friendbotUrl: null,
    });
    expect(testnet.friendbotUrl).toBe("https://friendbot.stellar.org");
  });

  it("rejects unknown networks instead of falling back", () => {
    expect(() => getNetworkConfig("pubnet")).toThrow();
    expect(() => getNetworkConfig("")).toThrow();
  });
});

describe("amounts", () => {
  it("converts display strings to stroops exactly", () => {
    expect(toStroops("1")).toBe("10000000");
    expect(toStroops("1.5")).toBe("15000000");
    expect(toStroops("0.0000001")).toBe("1");
    expect(toStroops("0")).toBe("0");
    expect(toStroops("100.0000000")).toBe("1000000000");
    // 0.1 + 0.2 in floating point is 0.30000000000000004.
    expect(BigInt(toStroops("0.1")) + BigInt(toStroops("0.2"))).toBe(
      BigInt(toStroops("0.3")),
    );
    expect(toStroops("922337203685.4775807")).toBe("9223372036854775807");
  });

  it("converts stroops to display strings", () => {
    expect(fromStroops("15000000")).toBe("1.5");
    expect(fromStroops("10000000")).toBe("1");
    expect(fromStroops(1n)).toBe("0.0000001");
    expect(fromStroops("0")).toBe("0");
    expect(fromStroops("9223372036854775807")).toBe("922337203685.4775807");
  });

  it("refuses input it would have to round or guess", () => {
    for (const bad of [
      "1.00000001",
      "-1",
      "1e7",
      "1,000",
      " 1",
      ".5",
      "1.",
      "",
      "922337203685.4775808",
    ]) {
      expectStellarError(() => toStroops(bad), "INVALID_AMOUNT");
    }
    for (const bad of ["-1", "1.5", "abc", "9223372036854775808"]) {
      expectStellarError(() => fromStroops(bad), "INVALID_AMOUNT");
    }
    expectStellarError(() => fromStroops(-1n), "INVALID_AMOUNT");
  });
});

describe("USDC", () => {
  it("uses Circle's issuer for each network", () => {
    expect(usdcAsset("testnet").getIssuer()).toBe(USDC_ISSUERS.testnet);
    expect(usdcAsset("mainnet").getIssuer()).toBe(
      "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    );
    expect(usdcAsset("mainnet").getCode()).toBe("USDC");
  });
});

describe("balances and trustlines", () => {
  const native = { asset_type: "native", balance: "9999.5000000" };
  const usdc = {
    asset_type: "credit_alphanum4",
    asset_code: "USDC",
    asset_issuer: USDC_ISSUERS.testnet,
    balance: "12.3400000",
    limit: "922337203685.4775807",
  };
  const fakeUsdc = { ...usdc, asset_issuer: Keypair.random().publicKey() };

  it("reads XLM and USDC in stroops", () => {
    expect(readBalances({ balances: [native, usdc] }, "testnet")).toEqual({
      xlm: { amount: "99995000000", currency: "XLM" },
      usdc: { amount: "123400000", currency: "USDC" },
    });
  });

  it("reports no USDC without a trustline to Circle's issuer", () => {
    const account = { balances: [native, fakeUsdc] };
    expect(readBalances(account, "testnet").usdc).toBeNull();
    expect(hasTrustline(account, usdcAsset("testnet"))).toBe(false);
    expect(
      hasTrustline({ balances: [native, usdc] }, usdcAsset("testnet")),
    ).toBe(true);
    // Same code, other network's issuer.
    expect(
      hasTrustline({ balances: [native, usdc] }, usdcAsset("mainnet")),
    ).toBe(false);
  });

  it("rejects malformed Horizon data", () => {
    expectStellarError(
      () => readBalances({ balances: [{ balance: 5 }] }, "testnet"),
      "INVALID_RESPONSE",
    );
    expectStellarError(
      () => readBalances({ balances: [usdc] }, "testnet"),
      "INVALID_RESPONSE",
    );
  });
});

describe("transactions", () => {
  it("builds an unsigned transaction for the configured network", () => {
    const account = source();
    const tx = buildUsdcTrustlineTransaction(account, testnet);
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    expect(tx.source).toBe(account.accountId());
    expect(tx.sequence).toBe("101");
    expect(tx.fee).toBe("100");
    expect(tx.signatures).toHaveLength(0);
    expect(tx.operations).toHaveLength(1);
    expect(tx.operations[0]).toMatchObject({
      type: "changeTrust",
      line: { code: "USDC", issuer: USDC_ISSUERS.testnet },
    });
    expect(tx.timeBounds?.maxTime).not.toBe("0");
  });

  it("applies fee, timeout and the mainnet passphrase", () => {
    const tx = buildTransaction({
      source: source(),
      config: getNetworkConfig("mainnet"),
      operations: [Operation.changeTrust({ asset: usdcAsset("mainnet") })],
      fee: "250",
      timeoutSeconds: 60,
    });
    expect(tx.networkPassphrase).toBe(Networks.PUBLIC);
    expect(tx.fee).toBe("250");
    const { minTime, maxTime } = tx.timeBounds ?? {};
    expect(Number(maxTime) - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(
      60,
    );
    expect(minTime).toBe("0");
  });

  it("maps submission outcomes to typed results and errors", async () => {
    const tx = buildUsdcTrustlineTransaction(source(), testnet);
    const fakeServer = (
      sent: { status: string },
      polled: { status: rpc.Api.GetTransactionStatus; ledger?: number },
    ) =>
      ({
        sendTransaction: () => Promise.resolve({ hash: "abc", ...sent }),
        pollTransaction: () => Promise.resolve(polled),
      }) as unknown as rpc.Server;

    await expect(
      submitTransaction(
        fakeServer(
          { status: "PENDING" },
          { status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: 42 },
        ),
        tx,
      ),
    ).resolves.toEqual({ hash: "abc", ledger: 42 });

    await expect(
      submitTransaction(
        fakeServer(
          { status: "TRY_AGAIN_LATER" },
          { status: rpc.Api.GetTransactionStatus.NOT_FOUND },
        ),
        tx,
      ),
    ).rejects.toMatchObject({ code: "SUBMISSION_FAILED" });

    await expect(
      submitTransaction(
        fakeServer(
          { status: "PENDING" },
          { status: rpc.Api.GetTransactionStatus.NOT_FOUND },
        ),
        tx,
        { attempts: 1 },
      ),
    ).rejects.toMatchObject({ code: "TRANSACTION_TIMEOUT" });
  });
});

describe("keypairs", () => {
  it("creates distinct random keypairs", () => {
    const a = createKeypair();
    expect(a.publicKey()).toMatch(/^G[A-Z2-7]{55}$/);
    expect(createKeypair().publicKey()).not.toBe(a.publicKey());
  });

  it("refuses Friendbot on mainnet without calling the network", async () => {
    await expect(
      fundWithFriendbot(
        createKeypair().publicKey(),
        getNetworkConfig("mainnet"),
      ),
    ).rejects.toMatchObject({ code: "FRIENDBOT_UNAVAILABLE" });
  });
});
