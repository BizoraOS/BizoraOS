import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ApiErrorSchema,
  apiResource,
  BusinessIdSchema,
  MoneySchema,
  roleAtLeast,
} from "./index.js";

describe("MoneySchema", () => {
  it("accepts integer minor-unit strings and rejects anything float-like", () => {
    expect(MoneySchema.parse({ amount: "1999", currency: "USD" })).toEqual({
      amount: "1999",
      currency: "USD",
    });
    expect(
      MoneySchema.safeParse({ amount: "-50", currency: "USDC" }).success,
    ).toBe(true);

    for (const amount of ["19.99", "1e3", "007", "-0", "", " 1"]) {
      expect(MoneySchema.safeParse({ amount, currency: "USD" }).success).toBe(
        false,
      );
    }
    expect(
      MoneySchema.safeParse({ amount: 1999, currency: "USD" }).success,
    ).toBe(false);
    expect(
      MoneySchema.safeParse({ amount: "1", currency: "usd" }).success,
    ).toBe(false);
  });
});

describe("ids and ApiError", () => {
  it("rejects ids that are not Firestore-safe", () => {
    expect(BusinessIdSchema.safeParse("biz_123-AbC").success).toBe(true);
    expect(BusinessIdSchema.safeParse("a/b").success).toBe(false);
    expect(BusinessIdSchema.safeParse("..").success).toBe(false);
  });

  it("matches the API error envelope", () => {
    const body = {
      error: { code: "NOT_FOUND", message: "Cannot GET /x", requestId: "r1" },
    };
    expect(ApiErrorSchema.parse(body)).toEqual(body);
    expect(ApiErrorSchema.safeParse({ message: "nope" }).success).toBe(false);
  });
});

describe("apiResource", () => {
  it("adds id and sends dates as ISO strings", () => {
    const Resource = apiResource(
      z.object({
        name: z.string(),
        createdAt: z.date(),
        deletedAt: z.date().nullable(),
      }),
    );
    const doc = {
      id: "abc",
      name: "Acme",
      createdAt: "2026-12-07T10:00:00.000Z",
      deletedAt: null,
    };
    expect(Resource.parse(doc)).toEqual(doc);
    expect(Resource.safeParse({ ...doc, createdAt: new Date() }).success).toBe(
      false,
    );
    expect(Resource.safeParse({ ...doc, id: undefined }).success).toBe(false);
  });
});

describe("roleAtLeast", () => {
  it("orders roles owner > admin > member", () => {
    expect(roleAtLeast("owner", "admin")).toBe(true);
    expect(roleAtLeast("admin", "admin")).toBe(true);
    expect(roleAtLeast("member", "admin")).toBe(false);
    expect(roleAtLeast("admin", "owner")).toBe(false);
  });
});
