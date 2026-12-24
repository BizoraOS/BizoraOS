import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  buildOwnershipChallenge,
  CHALLENGE_TTL_SECONDS,
  challengeHash,
  parseTransaction,
  verifyOwnershipChallenge,
} from "./challenge.js";
import { createKeypair, rawSeed, signWithSeed } from "./keypair.js";
import { getNetworkConfig } from "./network.js";

const config = getNetworkConfig("testnet");
const now = new Date("2026-12-24T12:00:00Z");
const nonce = "A".repeat(64);

function issue(publicKey: string) {
  return buildOwnershipChallenge({
    publicKey,
    nonce,
    homeDomain: "stellaros.app",
    config,
    now,
  });
}

function sign(xdr: string, keypair: Keypair): string {
  const transaction = TransactionBuilder.fromXdr(xdr, config.networkPassphrase);
  transaction.sign(keypair);
  return transaction.toXdr();
}

describe("ownership challenge", () => {
  const wallet = Keypair.random();

  it("can never be valid on chain: sequence 0, one manage_data operation", () => {
    const challenge = issue(wallet.publicKey());
    const transaction = TransactionBuilder.fromXdr(
      challenge.xdr,
      config.networkPassphrase,
    );
    expect("sequence" in transaction && transaction.sequence).toBe("0");
    expect(transaction.operations).toHaveLength(1);
    expect(transaction.operations[0]?.type).toBe("manageData");
    expect(challenge.expiresAt.getTime() - now.getTime()).toBe(
      CHALLENGE_TTL_SECONDS * 1000,
    );
  });

  it("accepts the issued challenge signed by the wallet", () => {
    const challenge = issue(wallet.publicKey());
    const signedXdr = sign(challenge.xdr, wallet);
    expect(challengeHash(signedXdr, config)).toBe(challenge.hash);
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr,
        expectedHash: challenge.hash,
        publicKey: wallet.publicKey(),
        config,
        now,
      });
    }).not.toThrow();
  });

  it("rejects a signature from another key", () => {
    const challenge = issue(wallet.publicKey());
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: sign(challenge.xdr, Keypair.random()),
        expectedHash: challenge.hash,
        publicKey: wallet.publicKey(),
        config,
        now,
      });
    }).toThrow(expect.objectContaining({ code: "SIGNATURE_INVALID" }));
  });

  it("rejects an unsigned challenge", () => {
    const challenge = issue(wallet.publicKey());
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: challenge.xdr,
        expectedHash: challenge.hash,
        publicKey: wallet.publicKey(),
        config,
        now,
      });
    }).toThrow(expect.objectContaining({ code: "SIGNATURE_INVALID" }));
  });

  it("rejects a transaction that is not the issued challenge", () => {
    const issued = issue(wallet.publicKey());
    const other = buildOwnershipChallenge({
      publicKey: wallet.publicKey(),
      nonce: "B".repeat(64),
      homeDomain: "stellaros.app",
      config,
      now,
    });
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: sign(other.xdr, wallet),
        expectedHash: issued.hash,
        publicKey: wallet.publicKey(),
        config,
        now,
      });
    }).toThrow(expect.objectContaining({ code: "CHALLENGE_INVALID" }));
  });

  it("rejects an expired challenge", () => {
    const challenge = issue(wallet.publicKey());
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: sign(challenge.xdr, wallet),
        expectedHash: challenge.hash,
        publicKey: wallet.publicKey(),
        config,
        now: new Date(now.getTime() + (CHALLENGE_TTL_SECONDS + 1) * 1000),
      });
    }).toThrow(expect.objectContaining({ code: "CHALLENGE_EXPIRED" }));
  });

  it("rejects garbage and a challenge for another network", () => {
    expect(() => challengeHash("not xdr", config)).toThrow(
      expect.objectContaining({ code: "CHALLENGE_INVALID" }),
    );
    const challenge = issue(wallet.publicKey());
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: sign(challenge.xdr, wallet),
        expectedHash: challenge.hash,
        publicKey: wallet.publicKey(),
        config: getNetworkConfig("mainnet"),
        now,
      });
    }).toThrow(expect.objectContaining({ code: "CHALLENGE_INVALID" }));
  });

  it("rejects an invalid public key or nonce", () => {
    expect(() => issue("GBAD")).toThrow(
      expect.objectContaining({ code: "CHALLENGE_INVALID" }),
    );
    expect(() =>
      buildOwnershipChallenge({
        publicKey: wallet.publicKey(),
        nonce: "short",
        homeDomain: "stellaros.app",
        config,
      }),
    ).toThrow(expect.objectContaining({ code: "CHALLENGE_INVALID" }));
  });
});

describe("signWithSeed", () => {
  it("signs with the key behind a raw seed", () => {
    const keypair = createKeypair();
    const seed = rawSeed(keypair);
    expect(seed).toHaveLength(32);
    const challenge = issue(keypair.publicKey());
    const transaction = parseTransaction(challenge.xdr, config);
    expect(signWithSeed(transaction, seed)).toBe(keypair.publicKey());
    expect(() => {
      verifyOwnershipChallenge({
        signedXdr: transaction.toXdr(),
        expectedHash: challenge.hash,
        publicKey: keypair.publicKey(),
        config,
        now,
      });
    }).not.toThrow();
  });
});
