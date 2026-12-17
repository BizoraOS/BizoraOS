import { z } from "zod";
import { AgentNameSchema } from "../firestore/agents.js";
import { CurrencySchema, IsoDateSchema } from "../firestore/common.js";
import { InvoiceSchema } from "../firestore/invoices.js";
import { TransactionSchema } from "../firestore/transactions.js";
import { MoneySchema } from "../money.js";

/** Amounts grouped per currency, never converted (docs/api/api-spec.md, Reports). */
const MoneyListSchema = z.array(MoneySchema);

/** A figure now and at the same point last month. */
export const ComparedMoneySchema = z.object({
  current: MoneyListSchema,
  previous: MoneyListSchema,
});
export type ComparedMoney = z.infer<typeof ComparedMoneySchema>;

export const ComparedCountSchema = z.object({
  current: z.number().int().nonnegative(),
  previous: z.number().int().nonnegative(),
});
export type ComparedCount = z.infer<typeof ComparedCountSchema>;

/**
 * Each dashboard widget is computed on its own: one that fails comes back as
 * `{ error }` while the others still load.
 */
export const DashboardSectionErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type DashboardSectionError = z.infer<typeof DashboardSectionErrorSchema>;

function section<T extends z.ZodType>(schema: T) {
  return z.union([schema, DashboardSectionErrorSchema]);
}

/** A list of things needing attention: the newest few and how many in all. */
function attentionList<T extends z.ZodType>(item: T) {
  return z.object({
    total: z.number().int().nonnegative(),
    items: z.array(item),
  });
}

export const DashboardInvoiceTotalsSchema = z.object({
  amount: ComparedMoneySchema,
  count: ComparedCountSchema,
});

export const OverdueInvoiceItemSchema = z.object({
  id: z.string(),
  number: InvoiceSchema.shape.number,
  customerName: z.string(),
  amountDue: MoneySchema,
  dueDate: IsoDateSchema,
  daysOverdue: z.number().int().positive(),
});

export const ApprovalItemSchema = z.object({
  runId: z.string(),
  agent: AgentNameSchema,
  /** The request that started the run, shortened. */
  summary: z.string(),
  pendingApprovals: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});

export const UnmatchedPaymentItemSchema = z.object({
  id: z.string(),
  amount: MoneySchema,
  receivedAt: z.iso.datetime(),
});

export const FailedTransactionItemSchema = z.object({
  id: z.string(),
  kind: TransactionSchema.shape.kind,
  amount: MoneySchema,
  failureReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

/**
 * GET /v1/dashboard/summary (PRD 5.1). Cached for 60 s per business. Money widgets
 * (`revenue`, `balance`, `unmatchedPayments`, `failedTransactions`) are omitted for
 * members, not nulled.
 */
export const DashboardSummarySchema = z.object({
  /** When the figures were computed (they may be up to 60 s old). */
  asOf: z.iso.datetime(),
  /** The "previous" point: the same moment last month, in the business's time zone. */
  comparedTo: z.iso.datetime(),
  /** The business's default currency, shown first. */
  currency: CurrencySchema,
  /** Payments received this month so far vs the same days last month. */
  revenue: section(ComparedMoneySchema).optional(),
  /** Sent, unpaid invoices: amount still due and how many. */
  outstanding: section(DashboardInvoiceTotalsSchema),
  /** Outstanding invoices past their due date. */
  overdue: section(DashboardInvoiceTotalsSchema),
  /** USDC wallet balance (cached from Horizon). */
  balance: section(ComparedMoneySchema).optional(),
  attention: z.object({
    overdueInvoices: section(attentionList(OverdueInvoiceItemSchema)),
    approvals: section(attentionList(ApprovalItemSchema)),
    unmatchedPayments: section(
      attentionList(UnmatchedPaymentItemSchema),
    ).optional(),
    failedTransactions: section(
      attentionList(FailedTransactionItemSchema),
    ).optional(),
  }),
});
export type DashboardSummary = z.infer<typeof DashboardSummarySchema>;

/** True if a dashboard section failed to load. */
export function isSectionError(value: unknown): value is DashboardSectionError {
  return DashboardSectionErrorSchema.safeParse(value).success;
}
