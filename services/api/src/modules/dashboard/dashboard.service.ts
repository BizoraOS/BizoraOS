import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  AgentRunSchema,
  BusinessSchema,
  type DashboardSectionError,
  type DashboardSummary,
  DashboardSummarySchema,
  InvoiceSchema,
  isSectionError,
  type Money,
  paths,
  PaymentSchema,
  TransactionSchema,
  WalletSchema,
} from "@stellaros/types";
import type {
  CollectionReference,
  Firestore,
  Query,
} from "firebase-admin/firestore";
import { z } from "zod";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { timestampsToDates } from "../../common/firestore/timestamps.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import {
  balanceAt,
  currentSnapshot,
  type InvoiceRow,
  monthWindow,
  type PaymentRow,
  receivedBetween,
  snapshotAt,
  sumByCurrency,
  zonedIsoDate,
} from "./dashboard.math.js";

/** How long a business's summary is reused (per API instance). */
export const CACHE_TTL_MS = 60_000;
/** Items per "Needs your attention" list. */
const ATTENTION_ITEMS = 5;
/** Only USDC is shown on the wallet card. */
const WALLET_CURRENCY = "USDC";

const OPEN_STATUSES = ["sent", "partially_paid", "overdue"] as const;

// Projections: only the fields each query needs, validated at the boundary.
const BusinessSettingsSchema = BusinessSchema.pick({
  timezone: true,
  defaultCurrency: true,
});
const invoice = InvoiceSchema.shape;
const InvoiceProjection = z.object({
  number: invoice.number,
  status: invoice.status,
  customerSnapshot: z.object({ name: invoice.customerSnapshot.shape.name }),
  total: invoice.total,
  amountPaid: invoice.amountPaid,
  amountDue: invoice.amountDue,
  dueDate: invoice.dueDate,
  sentAt: invoice.sentAt,
  voidedAt: invoice.voidedAt,
  deletedAt: invoice.deletedAt,
});
const INVOICE_FIELDS = Object.keys(InvoiceProjection.shape);
const PaymentProjection = PaymentSchema.pick({
  invoiceId: true,
  amount: true,
  receivedAt: true,
});
const OutgoingProjection = TransactionSchema.pick({
  direction: true,
  status: true,
  amount: true,
});
const WalletProjection = WalletSchema.pick({
  balances: true,
  status: true,
  deletedAt: true,
});
const run = AgentRunSchema.shape;
const ApprovalProjection = z.object({
  agent: run.agent,
  input: run.input,
  pendingApprovals: run.pendingApprovals,
  createdAt: run.createdAt,
});
const UnmatchedProjection = PaymentSchema.pick({
  amount: true,
  receivedAt: true,
});
const FailedProjection = TransactionSchema.pick({
  kind: true,
  amount: true,
  failureReason: true,
  createdAt: true,
});

interface Snapshot {
  id: string;
  data: () => unknown;
}

function parseAll<T>(schema: z.ZodType<T>, docs: readonly Snapshot[]) {
  return docs.map((doc) => ({
    id: doc.id,
    ...schema.parse(timestampsToDates(doc.data())),
  }));
}

/** Members never see money widgets (docs/api/api-spec.md, Responses). */
function forRole(
  summary: DashboardSummary,
  context: BusinessContext,
): DashboardSummary {
  if (context.role !== "member") return summary;
  return {
    ...summary,
    revenue: undefined,
    balance: undefined,
    attention: {
      overdueInvoices: summary.attention.overdueInvoices,
      approvals: summary.attention.approvals,
    },
  };
}

function hasErrors(summary: DashboardSummary): boolean {
  return [
    summary.revenue,
    summary.outstanding,
    summary.overdue,
    summary.balance,
    ...Object.values(summary.attention),
  ].some(isSectionError);
}

/**
 * GET /v1/dashboard/summary. Counts use aggregation (count()) queries; sums read
 * projected documents and add them with BigInt, because Money amounts are strings
 * and Firestore's sum() only adds numbers. Each widget is computed on its own, so
 * one failing query returns `{ error }` for that widget only.
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  private readonly cache = new Map<
    string,
    { expiresAt: number; summary: Promise<DashboardSummary> }
  >();

  /** The clock; tests replace it. */
  now: () => number = Date.now;

  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  /**
   * The cached summary for the business, recomputed after CACHE_TTL_MS. Concurrent
   * requests share one computation; a result with a failed widget isn't kept.
   */
  async summary(context: BusinessContext): Promise<DashboardSummary> {
    const cached = this.cache.get(context.id);
    if (cached !== undefined && cached.expiresAt > this.now()) {
      return forRole(await cached.summary, context);
    }
    const summary = this.compute(context.id);
    this.cache.set(context.id, {
      expiresAt: this.now() + CACHE_TTL_MS,
      summary,
    });
    try {
      const result = await summary;
      if (hasErrors(result)) this.cache.delete(context.id);
      return forRole(result, context);
    } catch (error) {
      this.cache.delete(context.id);
      throw error;
    }
  }

  protected async compute(businessId: string): Promise<DashboardSummary> {
    const settings = BusinessSettingsSchema.parse(
      (await this.db.doc(paths.business(businessId)).get()).data(),
    );
    const { timezone, defaultCurrency: currency } = settings;
    const now = new Date(this.now());
    const window = monthWindow(now, timezone);
    const { comparedTo } = window;
    const today = zonedIsoDate(now, timezone);
    const col = (name: Parameters<typeof paths.inBusiness>[1]) =>
      this.db.collection(paths.inBusiness(businessId, name));

    // Shared reads; each widget awaits only what it needs.
    const invoices = this.invoicesSince(col("invoices"), comparedTo);
    const payments = this.get(
      col("payments").where("receivedAt", ">=", window.startOfLastMonth),
      PaymentProjection,
      ["invoiceId", "amount", "receivedAt"],
    );

    const invoiceTotals = (pick: "outstanding" | "overdue") =>
      Promise.all([invoices, payments]).then(([rows, paid]) => {
        const current = currentSnapshot(rows, today, currency);
        const then = snapshotAt(
          rows,
          paid,
          comparedTo,
          zonedIsoDate(comparedTo, timezone),
          currency,
        );
        return {
          amount: {
            current: current[pick].amount,
            previous: then[pick].amount,
          },
          count: { current: current[pick].count, previous: then[pick].count },
        };
      });

    const [
      revenue,
      outstanding,
      overdue,
      balance,
      overdueInvoices,
      approvals,
      unmatchedPayments,
      failedTransactions,
    ] = await Promise.all([
      settle("revenue", businessId, this.logger, async () => {
        const paid = await payments;
        return {
          current: receivedBetween(paid, window.startOfMonth, now, currency),
          previous: receivedBetween(
            paid,
            window.startOfLastMonth,
            comparedTo,
            currency,
          ),
        };
      }),
      settle("outstanding", businessId, this.logger, () =>
        invoiceTotals("outstanding"),
      ),
      settle("overdue", businessId, this.logger, () =>
        invoiceTotals("overdue"),
      ),
      settle("balance", businessId, this.logger, () =>
        this.balance(col, payments, comparedTo),
      ),
      settle("overdueInvoices", businessId, this.logger, async () => {
        const list = currentSnapshot(
          await invoices,
          today,
          currency,
        ).overdueInvoices;
        return {
          total: list.length,
          items: list.slice(0, ATTENTION_ITEMS).map((row) => ({
            id: row.id,
            number: row.number,
            customerName: row.customerName,
            amountDue: row.amountDue,
            dueDate: row.dueDate,
            daysOverdue: row.daysOverdue,
          })),
        };
      }),
      settle("approvals", businessId, this.logger, () =>
        this.attention(
          col("agentRuns").where("status", "==", "waiting_for_approval"),
          "createdAt",
          ApprovalProjection,
          (row) => ({
            runId: row.id,
            agent: row.agent,
            summary: shorten(row.input.prompt, 120),
            pendingApprovals: Math.max(1, row.pendingApprovals),
            createdAt: row.createdAt.toISOString(),
          }),
        ),
      ),
      settle("unmatchedPayments", businessId, this.logger, () =>
        this.attention(
          col("payments").where("matchStatus", "==", "unmatched"),
          "receivedAt",
          UnmatchedProjection,
          (row) => ({
            id: row.id,
            amount: row.amount,
            receivedAt: row.receivedAt.toISOString(),
          }),
        ),
      ),
      settle("failedTransactions", businessId, this.logger, () =>
        this.attention(
          col("transactions").where("status", "==", "failed"),
          "createdAt",
          FailedProjection,
          (row) => ({
            id: row.id,
            kind: row.kind,
            amount: row.amount,
            failureReason: row.failureReason,
            createdAt: row.createdAt.toISOString(),
          }),
        ),
      ),
    ]);

    return DashboardSummarySchema.parse({
      asOf: now.toISOString(),
      comparedTo: comparedTo.toISOString(),
      currency,
      revenue,
      outstanding,
      overdue,
      balance,
      attention: {
        overdueInvoices,
        approvals,
        unmatchedPayments,
        failedTransactions,
      },
    });
  }

  /**
   * Every invoice that is open now or was open at `since`: open statuses, plus those
   * paid or voided since. Three single-field queries, so no composite index; deleted
   * invoices are dropped here.
   */
  private async invoicesSince(
    invoices: CollectionReference,
    since: Date,
  ): Promise<InvoiceRow[]> {
    const batches = await Promise.all([
      this.get(
        invoices.where("status", "in", OPEN_STATUSES),
        InvoiceProjection,
        INVOICE_FIELDS,
      ),
      this.get(
        invoices.where("paidAt", ">=", since),
        InvoiceProjection,
        INVOICE_FIELDS,
      ),
      this.get(
        invoices.where("voidedAt", ">=", since),
        InvoiceProjection,
        INVOICE_FIELDS,
      ),
    ]);
    const byId = new Map(batches.flat().map((row) => [row.id, row]));
    return [...byId.values()]
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        customerName: row.customerSnapshot.name,
        total: row.total,
        amountPaid: row.amountPaid,
        amountDue: row.amountDue,
        dueDate: row.dueDate,
        sentAt: row.sentAt,
        voidedAt: row.voidedAt,
      }));
  }

  /** The USDC balance now (cached on the wallets) and at `at`. */
  private async balance(
    col: (name: "wallets" | "transactions") => CollectionReference,
    payments: Promise<(PaymentRow & { id: string })[]>,
    at: Date,
  ) {
    const [wallets, paid, outgoing] = await Promise.all([
      this.get(col("wallets"), WalletProjection, [
        "balances",
        "status",
        "deletedAt",
      ]),
      payments,
      this.get(
        col("transactions").where("confirmedAt", ">=", at),
        OutgoingProjection,
        ["direction", "status", "amount"],
      ),
    ]);
    const usdc = (money: Money) => money.currency === WALLET_CURRENCY;
    const current = sumByCurrency(
      wallets
        .filter(
          (wallet) => wallet.deletedAt === null && wallet.status === "active",
        )
        .flatMap((wallet) => wallet.balances)
        .filter(usdc),
      WALLET_CURRENCY,
    );
    const previous = balanceAt(
      current,
      paid
        .filter((payment) => payment.receivedAt >= at)
        .map((p) => p.amount)
        .filter(usdc),
      outgoing
        .filter(
          (tx) => tx.direction === "outgoing" && tx.status === "confirmed",
        )
        .map((tx) => tx.amount)
        .filter(usdc),
      WALLET_CURRENCY,
    );
    return { current, previous };
  }

  /** A count() aggregation plus the newest few, for a "Needs your attention" list. */
  private async attention<T, Item>(
    query: Query,
    newestBy: string,
    schema: z.ZodType<T>,
    toItem: (row: T & { id: string }) => Item,
  ): Promise<{ total: number; items: Item[] }> {
    const [count, newest] = await Promise.all([
      query.count().get(),
      query.orderBy(newestBy, "desc").limit(ATTENTION_ITEMS).get(),
    ]);
    return {
      total: count.data().count,
      items: parseAll(schema, newest.docs).map(toItem),
    };
  }

  private async get<T>(
    query: Query,
    schema: z.ZodType<T>,
    fields: readonly string[],
  ): Promise<(T & { id: string })[]> {
    return parseAll(schema, (await query.select(...fields).get()).docs);
  }
}

/** Runs one widget's computation; a failure becomes `{ error }`, logged with context. */
async function settle<T>(
  widget: string,
  businessId: string,
  logger: Logger,
  compute: () => Promise<T>,
): Promise<T | DashboardSectionError> {
  try {
    return await compute();
  } catch (error) {
    logger.error({ err: error, businessId, widget }, "Dashboard widget failed");
    return {
      error: {
        code: "WIDGET_FAILED",
        message: "We couldn't load this.",
      },
    };
  }
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
