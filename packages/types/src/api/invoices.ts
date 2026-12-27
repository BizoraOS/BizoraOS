import { z } from "zod";
import { IsoDateSchema } from "../firestore/common.js";
import {
  InvoiceLineItemSchema,
  InvoiceSchema,
  InvoiceStatusSchema,
  QuantitySchema,
} from "../firestore/invoices.js";
import { MoneySchema } from "../money.js";
import { InvoiceCurrencySchema } from "./businesses.js";
import { apiResource } from "./resource.js";

/** A line as the user enters it; the API computes lineTotal. */
export const DraftLineItemSchema = z.strictObject({
  description: InvoiceLineItemSchema.shape.description,
  quantity: QuantitySchema,
  unitPrice: MoneySchema,
  taxRateBps: InvoiceLineItemSchema.shape.taxRateBps.default(0),
});
export type DraftLineItem = z.infer<typeof DraftLineItemSchema>;

/** POST /v1/invoices. Totals are computed server-side (calculateInvoiceTotals). */
export const CreateInvoiceRequestSchema = z
  .strictObject({
    customerId: z.string().min(1).max(128),
    currency: InvoiceCurrencySchema,
    lineItems: z.array(DraftLineItemSchema).min(1).max(100),
    issueDate: IsoDateSchema,
    dueDate: IsoDateSchema,
    discount: MoneySchema.optional(),
    notes: InvoiceSchema.shape.notes.optional(),
    terms: InvoiceSchema.shape.terms.optional(),
  })
  .refine((invoice) => invoice.dueDate >= invoice.issueDate, {
    error: "The due date can't be before the issue date",
    path: ["dueDate"],
  });
export type CreateInvoiceRequest = z.infer<typeof CreateInvoiceRequestSchema>;

/** POST /v1/invoices/{id}/send */
export const SendInvoiceRequestSchema = z.strictObject({
  message: z.string().max(2000).optional(),
});
export type SendInvoiceRequest = z.infer<typeof SendInvoiceRequestSchema>;

export const InvoiceResourceSchema = apiResource(InvoiceSchema);
export type InvoiceResource = z.infer<typeof InvoiceResourceSchema>;

/** GET /v1/invoices */
export const InvoiceListSchema = z.object({
  data: z.array(InvoiceResourceSchema),
  nextCursor: z.string().nullable(),
});
export type InvoiceList = z.infer<typeof InvoiceListSchema>;

/**
 * GET /v1/public/pay/{publicLinkId}: what a payer without an account may see. Never the
 * customer's email, notes or internal ids (docs/api/api-spec.md, Public payment page).
 */
export const PublicInvoiceSchema = z.object({
  businessName: z.string(),
  logoUrl: z.url().nullable(),
  number: InvoiceSchema.shape.number,
  customerName: z.string(),
  lineItems: z.array(
    InvoiceLineItemSchema.pick({
      description: true,
      quantity: true,
      unitPrice: true,
      lineTotal: true,
    }),
  ),
  subtotal: MoneySchema,
  discountTotal: MoneySchema,
  taxTotal: MoneySchema,
  total: MoneySchema,
  amountPaid: MoneySchema,
  amountDue: MoneySchema,
  currency: z.string(),
  issueDate: IsoDateSchema,
  dueDate: IsoDateSchema,
  status: InvoiceStatusSchema,
  /** null when the invoice can't be paid in USDC (e.g. a USD invoice). */
  payment: z
    .object({
      network: z.enum(["testnet", "mainnet"]),
      networkPassphrase: z.string(),
      destination: z.string(),
      assetCode: z.string(),
      assetIssuer: z.string(),
      memo: z.string(),
      /** amountDue as a Stellar decimal string, e.g. "2400.5". */
      amount: z.string(),
      /** SEP-7 web+stellar:pay URI for wallets and the QR code. */
      sep7Uri: z.string(),
    })
    .nullable(),
});
export type PublicInvoice = z.infer<typeof PublicInvoiceSchema>;

/** GET /v1/public/pay/{publicLinkId}/status */
export const PublicInvoiceStatusSchema = z.object({
  status: InvoiceStatusSchema,
  amountPaid: MoneySchema,
  amountDue: MoneySchema,
  paidAt: z.iso.datetime().nullable(),
});
export type PublicInvoiceStatus = z.infer<typeof PublicInvoiceStatusSchema>;
