import {
  type CreateWalletRequest,
  type WalletList,
  WalletListSchema,
  type WalletResource,
  WalletResourceSchema,
} from "@stellaros/types";
import { apiFetch } from "./client";

/** Creates the business's wallet. It starts as "provisioning"; see refreshWallet. */
export function createWallet(
  businessId: string,
  input: CreateWalletRequest,
  idempotencyKey: string,
): Promise<WalletResource> {
  return apiFetch("/v1/wallets", {
    method: "POST",
    businessId,
    body: input,
    idempotencyKey,
    schema: WalletResourceSchema,
  });
}

export function listWallets(businessId: string): Promise<WalletList> {
  return apiFetch("/v1/wallets", { businessId, schema: WalletListSchema });
}

/**
 * Reloads balances. For a wallet still being set up, this waits until setup finishes
 * (usually under 10 s) and retries a setup that failed.
 */
export function refreshWallet(
  businessId: string,
  walletId: string,
): Promise<WalletResource> {
  return apiFetch(`/v1/wallets/${encodeURIComponent(walletId)}/refresh`, {
    method: "POST",
    businessId,
    schema: WalletResourceSchema,
  });
}
