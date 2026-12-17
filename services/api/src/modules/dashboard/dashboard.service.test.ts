import type { BusinessId, DashboardSummary } from "@stellaros/types";
import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { CACHE_TTL_MS, DashboardService } from "./dashboard.service.js";

const money = { amount: "10000000", currency: "USDC" };
const compared = { current: [money], previous: [] };
const totals = { amount: compared, count: { current: 1, previous: 0 } };
const list = { total: 0, items: [] };

function summary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    asOf: "2026-12-16T10:00:00.000Z",
    comparedTo: "2026-11-15T10:00:00.000Z",
    currency: "USDC",
    revenue: compared,
    outstanding: totals,
    overdue: totals,
    balance: compared,
    attention: {
      overdueInvoices: list,
      approvals: list,
      unmatchedPayments: list,
      failedTransactions: list,
    },
    ...overrides,
  };
}

/** Replaces the Firestore work with a counter, to test caching and roles. */
class TestService extends DashboardService {
  calls = 0;
  next: () => Promise<DashboardSummary> = () => Promise.resolve(summary());
  clock = 1_000;

  constructor() {
    super({} as Firestore);
    this.now = () => this.clock;
  }

  protected override compute(): Promise<DashboardSummary> {
    this.calls += 1;
    return this.next();
  }
}

const context = (
  role: BusinessContext["role"],
  id = "biz-a",
): BusinessContext => ({ id: id as BusinessId, role });

describe("DashboardService cache", () => {
  it("reuses a business's summary for 60 seconds, then recomputes", async () => {
    const service = new TestService();
    await service.summary(context("owner"));
    service.clock += CACHE_TTL_MS - 1;
    await service.summary(context("admin"));
    expect(service.calls).toBe(1);

    service.clock += 1;
    await service.summary(context("owner"));
    expect(service.calls).toBe(2);
  });

  it("caches per business", async () => {
    const service = new TestService();
    await service.summary(context("owner", "biz-a"));
    await service.summary(context("owner", "biz-b"));
    expect(service.calls).toBe(2);
  });

  it("shares one computation between concurrent requests", async () => {
    const service = new TestService();
    await Promise.all([
      service.summary(context("owner")),
      service.summary(context("member")),
    ]);
    expect(service.calls).toBe(1);
  });

  it("doesn't keep a summary with a failed widget, or a failed computation", async () => {
    const service = new TestService();
    service.next = () =>
      Promise.resolve(
        summary({
          revenue: { error: { code: "WIDGET_FAILED", message: "x" } },
        }),
      );
    await service.summary(context("owner"));
    await service.summary(context("owner"));
    expect(service.calls).toBe(2);

    service.next = () => Promise.reject(new Error("Firestore down"));
    await expect(service.summary(context("owner"))).rejects.toThrow();
    service.next = () => Promise.resolve(summary());
    await service.summary(context("owner"));
    expect(service.calls).toBe(4);
  });
});

describe("DashboardService roles", () => {
  it("omits money widgets for members", async () => {
    const service = new TestService();
    const result = await service.summary(context("member"));
    expect(result.revenue).toBeUndefined();
    expect(result.balance).toBeUndefined();
    expect(Object.keys(result.attention).sort()).toEqual([
      "approvals",
      "overdueInvoices",
    ]);
    expect(result.outstanding).toEqual(totals);
  });

  it("gives admins and owners everything, even from a member's cached copy", async () => {
    const service = new TestService();
    await service.summary(context("member"));
    const result = await service.summary(context("admin"));
    expect(result.revenue).toEqual(compared);
    expect(result.attention.unmatchedPayments).toEqual(list);
    expect(service.calls).toBe(1);
  });
});
