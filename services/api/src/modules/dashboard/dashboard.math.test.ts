import type { Money } from "@stellaros/types";
import { describe, expect, it } from "vitest";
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

const usdc = (whole: number): Money => ({
  amount: String(whole * 10_000_000),
  currency: "USDC",
});
const usd = (cents: number): Money => ({
  amount: String(cents),
  currency: "USD",
});

describe("time zones", () => {
  it("dates an instant in the business's zone", () => {
    // 23:30 UTC on 30 Nov is already 1 Dec in Lagos (UTC+1).
    const instant = new Date("2026-11-30T23:30:00Z");
    expect(zonedIsoDate(instant, "Africa/Lagos")).toBe("2026-12-01");
    expect(zonedIsoDate(instant, "UTC")).toBe("2026-11-30");
  });

  it("starts months at local midnight and compares with the same point last month", () => {
    const window = monthWindow(
      new Date("2026-12-16T11:00:00Z"),
      "Africa/Lagos",
    );
    expect(window.startOfMonth.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(window.startOfLastMonth.toISOString()).toBe(
      "2026-10-31T23:00:00.000Z",
    );
    expect(window.comparedTo.toISOString()).toBe("2026-11-16T11:00:00.000Z");
  });

  it("rolls back across the year and caps at the end of a shorter month", () => {
    const january = monthWindow(new Date("2027-01-10T00:00:00Z"), "UTC");
    expect(january.startOfLastMonth.toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
    // 31 March compares with the last moment of February, not 3 March.
    const march = monthWindow(new Date("2027-03-31T12:00:00Z"), "UTC");
    expect(march.comparedTo.getTime()).toBe(
      new Date("2027-03-01T00:00:00Z").getTime() - 1,
    );
  });

  it("handles daylight saving zones", () => {
    const window = monthWindow(
      new Date("2026-11-15T12:00:00Z"),
      "America/New_York",
    );
    // 1 Nov is still EDT (UTC-4); 1 Oct too.
    expect(window.startOfMonth.toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(window.startOfLastMonth.toISOString()).toBe(
      "2026-10-01T04:00:00.000Z",
    );
  });
});

describe("sumByCurrency", () => {
  it("adds per currency without converting, the business currency first", () => {
    expect(
      sumByCurrency([usd(100), usdc(1), usd(50), usdc(2)], "USDC"),
    ).toEqual([usdc(3), usd(150)]);
    expect(sumByCurrency([])).toEqual([]);
  });
});

const invoice = (overrides: Partial<InvoiceRow>): InvoiceRow => ({
  id: "inv",
  number: "INV-0001",
  status: "sent",
  customerName: "Acme",
  total: usdc(100),
  amountPaid: usdc(0),
  amountDue: usdc(100),
  dueDate: "2026-12-20",
  sentAt: new Date("2026-12-01T10:00:00Z"),
  voidedAt: null,
  ...overrides,
});

describe("currentSnapshot", () => {
  const today = "2026-12-16";

  it("counts open invoices with something due, and overdue ones past their date", () => {
    const snapshot = currentSnapshot(
      [
        invoice({ id: "a" }),
        invoice({
          id: "b",
          status: "partially_paid",
          amountDue: usdc(40),
          dueDate: "2026-12-10",
        }),
        // The overdue job hasn't run yet, but it is past due.
        invoice({ id: "c", dueDate: "2026-12-01", amountDue: usdc(25) }),
        invoice({ id: "d", status: "paid", amountDue: usdc(0) }),
        invoice({ id: "e", status: "draft" }),
        invoice({ id: "f", status: "void", amountDue: usdc(0) }),
      ],
      today,
      "USDC",
    );
    expect(snapshot.outstanding).toEqual({ amount: [usdc(165)], count: 3 });
    expect(snapshot.overdue).toEqual({ amount: [usdc(65)], count: 2 });
    expect(
      snapshot.overdueInvoices.map((row) => [row.id, row.daysOverdue]),
    ).toEqual([
      ["c", 15],
      ["b", 6],
    ]);
  });

  it("is not overdue on its due date", () => {
    const snapshot = currentSnapshot([invoice({ dueDate: today })], today);
    expect(snapshot.overdue.count).toBe(0);
  });
});

describe("snapshotAt", () => {
  const at = new Date("2026-11-15T10:00:00Z");
  const payment = (
    invoiceId: string,
    amount: Money,
    iso: string,
  ): PaymentRow => ({
    invoiceId,
    amount,
    receivedAt: new Date(iso),
  });

  it("rebuilds what was due a month ago from payments received since", () => {
    const rows = [
      // Sent before `at`, fully paid after it: was outstanding then.
      invoice({
        id: "paid-later",
        status: "paid",
        amountPaid: usdc(100),
        amountDue: usdc(0),
        sentAt: new Date("2026-11-01T00:00:00Z"),
        dueDate: "2026-11-10",
      }),
      // Part paid before `at` (30), part after (20): 70 was due then.
      invoice({
        id: "part",
        status: "partially_paid",
        amountPaid: usdc(50),
        amountDue: usdc(50),
        sentAt: new Date("2026-11-02T00:00:00Z"),
        dueDate: "2026-11-30",
      }),
      // Sent after `at`: not counted.
      invoice({ id: "new", sentAt: new Date("2026-12-01T00:00:00Z") }),
      // Voided before `at`: not counted. Voided after: counted.
      invoice({
        id: "void-early",
        status: "void",
        amountDue: usdc(0),
        sentAt: new Date("2026-11-01T00:00:00Z"),
        voidedAt: new Date("2026-11-05T00:00:00Z"),
      }),
      invoice({
        id: "void-late",
        status: "void",
        amountDue: usdc(0),
        sentAt: new Date("2026-11-01T00:00:00Z"),
        voidedAt: new Date("2026-11-20T00:00:00Z"),
        dueDate: "2026-12-01",
      }),
      // Never sent.
      invoice({ id: "draft", status: "draft", sentAt: null }),
    ];
    const since = [
      payment("paid-later", usdc(100), "2026-11-20T00:00:00Z"),
      payment("part", usdc(20), "2026-11-25T00:00:00Z"),
      // Before `at`: already reflected, ignored.
      payment("part", usdc(30), "2026-11-03T00:00:00Z"),
    ];
    const snapshot = snapshotAt(rows, since, at, "2026-11-15", "USDC");
    expect(snapshot.outstanding).toEqual({ amount: [usdc(270)], count: 3 });
    // Only "paid-later" was past due (10 Nov) on 15 Nov.
    expect(snapshot.overdue).toEqual({ amount: [usdc(100)], count: 1 });
  });
});

describe("revenue and balance", () => {
  const payments: PaymentRow[] = [
    {
      invoiceId: "a",
      amount: usdc(10),
      receivedAt: new Date("2026-12-02T00:00:00Z"),
    },
    {
      invoiceId: null,
      amount: usdc(5),
      receivedAt: new Date("2026-12-10T00:00:00Z"),
    },
    {
      invoiceId: "b",
      amount: usdc(7),
      receivedAt: new Date("2026-11-05T00:00:00Z"),
    },
  ];

  it("sums payments in a half-open window", () => {
    expect(
      receivedBetween(
        payments,
        new Date("2026-12-01T00:00:00Z"),
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toEqual([usdc(10)]);
    expect(
      receivedBetween(
        payments,
        new Date("2026-11-01T00:00:00Z"),
        new Date("2026-12-31T00:00:00Z"),
      ),
    ).toEqual([usdc(22)]);
  });

  it("winds the balance back by what came in and went out since", () => {
    expect(balanceAt([usdc(100)], [usdc(30)], [usdc(10)], "USDC")).toEqual([
      usdc(80),
    ]);
    expect(balanceAt([], [usdc(5)], [])).toEqual([
      { amount: "-50000000", currency: "USDC" },
    ]);
  });
});
