import type { WalletResource } from "@stellaros/types";
import { connectWallet, createConnectChallenge } from "@/lib/api/wallets";

/** A connect failure with a message written for the owner. */
export class WalletConnectError extends Error {
  override readonly name = "WalletConnectError";
}

let initialised = false;

/**
 * Connects the owner's Freighter wallet (ADR 0008) through the Stellar Wallets Kit:
 * reads its address, has it sign the API's challenge, and sends the signed challenge
 * back. Only the public key reaches StellarOS; the key stays in the extension.
 *
 * The kit calls Freighter "Varial" since its rebrand (FREIGHTER_ID is a deprecated
 * alias); it talks to the extension through the official @stellar/freighter-api.
 * Loaded on demand, so the kit is not in the page bundle until the owner clicks.
 */
export async function connectFreighter(
  businessId: string,
): Promise<WalletResource> {
  const [{ StellarWalletsKit }, { VarialModule, VARIAL_ID }, { Networks }] =
    await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/modules/varial"),
      import("@creit.tech/stellar-wallets-kit/types"),
    ]);

  const freighter = new VarialModule();
  if (!(await freighter.isAvailable())) {
    throw new WalletConnectError(
      "We couldn't find Freighter. Install the browser extension, then try again.",
    );
  }
  if (!initialised) {
    // Testnet only (AGENTS.md, Hackathon scope).
    StellarWalletsKit.init({
      modules: [freighter],
      selectedWalletId: VARIAL_ID,
      network: Networks.TESTNET,
    });
    initialised = true;
  }

  let address: string;
  try {
    ({ address } = await StellarWalletsKit.getAddress());
  } catch {
    throw new WalletConnectError(
      "Freighter didn't share an address. Unlock it and allow StellarOS, then try again.",
    );
  }

  const challenge = await createConnectChallenge(businessId, address);
  let signedTxXdr: string;
  try {
    ({ signedTxXdr } = await StellarWalletsKit.signTransaction(
      challenge.challengeXdr,
      { address, networkPassphrase: challenge.networkPassphrase },
    ));
  } catch {
    throw new WalletConnectError(
      "The signature was cancelled. Connecting moves no money; sign to prove the wallet is yours.",
    );
  }
  return connectWallet(businessId, signedTxXdr);
}
