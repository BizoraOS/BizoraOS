// Hits the real Stellar testnet (Friendbot, Horizon, RPC), so it is slow and needs the
// network. Excluded from `pnpm test` and CI; run with `pnpm --filter @stellaros/stellar test:testnet`.
import {
  Address,
  Asset,
  Memo,
  Operation,
  scValToNative,
} from "@stellar/stellar-sdk";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildTransaction,
  buildUsdcTrustlineTransaction,
  createHorizonServer,
  createKeypair,
  createRpcServer,
  fundWithFriendbot,
  getNetworkConfig,
  hasTrustline,
  listPayments,
  loadAccount,
  readBalances,
  simulateTransaction,
  submitTransaction,
  usdcAsset,
} from "./index.js";

const config = getNetworkConfig("testnet");
const horizon = createHorizonServer(config);
const server = createRpcServer(config);
const keypair = createKeypair();

describe("testnet", { timeout: 90_000 }, () => {
  beforeAll(async () => {
    const { hash } = await fundWithFriendbot(keypair.publicKey(), config);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  }, 90_000);

  it("reports a missing account as ACCOUNT_NOT_FOUND", async () => {
    await expect(
      loadAccount(horizon, createKeypair().publicKey()),
    ).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
  });

  it("refuses to fund an account twice", async () => {
    await expect(
      fundWithFriendbot(keypair.publicKey(), config),
    ).rejects.toMatchObject({ code: "FRIENDBOT_FAILED" });
  });

  it("reads Friendbot's 10,000 XLM and no USDC trustline", async () => {
    const account = await loadAccount(horizon, keypair.publicKey());
    expect(readBalances(account, "testnet")).toEqual({
      xlm: { amount: "100000000000", currency: "XLM" },
      usdc: null,
    });
    expect(hasTrustline(account, usdcAsset("testnet"))).toBe(false);
  });

  it("adds a USDC trustline", async () => {
    const tx = buildUsdcTrustlineTransaction(
      await loadAccount(horizon, keypair.publicKey()),
      config,
    );
    tx.sign(keypair);
    const result = await submitTransaction(server, tx);
    expect(result.ledger).toBeGreaterThan(0);

    const account = await loadAccount(horizon, keypair.publicKey());
    expect(hasTrustline(account, usdcAsset("testnet"))).toBe(true);
    expect(readBalances(account, "testnet").usdc).toEqual({
      amount: "0",
      currency: "USDC",
    });
  });

  it("simulates a contract call (the XLM contract's balance)", async () => {
    const tx = buildTransaction({
      source: await loadAccount(horizon, keypair.publicKey()),
      config,
      operations: [
        Operation.invokeContractFunction({
          contract: Asset.native().contractId(config.networkPassphrase),
          function: "balance",
          args: [new Address(keypair.publicKey()).toScVal()],
        }),
      ],
    });
    const simulation = await simulateTransaction(server, tx);
    expect(BigInt(simulation.minResourceFee)).toBeGreaterThan(0n);
    const { returnValue } = simulation;
    if (returnValue === undefined) expect.fail("expected a return value");
    // Balance minus the trustline transaction's fee, so just check it is positive.
    expect(scValToNative(returnValue)).toBeGreaterThan(0n);
  });

  it("returns a typed failure for a rejected transaction", async () => {
    const tx = buildUsdcTrustlineTransaction(
      await loadAccount(horizon, keypair.publicKey()),
      config,
    );
    // Unsigned, so the network rejects it before it reaches a ledger.
    await expect(submitTransaction(server, tx)).rejects.toMatchObject({
      code: "SUBMISSION_FAILED",
      details: { resultCode: "txBadAuth" },
    });
  });

  it("lists an incoming asset payment with its memo, and resumes after it", async () => {
    // A throwaway asset from our own issuer: listPayments doesn't filter by issuer.
    const issuer = createKeypair();
    await fundWithFriendbot(issuer.publicKey(), config);
    const asset = new Asset("TEST", issuer.publicKey());

    const trust = buildTransaction({
      source: await loadAccount(horizon, keypair.publicKey()),
      config,
      operations: [Operation.changeTrust({ asset })],
    });
    trust.sign(keypair);
    await submitTransaction(server, trust);

    const pay = buildTransaction({
      source: await loadAccount(horizon, issuer.publicKey()),
      config,
      operations: [
        Operation.payment({
          destination: keypair.publicKey(),
          asset,
          amount: "12.5",
        }),
      ],
      memo: Memo.text("SOS-TEST1234"),
    });
    pay.sign(issuer);
    const { hash } = await submitTransaction(server, pay);

    const page = await listPayments(horizon, keypair.publicKey(), null);
    const incoming = page.payments.filter((payment) => payment.isIncoming);
    expect(incoming).toEqual([
      expect.objectContaining({
        txHash: hash,
        from: issuer.publicKey(),
        amount: "125000000",
        assetCode: "TEST",
        assetIssuer: issuer.publicKey(),
        memo: "SOS-TEST1234",
      }),
    ]);
    // Friendbot's create_account is listed too, but not as incoming.
    expect(page.payments.length).toBeGreaterThan(incoming.length);

    const after = await listPayments(
      horizon,
      keypair.publicKey(),
      page.nextCursor,
    );
    expect(after.payments).toEqual([]);
    expect(after.nextCursor).toBe(page.nextCursor);
  });
});
