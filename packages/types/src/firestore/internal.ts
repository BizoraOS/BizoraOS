import { z } from "zod";
import { BusinessIdSchema } from "../ids.js";
import { AuditFieldsSchema } from "./common.js";

/** businesses/{businessId}/counters/{name}: API-only sequences, e.g. "invoiceNumber". */
export const CounterSchema = z.object({
  value: z.number().int().nonnegative(),
  ...AuditFieldsSchema.shape,
});
export type Counter = z.infer<typeof CounterSchema>;

/** payment_refs/{paymentReference}: API-only lookup from a Stellar memo to its invoice. */
export const PaymentRefSchema = z.object({
  businessId: BusinessIdSchema,
  invoiceId: z.string().min(1).max(128),
  walletId: z.string().min(1).max(128),
  ...AuditFieldsSchema.shape,
});
export type PaymentRef = z.infer<typeof PaymentRefSchema>;

/**
 * payment_cursors/{walletId}: API-only. Which wallets the payment watcher follows and the
 * Horizon paging token it has applied up to, so a restart resumes without gaps.
 */
export const PaymentCursorSchema = z.object({
  businessId: BusinessIdSchema,
  walletId: z.string().min(1).max(128),
  publicKey: z.string().regex(/^G[A-Z2-7]{55}$/),
  /** Horizon paging token of the last applied operation; null = from the start. */
  pagingToken: z.string().max(64).nullable(),
  ...AuditFieldsSchema.shape,
});
export type PaymentCursor = z.infer<typeof PaymentCursorSchema>;
