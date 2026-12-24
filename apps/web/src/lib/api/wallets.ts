import {
  type ConnectChallengeResponse,
  ConnectChallengeResponseSchema,
  type WalletList,
  WalletListSchema,
  type WalletResource,
  WalletResourceSchema,
} from "@stellaros/types";
import { apiFetch } from "./client";

/** GET /v1/wallets. Owners only. */
export function listWallets(businessId: string): Promise<WalletList> {
  return apiFetch("/v1/wallets", { businessId, schema: WalletListSchema });
}

/** POST /v1/wallets: a managed wallet, funded and trusting USDC (takes a few seconds). */
export function createManagedWallet(
  businessId: string,
  label?: string,
): Promise<WalletResource> {
  return apiFetch("/v1/wallets", {
    method: "POST",
    businessId,
    body: label === undefined ? {} : { label },
    schema: WalletResourceSchema,
  });
}

export function createConnectChallenge(
  businessId: string,
  publicKey: string,
): Promise<ConnectChallengeResponse> {
  return apiFetch("/v1/wallets/connect/challenge", {
    method: "POST",
    businessId,
    body: { publicKey },
    schema: ConnectChallengeResponseSchema,
  });
}

export function connectWallet(
  businessId: string,
  signedChallengeXdr: string,
): Promise<WalletResource> {
  return apiFetch("/v1/wallets/connect", {
    method: "POST",
    businessId,
    body: { signedChallengeXdr },
    schema: WalletResourceSchema,
  });
}
