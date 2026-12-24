import { type Firestore, Timestamp } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../common/auth/auth-context.js";
import { AuditService, encodeCursor, userActor } from "./audit.service.js";

const at = (iso: string) => Timestamp.fromDate(new Date(iso));

function log(createdAt: string, overrides: Record<string, unknown> = {}) {
  return {
    action: "invoice.created",
    actor: "uOwner123",
    actorRole: "owner",
    actorName: "Ada",
    target: { type: "invoice", id: "inv_1" },
    targetLabel: "INV-0042",
    amount: { amount: "120000", currency: "USD" },
    requestId: "req-1",
    changes: null,
    createdAt: at(createdAt),
    updatedAt: at(createdAt),
    createdBy: "uOwner123",
    ...overrides,
  };
}

/** A chainable stand-in for a Firestore query that records every call. */
function fakeQuery(docs: { id: string; data: Record<string, unknown> }[]) {
  const calls: [string, ...unknown[]][] = [];
  let limit = Infinity;
  const query = {
    where: (...args: unknown[]) => (calls.push(["where", ...args]), query),
    orderBy: (...args: unknown[]) => (calls.push(["orderBy", ...args]), query),
    startAfter: (...args: unknown[]) => (
      calls.push(["startAfter", ...args]),
      query
    ),
    limit: (n: number) => ((limit = n), query),
    get: () =>
      Promise.resolve({
        docs: docs.slice(0, limit).map((doc) => ({
          id: doc.id,
          data: () => doc.data,
          get: (field: string) => doc.data[field],
        })),
      }),
  };
  const created: [string, unknown][] = [];
  const db = {
    collection: (path: string) => ({
      ...query,
      doc: (id: string) => ({
        path: `${path}/${id}`,
        create: (data: unknown) => (
          created.push([`${path}/${id}`, data]),
          Promise.resolve()
        ),
      }),
    }),
  };
  return { db: db as unknown as Firestore, calls, created };
}

const owner: AuthUser = {
  uid: "uOwner123" as AuthUser["uid"],
  email: "ada@studio.example",
  emailVerified: true,
  name: null,
  picture: null,
  claims: { biz: {} },
  authTime: new Date(),
  signInProvider: "password",
};

describe("AuditService", () => {
  it("records a validated entry under the business", async () => {
    const { db, created } = fakeQuery([]);
    await new AuditService(db).record("biz_1", {
      action: "customer.created",
      actor: userActor(owner, "owner"),
      target: { type: "customer", id: "cust_1" },
      targetLabel: "Acme Ltd",
      requestId: null,
    });
    expect(created).toHaveLength(1);
    expect(created[0]?.[0]).toMatch(
      /^businesses\/biz_1\/audit_logs\/[A-Za-z0-9_-]{20}$/,
    );
    expect(created[0]?.[1]).toMatchObject({
      action: "customer.created",
      actor: "uOwner123",
      actorName: "ada@studio.example",
      targetLabel: "Acme Ltd",
      amount: null,
      changes: null,
      createdBy: "uOwner123",
    });
  });

  it("adds the entry to a transaction instead of writing it directly", () => {
    const { db, created } = fakeQuery([]);
    const create = vi.fn();
    new AuditService(db).write({ create } as never, "biz_1", {
      action: "invoice.sent",
      actor: { id: "agent:invoice", role: null, name: null },
      target: { type: "invoice", id: "inv_1" },
      requestId: null,
    });
    expect(create).toHaveBeenCalledOnce();
    expect(created).toHaveLength(0);
  });

  it("rejects an invalid action before writing", async () => {
    const { db, created } = fakeQuery([]);
    await expect(
      new AuditService(db).record("biz_1", {
        action: "Invoice Created",
        actor: userActor(owner, "owner"),
        target: { type: "invoice", id: "inv_1" },
        requestId: null,
      }),
    ).rejects.toThrow();
    expect(created).toHaveLength(0);
  });

  it("lists newest first and returns a cursor when there is another page", async () => {
    const { db, calls } = fakeQuery([
      { id: "c", data: log("2026-12-20T12:00:00Z") },
      { id: "b", data: log("2026-12-20T11:00:00Z") },
      { id: "a", data: log("2026-12-20T10:00:00Z") },
    ]);
    const page = await new AuditService(db).list("biz_1", { limit: 2 });

    expect(page.data.map((item) => item.id)).toEqual(["c", "b"]);
    expect(page.data[0]).toEqual({
      id: "c",
      action: "invoice.created",
      actor: "uOwner123",
      actorName: "Ada",
      target: { type: "invoice", id: "inv_1" },
      targetLabel: "INV-0042",
      amount: { amount: "120000", currency: "USD" },
      createdAt: "2026-12-20T12:00:00.000Z",
    });
    expect(page.nextCursor).toBe(
      encodeCursor(Date.parse("2026-12-20T11:00:00Z"), "b"),
    );
    expect(calls.some(([name]) => name === "where")).toBe(false);
  });

  it("skips entries that don't match the schema but still pages past them", async () => {
    const { db } = fakeQuery([
      { id: "b", data: log("2026-12-20T11:00:00Z") },
      { id: "a", data: log("2026-12-20T10:00:00Z", { actorName: undefined }) },
      { id: "z", data: log("2026-12-20T09:00:00Z") },
    ]);
    const page = await new AuditService(db).list("biz_1", { limit: 2 });
    expect(page.data.map((item) => item.id)).toEqual(["b"]);
    expect(page.nextCursor).toBe(
      encodeCursor(Date.parse("2026-12-20T10:00:00Z"), "a"),
    );
  });

  it("returns no cursor on the last page", async () => {
    const { db } = fakeQuery([{ id: "a", data: log("2026-12-20T10:00:00Z") }]);
    const page = await new AuditService(db).list("biz_1", { limit: 2 });
    expect(page.nextCursor).toBeNull();
  });

  it("filters by type and resumes after the cursor", async () => {
    const { db, calls } = fakeQuery([]);
    const cursor = encodeCursor(Date.parse("2026-12-20T11:00:00Z"), "b");
    await new AuditService(db).list("biz_1", {
      type: "payment",
      limit: 25,
      cursor,
    });

    expect(calls).toContainEqual(["where", "target.type", "==", "payment"]);
    const startAfter = calls.find(([name]) => name === "startAfter");
    expect(startAfter?.[1]).toEqual(at("2026-12-20T11:00:00Z"));
    expect(startAfter?.[2]).toBe("b");
  });

  it("rejects a malformed cursor with VALIDATION_FAILED", async () => {
    const { db } = fakeQuery([]);
    await expect(
      new AuditService(db).list("biz_1", { limit: 25, cursor: "not-a-cursor" }),
    ).rejects.toMatchObject({ response: { code: "VALIDATION_FAILED" } });
  });
});
