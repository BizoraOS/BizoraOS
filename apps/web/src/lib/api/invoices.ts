import {
  type CreateInvoiceRequest,
  type InvoiceList,
  InvoiceListSchema,
  type InvoiceResource,
  InvoiceResourceSchema,
} from "@stellaros/types";
import { apiFetch } from "./client";

const invoicePath = (id: string) =>
  `/v1/invoices/${encodeURIComponent(id)}` as const;

export function listInvoices(businessId: string): Promise<InvoiceList> {
  return apiFetch("/v1/invoices", { businessId, schema: InvoiceListSchema });
}

export function getInvoice(
  businessId: string,
  invoiceId: string,
): Promise<InvoiceResource> {
  return apiFetch(invoicePath(invoiceId), {
    businessId,
    schema: InvoiceResourceSchema,
  });
}

export function createInvoice(
  businessId: string,
  input: CreateInvoiceRequest,
  idempotencyKey: string,
): Promise<InvoiceResource> {
  return apiFetch("/v1/invoices", {
    method: "POST",
    businessId,
    body: input,
    idempotencyKey,
    schema: InvoiceResourceSchema,
  });
}

export function sendInvoice(
  businessId: string,
  invoiceId: string,
  idempotencyKey: string,
): Promise<InvoiceResource> {
  return apiFetch(`${invoicePath(invoiceId)}/send`, {
    method: "POST",
    businessId,
    body: {},
    idempotencyKey,
    schema: InvoiceResourceSchema,
  });
}
