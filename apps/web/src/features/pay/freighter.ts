import {
  getAddress,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
import {
  buildUsdcPaymentTransaction,
  createHorizonServer,
  getNetworkConfig,
  loadAccount,
  StellarError,
  submitSignedXdr,
} from "@stellaros/stellar";
import type { PublicInvoice } from "@stellaros/types";

type PaymentDetails = NonNullable<PublicInvoice["payment"]>;

/** A failure with words written for the payer (docs/design/ux.md, Microcopy). */
export class FreighterPaymentError extends Error {
  override readonly name = "FreighterPaymentError";
}

/**
 * Pays with the Freighter browser wallet: asks for access, builds the USDC payment
 * with the invoice's reference as memo, lets the payer approve it in Freighter, then
 * submits it. Returns the transaction hash.
 */
export async function payWithFreighter(
  details: PaymentDetails,
): Promise<string> {
  const connected = await isConnected();
  if (!connected.isConnected) {
    throw new FreighterPaymentError(
      "Freighter isn't installed in this browser. Install it from freighter.app, or pay manually.",
    );
  }
  const access = await requestAccess();
  if (access.error !== undefined || access.address === "") {
    throw new FreighterPaymentError(
      "Freighter didn't share a wallet address. Allow this site in Freighter and try again.",
    );
  }
  const { address } = await getAddress();
  const config = getNetworkConfig(details.network);
  const horizon = createHorizonServer(config);

  let account;
  try {
    account = await loadAccount(horizon, address);
  } catch (error) {
    if (error instanceof StellarError && error.code === "ACCOUNT_NOT_FOUND") {
      throw new FreighterPaymentError(
        details.network === "testnet"
          ? "Your Freighter wallet isn't set up in test mode yet. Switch Freighter to Testnet and fund it, then try again."
          : "Your Freighter wallet isn't set up yet. Add some XLM to it first.",
      );
    }
    throw error;
  }

  const transaction = buildUsdcPaymentTransaction(account, config, {
    destination: details.destination,
    amount: details.amount,
    memo: details.memo,
  });
  const signed = await signTransaction(transaction.toXdr(), {
    networkPassphrase: details.networkPassphrase,
    address,
  });
  if (signed.error !== undefined) {
    throw new FreighterPaymentError(
      "The payment wasn't approved in Freighter. Nothing was sent.",
    );
  }

  try {
    const { hash } = await submitSignedXdr(horizon, signed.signedTxXdr, config);
    return hash;
  } catch (error) {
    if (error instanceof StellarError && error.code === "TRANSACTION_FAILED") {
      throw new FreighterPaymentError(failureMessage(error.details?.failure));
    }
    throw new FreighterPaymentError(
      "We couldn't reach the network to send your payment. Nothing was sent; try again.",
    );
  }
}

function failureMessage(failure: unknown): string {
  switch (failure) {
    case "PAYER_NO_USDC":
      return "Your Freighter wallet can't hold USDC yet. Add USDC to it first, then try again.";
    case "INSUFFICIENT_USDC":
      return "Your wallet doesn't have enough USDC for this payment.";
    case "INSUFFICIENT_XLM_FOR_FEES":
      return "Your wallet needs a little more XLM to cover the network fee.";
    case "DESTINATION_NO_TRUSTLINE":
    case "DESTINATION_MISSING":
      return "This business's wallet can't receive USDC right now. Contact them before paying.";
    case "EXPIRED":
      return "The payment took too long to approve. Nothing was sent; try again.";
    default:
      return "The network didn't accept the payment. Nothing was sent; try again.";
  }
}
