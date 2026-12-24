import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
  type TokenOptions,
} from "@firebase/rules-unit-testing";
import { COLLECTIONS, paths, ROLE_CLAIM } from "@stellaros/types";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const BIZ = "biz_lagos01";
const OTHER_BIZ = "biz_accra02";

// Identities. Roles come only from custom claims, exactly as the API sets them.
const OWNER = { uid: "uOwner", claims: { biz: { [BIZ]: ROLE_CLAIM.owner } } };
const ADMIN = { uid: "uAdmin", claims: { biz: { [BIZ]: ROLE_CLAIM.admin } } };
const MEMBER = {
  uid: "uMember",
  claims: { biz: { [BIZ]: ROLE_CLAIM.member } },
};
/** Signed in, but a member of a different business only. */
const OUTSIDER = {
  uid: "uOutsider",
  claims: { biz: { [OTHER_BIZ]: ROLE_CLAIM.owner } },
};

const MEMBER_READABLE = [
  "members",
  "customers",
  "invoices",
  "products",
  "inventoryMovements",
  "agentRuns",
] as const;
const ADMIN_ONLY = [
  "payments",
  "wallets",
  "transactions",
  "ledgerEntries",
  "auditLogs",
  "invitations",
] as const;

let env: RulesTestEnvironment;

function db(identity?: { uid: string; claims: TokenOptions }): Firestore {
  const context = identity
    ? env.authenticatedContext(identity.uid, identity.claims)
    : env.unauthenticatedContext();
  return context.firestore() as unknown as Firestore;
}

const base = {
  createdAt: new Date(),
  updatedAt: new Date(),
  createdBy: "system",
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-stellaros",
    firestore: {
      rules: readFileSync(
        new URL("../firestore.rules", import.meta.url),
        "utf8",
      ),
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

// Seed one document in every collection, bypassing rules (as the API's Admin SDK would).
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const admin = context.firestore() as unknown as Firestore;
    const seed = (path: string, data: object) =>
      setDoc(doc(admin, path), { ...base, ...data });

    await seed(paths.user(MEMBER.uid), {
      email: "chidi@studio.example",
      claimsVersion: 1,
      preferences: { theme: "system", locale: "en-NG" },
    });
    await seed(`${paths.notifications(MEMBER.uid)}/n1`, {
      businessId: BIZ,
      title: "INV-0042 paid",
      readAt: null,
    });
    for (const businessId of [BIZ, OTHER_BIZ]) {
      await seed(paths.business(businessId), { name: businessId });
      for (const name of [
        ...MEMBER_READABLE,
        ...ADMIN_ONLY,
        "counters",
      ] as const) {
        await seed(`${paths.inBusiness(businessId, name)}/d1`, { businessId });
      }
      await seed(`${paths.agentMessages(businessId, "d1")}/m1`, {
        sequence: 0,
      });
    }
    await seed(paths.walletSecret("wal_1"), {
      businessId: BIZ,
      ciphertext: "c2VjcmV0",
    });
    await seed(paths.paymentRef("SOS-7K3F9Q2M"), {
      businessId: BIZ,
      invoiceId: "d1",
    });
  });
});

describe("unauthenticated user", () => {
  it("cannot read any business data", async () => {
    const anon = db();
    await assertFails(getDoc(doc(anon, paths.business(BIZ))));
    await assertFails(
      getDoc(doc(anon, `${paths.inBusiness(BIZ, "invoices")}/d1`)),
    );
    await assertFails(
      getDocs(collection(anon, paths.inBusiness(BIZ, "customers"))),
    );
  });

  it("cannot read users or write anything", async () => {
    const anon = db();
    await assertFails(getDoc(doc(anon, paths.user(MEMBER.uid))));
    await assertFails(
      setDoc(doc(anon, `${paths.inBusiness(BIZ, "invoices")}/new`), base),
    );
  });
});

describe("non-member (member of another business only)", () => {
  it("cannot read the business or any of its collections", async () => {
    const outsider = db(OUTSIDER);
    await assertFails(getDoc(doc(outsider, paths.business(BIZ))));
    for (const name of [...MEMBER_READABLE, ...ADMIN_ONLY]) {
      await assertFails(
        getDoc(doc(outsider, `${paths.inBusiness(BIZ, name)}/d1`)),
      );
    }
    await assertFails(
      getDocs(collection(outsider, paths.inBusiness(BIZ, "invoices"))),
    );
    await assertFails(
      getDoc(doc(outsider, `${paths.agentMessages(BIZ, "d1")}/m1`)),
    );
  });

  it("can still read its own business", async () => {
    await assertSucceeds(getDoc(doc(db(OUTSIDER), paths.business(OTHER_BIZ))));
  });

  it("cannot read another user's profile or notifications", async () => {
    const outsider = db(OUTSIDER);
    await assertFails(getDoc(doc(outsider, paths.user(MEMBER.uid))));
    await assertFails(
      getDocs(collection(outsider, paths.notifications(MEMBER.uid))),
    );
  });
});

describe("member", () => {
  it("can read the business and everyday collections", async () => {
    const member = db(MEMBER);
    await assertSucceeds(getDoc(doc(member, paths.business(BIZ))));
    for (const name of MEMBER_READABLE) {
      await assertSucceeds(
        getDoc(doc(member, `${paths.inBusiness(BIZ, name)}/d1`)),
      );
    }
    await assertSucceeds(
      getDocs(collection(member, paths.inBusiness(BIZ, "invoices"))),
    );
    await assertSucceeds(
      getDoc(doc(member, `${paths.agentMessages(BIZ, "d1")}/m1`)),
    );
  });

  it("cannot read money or governance collections", async () => {
    const member = db(MEMBER);
    for (const name of ADMIN_ONLY) {
      await assertFails(
        getDoc(doc(member, `${paths.inBusiness(BIZ, name)}/d1`)),
      );
    }
    await assertFails(
      getDocs(collection(member, paths.inBusiness(BIZ, "payments"))),
    );
  });

  it("cannot write tenant data (all writes go through the API)", async () => {
    const member = db(MEMBER);
    const invoice = doc(member, `${paths.inBusiness(BIZ, "invoices")}/d1`);
    await assertFails(
      setDoc(doc(member, `${paths.inBusiness(BIZ, "invoices")}/new`), base),
    );
    await assertFails(updateDoc(invoice, { status: "paid" }));
    await assertFails(deleteDoc(invoice));
    await assertFails(
      updateDoc(doc(member, paths.business(BIZ)), { name: "Hacked" }),
    );
    await assertFails(
      setDoc(doc(member, `${paths.inBusiness(BIZ, "members")}/${MEMBER.uid}`), {
        role: "owner",
      }),
    );
  });

  it("cannot read another business", async () => {
    await assertFails(getDoc(doc(db(MEMBER), paths.business(OTHER_BIZ))));
  });

  it("can read their own user document and update only preferences", async () => {
    const member = db(MEMBER);
    const me = doc(member, paths.user(MEMBER.uid));
    await assertSucceeds(getDoc(me));
    await assertSucceeds(
      updateDoc(me, {
        preferences: { theme: "dark", locale: "en-NG" },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(me, { claimsVersion: 99, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(me, {
        preferences: { theme: "dark", locale: "en", isAdmin: true },
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(me, { preferences: { theme: "neon", locale: "en" } }),
    );
  });

  it("can mark their own notification read, once, and change nothing else", async () => {
    const member = db(MEMBER);
    const notification = doc(member, `${paths.notifications(MEMBER.uid)}/n1`);
    await assertSucceeds(getDoc(notification));
    await assertFails(
      updateDoc(notification, {
        title: "Edited",
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(notification, {
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(notification, {
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe("admin and owner", () => {
  it("admin can read money and governance collections", async () => {
    const admin = db(ADMIN);
    for (const name of ADMIN_ONLY) {
      await assertSucceeds(
        getDoc(doc(admin, `${paths.inBusiness(BIZ, name)}/d1`)),
      );
    }
  });

  it("owner can read everything a member can, plus money collections", async () => {
    const owner = db(OWNER);
    for (const name of [...MEMBER_READABLE, ...ADMIN_ONLY]) {
      await assertSucceeds(
        getDoc(doc(owner, `${paths.inBusiness(BIZ, name)}/d1`)),
      );
    }
  });

  it("owner still cannot write tenant data directly", async () => {
    const owner = db(OWNER);
    await assertFails(
      setDoc(doc(owner, `${paths.inBusiness(BIZ, "payments")}/fake`), {
        ...base,
        amount: { amount: "1", currency: "USDC" },
      }),
    );
    await assertFails(
      updateDoc(doc(owner, `${paths.inBusiness(BIZ, "transactions")}/d1`), {
        status: "approved",
      }),
    );
  });
});

describe("API-only collections", () => {
  it("nobody reads wallet secrets, wallet challenges, payment refs or counters, not even the owner", async () => {
    for (const identity of [OWNER, ADMIN, MEMBER, OUTSIDER, undefined]) {
      const client = db(identity);
      await assertFails(getDoc(doc(client, paths.walletSecret("wal_1"))));
      await assertFails(getDocs(collection(client, COLLECTIONS.walletSecrets)));
      await assertFails(
        getDoc(doc(client, `${paths.inBusiness(BIZ, "walletChallenges")}/c1`)),
      );
      await assertFails(
        getDocs(collection(client, paths.inBusiness(BIZ, "walletChallenges"))),
      );
      await assertFails(getDoc(doc(client, paths.paymentRef("SOS-7K3F9Q2M"))));
      await assertFails(
        getDoc(doc(client, `${paths.inBusiness(BIZ, "counters")}/d1`)),
      );
    }
  });
});
