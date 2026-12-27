import {
  type PublicInvoice,
  PublicInvoiceSchema,
  type PublicInvoiceStatus,
  PublicInvoiceStatusSchema,
} from "@stellaros/types";
import { z } from "zod";
import { apiFetch } from "./client";

const path = (publicLinkId: string) =>
  `/v1/public/pay/${encodeURIComponent(publicLinkId)}` as const;

/** The payer's view of an invoice. No account needed. */
export function getPublicInvoice(publicLinkId: string): Promise<PublicInvoice> {
  return apiFetch(path(publicLinkId), { schema: PublicInvoiceSchema });
}

export function getPublicInvoiceStatus(
  publicLinkId: string,
): Promise<PublicInvoiceStatus> {
  return apiFetch(`${path(publicLinkId)}/status`, {
    schema: PublicInvoiceStatusSchema,
  });
}

/** "I've paid": asks the API to look for the payment on Stellar now. */
export function checkForPayment(publicLinkId: string): Promise<undefined> {
  return apiFetch(`${path(publicLinkId)}/check`, {
    method: "POST",
    body: {},
    schema: z.undefined(),
  });
}
