import type { Money } from "@stellaros/types";
import {
  addMoney,
  compareMoney,
  daysBetween,
  subtractMoney,
} from "@stellaros/utils";

/*
 * Pure dashboard calculations, kept apart from Firestore so they can be tested
 * directly. Money is only ever added or subtracted through @stellaros/utils.
 */

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

interface ZonedParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

function zonedParts(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<string, number>;
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
}

/** How far `timeZone` is ahead of UTC at `instant`, in ms (Lagos: +1 h). */
function offsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant of local midnight at the start of `day` in `timeZone`. */
function startOfZonedDay(
  { year, month, day }: ZonedParts,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - offsetMs(new Date(guess), timeZone);
  // A second pass settles days where the offset changes (daylight saving).
  return new Date(guess - offsetMs(new Date(first), timeZone));
}

/** The calendar date at `instant` in `timeZone`, as "YYYY-MM-DD". */
export function zonedIsoDate(instant: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(instant, timeZone);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export interface MonthWindow {
  /** Local midnight on the 1st of this month. */
  startOfMonth: Date;
  /** Local midnight on the 1st of last month. */
  startOfLastMonth: Date;
  /**
   * The same point last month: as far into last month as `now` is into this one,
   * capped at the end of last month (so 31 March compares with 28 February).
   */
  comparedTo: Date;
}

export function monthWindow(now: Date, timeZone: string): MonthWindow {
  const { year, month } = zonedParts(now, timeZone);
  const startOfMonth = startOfZonedDay({ year, month, day: 1 }, timeZone);
  const startOfLastMonth = startOfZonedDay(
    month === 1
      ? { year: year - 1, month: 12, day: 1 }
      : { year, month: month - 1, day: 1 },
    timeZone,
  );
  const elapsed = now.getTime() - startOfMonth.getTime();
  const comparedTo = new Date(
    Math.min(startOfLastMonth.getTime() + elapsed, startOfMonth.getTime() - 1),
  );
  return { startOfMonth, startOfLastMonth, comparedTo };
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

/** Totals per currency, never converted. `first` (the business currency) leads. */
export function sumByCurrency(
  amounts: readonly Money[],
  first?: string,
): Money[] {
  const totals = new Map<string, Money>();
  for (const amount of amounts) {
    const total = totals.get(amount.currency);
    totals.set(
      amount.currency,
      total === undefined ? amount : addMoney(total, amount),
    );
  }
  return [...totals.values()].sort((a, b) =>
    a.currency === first
      ? -1
      : b.currency === first
        ? 1
        : a.currency.localeCompare(b.currency),
  );
}

function isPositive(money: Money): boolean {
  return compareMoney(money, { amount: "0", currency: money.currency }) > 0;
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

export interface InvoiceRow {
  id: string;
  number: string;
  status: string;
  customerName: string;
  total: Money;
  amountPaid: Money;
  amountDue: Money;
  dueDate: string;
  sentAt: Date | null;
  voidedAt: Date | null;
}

export interface PaymentRow {
  invoiceId: string | null;
  amount: Money;
  receivedAt: Date;
}

const OPEN_STATUSES = new Set(["sent", "partially_paid", "overdue"]);

export interface InvoiceTotals {
  amount: Money[];
  count: number;
}

export interface InvoiceSnapshot {
  outstanding: InvoiceTotals;
  overdue: InvoiceTotals;
  /** Overdue now, oldest due date first. */
  overdueInvoices: (InvoiceRow & { daysOverdue: number })[];
}

/**
 * Outstanding and overdue invoices now, from the invoices' own amountDue. Overdue
 * means unpaid past its due date in the business's time zone, whether or not the
 * overdue job has flipped the status yet.
 */
export function currentSnapshot(
  invoices: readonly InvoiceRow[],
  today: string,
  currency?: string,
): InvoiceSnapshot {
  const open = invoices.filter(
    (invoice) =>
      OPEN_STATUSES.has(invoice.status) && isPositive(invoice.amountDue),
  );
  const overdue = open
    .filter((invoice) => invoice.dueDate < today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    outstanding: totals(
      open.map((invoice) => invoice.amountDue),
      currency,
    ),
    overdue: totals(
      overdue.map((invoice) => invoice.amountDue),
      currency,
    ),
    overdueInvoices: overdue.map((invoice) => ({
      ...invoice,
      daysOverdue: daysBetween(new Date(invoice.dueDate), new Date(today)),
    })),
  };
}

/**
 * Outstanding and overdue as they stood at `at`, rebuilt without stored history:
 * an invoice counts if it had been sent and not voided by then, and what was due is
 * its total minus what had been paid by then, i.e. amountPaid now minus the
 * payments received since. `paymentsSince` must hold every payment from `at` on.
 */
export function snapshotAt(
  invoices: readonly InvoiceRow[],
  paymentsSince: readonly PaymentRow[],
  at: Date,
  dateAt: string,
  currency?: string,
): Omit<InvoiceSnapshot, "overdueInvoices"> {
  const paidSince = new Map<string, Money[]>();
  for (const payment of paymentsSince) {
    if (payment.invoiceId === null || payment.receivedAt < at) continue;
    paidSince.set(payment.invoiceId, [
      ...(paidSince.get(payment.invoiceId) ?? []),
      payment.amount,
    ]);
  }
  const due = invoices.flatMap((invoice) => {
    if (invoice.sentAt === null || invoice.sentAt > at) return [];
    if (invoice.voidedAt !== null && invoice.voidedAt <= at) return [];
    const paidThen = (paidSince.get(invoice.id) ?? []).reduce(
      (left, amount) =>
        amount.currency === left.currency ? subtractMoney(left, amount) : left,
      invoice.amountPaid,
    );
    const dueThen = subtractMoney(invoice.total, paidThen);
    return isPositive(dueThen) ? [{ invoice, dueThen }] : [];
  });
  const overdue = due.filter(({ invoice }) => invoice.dueDate < dateAt);
  return {
    outstanding: totals(
      due.map(({ dueThen }) => dueThen),
      currency,
    ),
    overdue: totals(
      overdue.map(({ dueThen }) => dueThen),
      currency,
    ),
  };
}

function totals(amounts: Money[], currency?: string): InvoiceTotals {
  return { amount: sumByCurrency(amounts, currency), count: amounts.length };
}

// ---------------------------------------------------------------------------
// Revenue and balance
// ---------------------------------------------------------------------------

/** Payments received in [from, to). */
export function receivedBetween(
  payments: readonly PaymentRow[],
  from: Date,
  to: Date,
  currency?: string,
): Money[] {
  return sumByCurrency(
    payments
      .filter(
        (payment) => payment.receivedAt >= from && payment.receivedAt < to,
      )
      .map((payment) => payment.amount),
    currency,
  );
}

/**
 * The balance at `at`: today's balance minus what came in since, plus what went
 * out since. Currencies the wallet holds now are always listed, even at zero.
 */
export function balanceAt(
  current: readonly Money[],
  incomingSince: readonly Money[],
  outgoingSince: readonly Money[],
  currency?: string,
): Money[] {
  const byCurrency = new Map<string, Money>(
    current.map((money) => [money.currency, money]),
  );
  const zero = (code: string): Money => ({ amount: "0", currency: code });
  for (const amount of incomingSince) {
    byCurrency.set(
      amount.currency,
      subtractMoney(
        byCurrency.get(amount.currency) ?? zero(amount.currency),
        amount,
      ),
    );
  }
  for (const amount of outgoingSince) {
    byCurrency.set(
      amount.currency,
      addMoney(
        byCurrency.get(amount.currency) ?? zero(amount.currency),
        amount,
      ),
    );
  }
  return sumByCurrency([...byCurrency.values()], currency);
}
