import type { ActivityItem } from "@stellaros/types";
import { describe, expect, it } from "vitest";
import {
  activityHref,
  activitySentence,
  actorLabel,
  formatRelativeTime,
  mergeActivity,
} from "./describe-activity";

const item = (overrides: Partial<ActivityItem> = {}): ActivityItem => ({
  id: "log_1",
  action: "invoice.created",
  actor: "uOwner123",
  actorName: "Ada",
  target: { type: "invoice", id: "inv_1" },
  targetLabel: "INV-0042",
  amount: { amount: "120000", currency: "USD" },
  createdAt: "2026-12-20T12:00:00.000Z",
  ...overrides,
});

describe("activitySentence", () => {
  it("says who did what to which record, with the amount", () => {
    expect(activitySentence(item())).toBe(
      "Ada created invoice INV-0042 for $1,200.00",
    );
  });

  it("leaves out a missing label and amount", () => {
    expect(
      activitySentence(
        item({
          action: "customer.deleted",
          target: { type: "customer", id: "c" },
          targetLabel: null,
          amount: null,
        }),
      ),
    ).toBe("Ada deleted customer");
  });

  it("turns underscores in the verb into spaces", () => {
    expect(
      activitySentence(item({ action: "invoice.marked_paid", amount: null })),
    ).toBe("Ada marked paid invoice INV-0042");
  });

  it("formats USDC amounts", () => {
    expect(
      activitySentence(
        item({
          action: "payment.received",
          target: { type: "payment", id: "p" },
          targetLabel: null,
          amount: { amount: "25000000", currency: "USDC" },
        }),
      ),
    ).toBe("Ada received payment for 2.50 USDC");
  });
});

describe("actorLabel", () => {
  it("names agents, the system and unnamed users", () => {
    expect(actorLabel({ actor: "agent:invoice", actorName: null })).toBe(
      "Invoice Agent",
    );
    expect(actorLabel({ actor: "agent:payment-chaser", actorName: null })).toBe(
      "Payment chaser Agent",
    );
    expect(
      actorLabel({ actor: "system:payments-watcher", actorName: null }),
    ).toBe("StellarOS");
    expect(actorLabel({ actor: "uAbc", actorName: null })).toBe("Someone");
  });
});

describe("activityHref", () => {
  it("links nowhere until the record type has a page", () => {
    expect(activityHref(item())).toBeNull();
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

  it.each([
    [10, "just now"],
    [50, "1 minute ago"],
    [5 * 60, "5 minutes ago"],
    [3 * 3600, "3 hours ago"],
    [86_400, "yesterday"],
    [3 * 86_400, "3 days ago"],
    [10 * 86_400, "Dec 10"],
  ])("%i seconds ago is %s", (seconds, expected) => {
    expect(formatRelativeTime(ago(seconds), now)).toBe(expected);
  });

  it("adds the year for older dates", () => {
    expect(formatRelativeTime(new Date("2025-03-01T00:00:00Z"), now)).toMatch(
      /2025/,
    );
  });
});

describe("mergeActivity", () => {
  it("keeps one item per id, newest first", () => {
    const a = item({ id: "a", createdAt: "2026-12-20T10:00:00.000Z" });
    const b = item({ id: "b", createdAt: "2026-12-20T11:00:00.000Z" });
    const c = item({ id: "c", createdAt: "2026-12-20T12:00:00.000Z" });
    expect(mergeActivity([c, b], [b, a]).map((x) => x.id)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
});
