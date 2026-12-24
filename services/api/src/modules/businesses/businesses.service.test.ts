import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { AuditService } from "../audit/audit.service.js";
import type { CustomClaimsService } from "../auth/custom-claims.service.js";
import type { MeService } from "../me/me.service.js";
import { BusinessesService, MAX_MEMBERSHIPS } from "./businesses.service.js";

/**
 * A minimal in-memory Firestore: documents by path, and a transaction that applies its
 * writes only if the callback succeeds, like the real one.
 */
function fakeFirestore(initial: Record<string, Record<string, unknown>>) {
  const docs = new Map(Object.entries(initial));
  let autoId = 0;
  const ref = (path: string) => ({
    path,
    get: () =>
      Promise.resolve({ exists: docs.has(path), data: () => docs.get(path) }),
  });
  const db = {
    doc: ref,
    collection: (path: string) => ({
      doc: (id?: string) => ref(`${path}/${id ?? `auto${String(++autoId)}`}`),
    }),
    runTransaction: async <T>(
      callback: (transaction: unknown) => Promise<T>,
    ): Promise<T> => {
      const writes: (() => void)[] = [];
      const transaction = {
        get: (doc: { path: string }) => ref(doc.path).get(),
        create: (doc: { path: string }, data: Record<string, unknown>) => {
          if (docs.has(doc.path)) throw new Error(`exists: ${doc.path}`);
          writes.push(() => docs.set(doc.path, data));
        },
        update: (doc: { path: string }, data: Record<string, unknown>) => {
          writes.push(() => {
            const next = { ...docs.get(doc.path) };
            for (const [key, value] of Object.entries(data)) {
              const [head, ...rest] = key.split(".");
              if (head === undefined) continue;
              if (rest.length === 0) next[head] = value;
              else
                next[head] = {
                  ...(next[head] as object),
                  [rest.join(".")]: value,
                };
            }
            docs.set(doc.path, next);
          });
        },
      };
      const result = await callback(transaction);
      for (const write of writes) write();
      return result;
    },
  };
  return { db: db as unknown as Firestore, docs };
}

const caller: AuthUser = {
  uid: "uOwner123" as AuthUser["uid"],
  email: "adaeze@studio.example",
  emailVerified: true,
  name: "Adaeze",
  picture: null,
  claims: { biz: {} },
  authTime: new Date(),
  signInProvider: "password",
};

const input = {
  name: "Adaeze Studio",
  type: "agency",
  country: "NG",
  timezone: "Africa/Lagos",
  defaultCurrency: "USDC",
} as const;

describe("BusinessesService", () => {
  const ensureUser = vi.fn();
  const syncMembershipClaims = vi.fn();
  let store: ReturnType<typeof fakeFirestore>;
  let service: BusinessesService;

  beforeEach(() => {
    ensureUser.mockReset().mockResolvedValue(undefined);
    syncMembershipClaims.mockReset().mockResolvedValue({});
    store = fakeFirestore({
      "users/uOwner123": { memberships: {}, defaultBusinessId: null },
    });
    service = new BusinessesService(
      store.db,
      { ensureUser } as unknown as MeService,
      { syncMembershipClaims } as unknown as CustomClaimsService,
      new AuditService(store.db),
    );
  });

  it("creates the business, owner membership, audit log and user index together", async () => {
    const business = await service.create(caller, input, "req-1");

    expect(business).toMatchObject({
      name: "Adaeze Studio",
      type: "agency",
      ownerUid: "uOwner123",
      onboardingStep: "team",
      onboardingCompletedAt: null,
    });
    const id = business.id;
    expect(store.docs.get(`businesses/${id}`)).toMatchObject({
      name: "Adaeze Studio",
    });
    expect(store.docs.get(`businesses/${id}/members/uOwner123`)).toMatchObject({
      role: "owner",
      email: "adaeze@studio.example",
      deletedAt: null,
    });
    const audit = [...store.docs.entries()].find(([path]) =>
      path.startsWith(`businesses/${id}/audit_logs/`),
    )?.[1];
    expect(audit).toMatchObject({
      action: "business.created",
      actor: "uOwner123",
      actorRole: "owner",
      actorName: "Adaeze",
      target: { type: "business", id },
      targetLabel: "Adaeze Studio",
      requestId: "req-1",
    });
    expect(store.docs.get("users/uOwner123")).toMatchObject({
      memberships: { [id]: "owner" },
      defaultBusinessId: id,
    });
    expect(syncMembershipClaims).toHaveBeenCalledWith("uOwner123", [id]);
  });

  it("keeps an existing default business when creating another", async () => {
    store.docs.set("users/uOwner123", {
      memberships: { first_biz: "owner" },
      defaultBusinessId: "first_biz",
    });
    await service.create(caller, input, null);
    expect(store.docs.get("users/uOwner123")?.defaultBusinessId).toBe(
      "first_biz",
    );
  });

  it("writes nothing when the user is at the membership limit", async () => {
    const memberships = Object.fromEntries(
      Array.from({ length: MAX_MEMBERSHIPS }, (_, i) => [
        `b${String(i)}`,
        "member",
      ]),
    );
    store.docs.set("users/uOwner123", { memberships, defaultBusinessId: "b0" });
    const before = store.docs.size;

    await expect(service.create(caller, input, null)).rejects.toMatchObject({
      response: { code: "BUSINESS_LIMIT_REACHED" },
    });
    expect(store.docs.size).toBe(before);
    expect(syncMembershipClaims).not.toHaveBeenCalled();
  });

  it("still succeeds if setting custom claims fails after the commit", async () => {
    syncMembershipClaims.mockRejectedValueOnce(new Error("auth down"));
    const business = await service.create(caller, input, null);
    expect(store.docs.has(`businesses/${business.id}`)).toBe(true);
  });

  it("rejects an unknown time zone before writing", async () => {
    await expect(
      service.create(caller, { ...input, timezone: "Mars/Olympus" }, null),
    ).rejects.toMatchObject({ response: { code: "INVALID_TIMEZONE" } });
    expect(ensureUser).not.toHaveBeenCalled();
  });

  it("saves onboarding progress, and finishing is final", async () => {
    const { id } = await service.create(caller, input, null);
    const context: BusinessContext = {
      id: id as BusinessContext["id"],
      role: "owner",
    };

    const team = await service.updateOnboarding(context, {
      step: "payments",
      teamSize: "6_20",
      goals: ["invoicing", "invoicing", "payments"],
    });
    expect(team).toMatchObject({
      onboardingStep: "payments",
      teamSize: "6_20",
      goals: ["invoicing", "payments"],
      onboardingCompletedAt: null,
    });

    const done = await service.updateOnboarding(context, { step: "done" });
    expect(done.onboardingStep).toBe("done");
    expect(done.onboardingCompletedAt).not.toBeNull();

    const again = await service.updateOnboarding(context, { step: "team" });
    expect(again.onboardingStep).toBe("done");
  });
});
