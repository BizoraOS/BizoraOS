import { Asset } from "@stellar/stellar-sdk";
import type { StellarNetwork } from "./network.js";

/**
 * Circle's USDC issuers, from https://developers.circle.com/stablecoins/usdc-contract-addresses
 * (Mainnet "Stellar": USDC-GA5Z…KZVN; Testnet "Stellar Testnet": USDC-GBBD…FLA5).
 * Testnet USDC has no value; get it from https://faucet.circle.com.
 */
export const USDC_ISSUERS: Readonly<Record<StellarNetwork, string>> = {
  mainnet: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  testnet: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
};

export const USDC_CODE = "USDC";

export function usdcAsset(network: StellarNetwork): Asset {
  return new Asset(USDC_CODE, USDC_ISSUERS[network]);
}
