/**
 * Fills the local Firebase emulators with one demo business, ready to sign in to:
 *
 *   pnpm emulators   # in one terminal
 *   pnpm seed        # in another; sign in as demo@stellaros.test / demo-password
 *
 * Writes an owner in the Auth emulator plus, in Firestore: the business, its member and
 * owner user documents, a wallet, 20 customers, 8 products, 50 invoices in every status,
 * their payments (with the incoming transactions and payment_refs behind them), the
 * invoice number counter, a failed withdrawal, an agent run waiting for approval, and
 * a few of the owner's notifications (some unread). Every document is parsed with its @stellaros/types schema
 * before it is written.
 *
 * Safe to re-run: it deletes the demo business and rewrites it. Data is generated from a
 * fixed seed, so every run produces the same customers and invoices; dates are relative
 * to today so due, overdue and paid invoices stay believable.
 *
 * It refuses to run unless both emulator hosts point at this machine and the project id
 * starts with "demo-", which Firebase never routes to a real project.
 */
import {
  type AgentRun,
  AgentRunSchema,
  type Business,
  BusinessSchema,
  COLLECTIONS,
  type Counter,
  CounterSchema,
  type Customer,
  CustomerSchema,
  type Invoice,
  type InvoiceLineItem,
  InvoiceSchema,
  type InvoiceStatus,
  type Member,
  MemberSchema,
  type Money,
  type Payment,
  type PaymentRef,
  PaymentRefSchema,
  PaymentSchema,
  paths,
  type Product,
  ProductSchema,
  ROLE_CLAIM,
  type Transaction,
  TransactionSchema,
  type User,
  type UserNotification,
  UserNotificationSchema,
  UserSchema,
  type Wallet,
  WalletSchema,
} from "@stellaros/types";
import {
  addDays,
  addMoney,
  formatMoney,
  multiplyMoney,
  subtractMoney,
  toIsoDate,
} from "@stellaros/utils";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Environment: emulators only.
// ---------------------------------------------------------------------------

const localHost = z
  .string()
  .regex(
    /^(?:127\.0\.0\.1|localhost):\d{2,5}$/,
    "must be host:port on 127.0.0.1 or localhost",
  );

const env = z
  .object({
    FIRESTORE_EMULATOR_HOST: localHost.default("127.0.0.1:8080"),
    FIREBASE_AUTH_EMULATOR_HOST: localHost.default("127.0.0.1:9099"),
    FIREBASE_PROJECT_ID: z
      .string()
      .startsWith("demo-", 'must start with "demo-"')
      .default("demo-stellaros"),
  })
  .parse(process.env);

// firebase-admin reads the emulator hosts from the environment.
process.env.FIRESTORE_EMULATOR_HOST = env.FIRESTORE_EMULATOR_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = env.FIREBASE_AUTH_EMULATOR_HOST;

const app = initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
const db = getFirestore(app);
const auth = getAuth(app);

// ---------------------------------------------------------------------------
// Fixed identities. Emulator-only credentials, not secrets.
// ---------------------------------------------------------------------------

const OWNER = {
  uid: "demo-owner",
  email: "demo@stellaros.test",
  password: "demo-password",
  displayName: "Adaeze Okafor",
};
const BUSINESS_ID = "demo-business";
const WALLET_ID = "demo-wallet";
const CURRENCY = "USDC";
const NOW = new Date();

// ---------------------------------------------------------------------------
// Deterministic randomness (mulberry32), so every run writes the same data.
// ---------------------------------------------------------------------------

let state = 0x5eed;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function int(min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}
function pick<T>(items: readonly T[]): T {
  const item = items[int(0, items.length - 1)];
  if (item === undefined) throw new Error("pick() from an empty list");
  return item;
}
function chars(alphabet: string, length: number): string {
  return Array.from({ length }, () =>
    alphabet.charAt(int(0, alphabet.length - 1)),
  ).join("");
}
const UPPER_DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const HEX = "0123456789abcdef";
const URL_SAFE =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * Matches StellarPublicKeySchema but is not a real key (no valid checksum), so nobody
 * can send test USDC to it by mistake.
 */
const fakePublicKey = () => `G${chars(BASE32, 55)}`;
const fakeTxHash = () => chars(HEX, 64);

/** Whole USDC to Money: 1 USDC is 10,000,000 minor units (7 decimals). */
function usdc(whole: number): Money {
  return multiplyMoney({ amount: "10000000", currency: CURRENCY }, whole);
}
const ZERO: Money = { amount: "0", currency: CURRENCY };

function daysAgo(days: number, hour = 10): Date {
  const date = addDays(NOW, -days);
  date.setUTCHours(hour, int(0, 59), 0, 0);
  // "Today at 10:00" may not have happened yet: never seed the future.
  return date > NOW ? new Date(NOW.getTime() - int(5, 90) * 60_000) : date;
}

// ---------------------------------------------------------------------------
// Documents.
// ---------------------------------------------------------------------------

const audit = (createdAt: Date, createdBy = OWNER.uid) => ({
  createdAt,
  updatedAt: createdAt,
  createdBy,
});
const live = { deletedAt: null, deletedBy: null };
const businessCreatedAt = daysAgo(150);

const business: Business = BusinessSchema.parse({
  name: "Adaeze Studio",
  type: "agency",
  legalName: "Adaeze Studio Ltd",
  country: "NG",
  timezone: "Africa/Lagos",
  defaultCurrency: CURRENCY,
  logoPath: null,
  address: {
    line1: "12 Admiralty Way",
    line2: "Lekki Phase 1",
    city: "Lagos",
    region: "Lagos",
    postalCode: "106104",
    country: "NG",
  },
  taxId: null,
  invoiceSettings: {
    numberPrefix: "INV",
    defaultDueDays: 14,
    footerNote: "Thank you for your business.",
  },
  ownerUid: OWNER.uid,
  status: "active",
  kycStatus: "not_started",
  plan: "free",
  teamSize: "2_5",
  goals: ["invoicing", "payments"],
  onboardingStep: "done",
  onboardingCompletedAt: businessCreatedAt,
  ...audit(businessCreatedAt),
  ...live,
});

const member: Member = MemberSchema.parse({
  role: "owner",
  email: OWNER.email,
  displayName: OWNER.displayName,
  invitedBy: null,
  joinedAt: businessCreatedAt,
  ...audit(businessCreatedAt),
  ...live,
});

const user: User = UserSchema.parse({
  email: OWNER.email,
  displayName: OWNER.displayName,
  photoUrl: null,
  defaultBusinessId: BUSINESS_ID,
  memberships: { [BUSINESS_ID]: "owner" },
  claimsVersion: 1,
  preferences: { theme: "system", locale: "en-NG" },
  ...audit(businessCreatedAt),
  ...live,
});

const CUSTOMERS: readonly [
  name: string,
  company: string | null,
  country: string,
][] = [
  ["Daniel Mensah", "Acme Ltd", "GB"],
  ["Priya Raman", "Brightline Labs", "US"],
  ["Tomás Herrera", "Northwind Traders", "ES"],
  ["Chloé Martin", "Atelier Lumière", "FR"],
  ["Kwame Asante", "Gold Coast Logistics", "GH"],
  ["Hannah Becker", "Kranich Software", "DE"],
  ["Samuel Ochieng", "Savanna Ventures", "KE"],
  ["Emily Carter", null, "US"],
  ["Yusuf Bello", "Sahel Foods", "NG"],
  ["Lina Haddad", "Cedar & Co", "AE"],
  ["Marco Rossi", "Studio Ventuno", "IT"],
  ["Aiko Tanaka", "Kumo Digital", "JP"],
  ["Olivia Brown", "Maple Grove Media", "CA"],
  ["Chidi Eze", "Eze Holdings", "NG"],
  ["Sofia Lindqvist", "Fjord Analytics", "SE"],
  ["Rafael Costa", "Costa Imports", "BR"],
  ["Grace Wanjiru", null, "KE"],
  ["Liam O'Connor", "Harbour Design", "IE"],
  ["Fatima Diallo", "Teranga Travel", "SN"],
  ["Noah Fischer", "Alpenrose GmbH", "CH"],
];

const customers = CUSTOMERS.map(([name, companyName, country], index) => {
  const createdAt = daysAgo(140 - index * 3);
  const local =
    name
      .toLowerCase()
      .split(" ")[0]
      ?.replace(/[^a-z]/g, "") ?? "";
  const domain = (companyName ?? `${name} mail`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const customer: Customer = CustomerSchema.parse({
    name,
    nameLower: name.toLowerCase(),
    companyName,
    // .example is reserved (RFC 2606): never a real inbox.
    email: `${local}@${domain}.example`,
    phone: null,
    address: null,
    country,
    taxId: null,
    defaultCurrency: CURRENCY,
    notes: null,
    archivedAt: null,
    ...audit(createdAt),
    ...live,
  });
  return { id: `customer-${String(index + 1).padStart(2, "0")}`, customer };
});

const PRODUCTS: readonly [name: string, unit: string, price: number][] = [
  ["Brand identity package", "project", 1800],
  ["Website design", "project", 2400],
  ["Landing page", "page", 650],
  ["Design retainer", "month", 1200],
  ["UX consulting", "hour", 90],
  ["Copywriting", "hour", 60],
  ["Social media kit", "kit", 350],
  ["Illustration", "piece", 220],
];

const products = PRODUCTS.map(([name, unit, price], index) => {
  const createdAt = daysAgo(145 - index);
  const product: Product = ProductSchema.parse({
    name,
    nameLower: name.toLowerCase(),
    sku: `SVC-${String(index + 1).padStart(3, "0")}`,
    description: null,
    unitPrice: usdc(price),
    unit,
    // Services: no stock to track (inventory is post-MVP).
    trackInventory: false,
    stockQuantity: 0,
    reorderPoint: null,
    archivedAt: null,
    ...audit(createdAt),
    ...live,
  });
  return { id: `product-${String(index + 1).padStart(2, "0")}`, product };
});

/** 50 invoices: the mix a three-month-old studio might have. */
const STATUSES: readonly InvoiceStatus[] = [
  ...Array<InvoiceStatus>(16).fill("paid"),
  ...Array<InvoiceStatus>(12).fill("sent"),
  ...Array<InvoiceStatus>(8).fill("overdue"),
  ...Array<InvoiceStatus>(6).fill("partially_paid"),
  ...Array<InvoiceStatus>(6).fill("draft"),
  ...Array<InvoiceStatus>(2).fill("void"),
];

/** Issue date, in days before today, that suits the status and a 14-day term. */
function issuedDaysAgo(status: InvoiceStatus): number {
  switch (status) {
    case "paid":
    case "void":
      return int(20, 120);
    case "overdue":
      return int(16, 75);
    case "sent":
    case "partially_paid":
      return int(0, 12);
    case "draft":
      return int(0, 3);
  }
}

const walletAddress = fakePublicKey();
const invoices: { id: string; invoice: Invoice }[] = [];
const payments: { id: string; payment: Payment }[] = [];
const transactions: { id: string; transaction: Transaction }[] = [];
const paymentRefs: { id: string; ref: PaymentRef }[] = [];

function addPayment(
  invoice: { id: string; customerId: string; reference: string | null } | null,
  amount: Money,
  receivedAt: Date,
): void {
  const operationId =
    String(int(100_000_000, 999_999_999)) +
    String(payments.length).padStart(4, "0");
  const transactionId = `tx-${operationId}`;
  const txHash = fakeTxHash();
  const fromAccount = fakePublicKey();
  const memo = invoice?.reference ?? null;
  transactions.push({
    id: transactionId,
    transaction: TransactionSchema.parse({
      walletId: WALLET_ID,
      direction: "incoming",
      kind: "payment_received",
      status: "confirmed",
      amount,
      fee: null,
      counterparty: fromAccount,
      memo,
      unsignedXdr: null,
      proposalHash: null,
      proposedBy: null,
      approvedBy: null,
      approvedAt: null,
      txHash,
      ledger: int(1_000_000, 2_000_000),
      submittedAt: null,
      confirmedAt: receivedAt,
      failureReason: null,
      ...audit(receivedAt, "system:payment-watcher"),
    }),
  });
  payments.push({
    id: operationId,
    payment: PaymentSchema.parse({
      invoiceId: invoice?.id ?? null,
      customerId: invoice?.customerId ?? null,
      walletId: WALLET_ID,
      transactionId,
      amount,
      matchStatus: invoice === null ? "unmatched" : "matched",
      stellarOperationId: operationId,
      txHash,
      fromAccount,
      memo,
      receivedAt,
      assignedBy: null,
      assignedAt: null,
      ...audit(receivedAt, "system:payment-watcher"),
    }),
  });
}

STATUSES.forEach((status, index) => {
  const id = `invoice-${String(index + 1).padStart(3, "0")}`;
  const { id: customerId, customer } = pick(customers);
  const issued = issuedDaysAgo(status);
  const issueDate = daysAgo(issued, 9);
  const dueDate = addDays(issueDate, business.invoiceSettings.defaultDueDays);

  // Partially paid invoices need two lines: the first one is what was paid.
  const lineCount = status === "partially_paid" ? int(2, 3) : int(1, 3);
  const lineItems: InvoiceLineItem[] = Array.from(
    { length: lineCount },
    (_, line) => {
      const { id: productId, product } = pick(products);
      const quantity = product.unit === "hour" ? int(4, 40) : int(1, 2);
      return {
        id: `line-${String(line + 1)}`,
        description: product.name,
        quantity: String(quantity),
        unitPrice: product.unitPrice,
        // Tax and discounts stay at zero: no rate maths in seed data.
        taxRateBps: 0,
        productId,
        lineTotal: multiplyMoney(product.unitPrice, quantity),
      };
    },
  );
  const total = lineItems.reduce(
    (sum, line) => addMoney(sum, line.lineTotal),
    ZERO,
  );

  const sent = status !== "draft";
  const sentAt = sent ? addDays(issueDate, 0) : null;
  const reference = sent ? `SOS-${chars(UPPER_DIGITS, 8)}` : null;
  const firstLine = lineItems[0]?.lineTotal ?? ZERO;

  let amountPaid = ZERO;
  let paidAt: Date | null = null;
  const pay = (amount: Money, at: Date) => {
    addPayment({ id, customerId, reference }, amount, at);
    amountPaid = addMoney(amountPaid, amount);
  };
  if (status === "paid") {
    paidAt = daysAgo(Math.max(0, issued - int(1, 13)), 14);
    // Some clients pay in two parts.
    if (lineItems.length > 1 && random() < 0.3) {
      pay(firstLine, daysAgo(Math.max(0, issued - 1), 11));
      pay(subtractMoney(total, firstLine), paidAt);
    } else {
      pay(total, paidAt);
    }
  } else if (status === "partially_paid") {
    pay(firstLine, daysAgo(Math.max(0, issued - 1), 15));
  }

  const createdAt = issueDate;
  invoices.push({
    id,
    invoice: InvoiceSchema.parse({
      number: `${business.invoiceSettings.numberPrefix}-${String(index + 1).padStart(4, "0")}`,
      status,
      customerId,
      customerSnapshot: {
        name: customer.name,
        companyName: customer.companyName,
        email: customer.email,
        address: customer.address,
      },
      currency: CURRENCY,
      lineItems,
      subtotal: total,
      discountTotal: ZERO,
      taxTotal: ZERO,
      total,
      amountPaid,
      amountDue: status === "void" ? ZERO : subtractMoney(total, amountPaid),
      issueDate: toIsoDate(issueDate),
      dueDate: toIsoDate(dueDate),
      notes: null,
      terms: null,
      paymentReference: reference,
      receivingWalletId: sent ? WALLET_ID : null,
      publicLinkId: sent ? chars(URL_SAFE, 24) : null,
      pdfPath: null,
      source: "manual",
      agentRunId: null,
      sentAt,
      paidAt,
      voidedAt: status === "void" ? addDays(issueDate, 2) : null,
      voidReason: status === "void" ? "Issued to the wrong client." : null,
      ...audit(createdAt),
      ...live,
    }),
  });
  if (reference !== null) {
    paymentRefs.push({
      id: reference,
      ref: PaymentRefSchema.parse({
        businessId: BUSINESS_ID,
        invoiceId: id,
        walletId: WALLET_ID,
        ...audit(createdAt, "system"),
      }),
    });
  }
});

// Two payments that arrived without a reference, for Payments → Unmatched.
addPayment(null, usdc(450), daysAgo(3, 16));
addPayment(null, usdc(1200), daysAgo(1, 8));

const balance = payments.reduce(
  (sum, { payment }) => addMoney(sum, payment.amount),
  ZERO,
);

const wallet: Wallet = WalletSchema.parse({
  type: "custodial",
  network: "testnet",
  publicKey: walletAddress,
  label: "Demo wallet (seed data)",
  status: "active",
  trustlines: [
    {
      assetCode: CURRENCY,
      // Circle's testnet USDC issuer.
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      status: "active",
    },
  ],
  balances: [balance],
  balancesUpdatedAt: NOW,
  isDefaultReceiving: true,
  verifiedAt: null,
  ...audit(businessCreatedAt, "system"),
  ...live,
});

// A withdrawal that failed, for "Needs your attention". Failed outgoing transfers
// never move money, so the wallet balance above is unaffected.
const failedAt = daysAgo(2, 13);
transactions.push({
  id: "tx-withdrawal-failed",
  transaction: TransactionSchema.parse({
    walletId: WALLET_ID,
    direction: "outgoing",
    kind: "withdrawal",
    status: "failed",
    amount: usdc(500),
    fee: null,
    counterparty: fakePublicKey(),
    memo: null,
    unsignedXdr: null,
    proposalHash: chars(HEX, 64),
    proposedBy: OWNER.uid,
    approvedBy: OWNER.uid,
    approvedAt: failedAt,
    txHash: null,
    ledger: null,
    submittedAt: failedAt,
    confirmedAt: null,
    failureReason: "The destination wallet can't receive USDC yet.",
    ...audit(failedAt),
  }),
});

// An Invoice Agent run waiting for the owner to approve sending a draft.
const agentRunAt = daysAgo(0, 8);
const agentRun: AgentRun = AgentRunSchema.parse({
  agent: "invoice",
  trigger: "user",
  status: "waiting_for_approval",
  outcome: null,
  input: {
    prompt:
      "Invoice Acme Ltd 2,400 USDC for the March brand refresh, due in 14 days, and send it.",
  },
  promptVersion: "invoice.v1",
  model: "gemini-3-pro",
  pendingApprovals: 1,
  outputRef: null,
  usage: { inputTokens: 1840, outputTokens: 412, costMicrosUsd: 3100 },
  error: null,
  review: null,
  startedAt: agentRunAt,
  completedAt: null,
  ...audit(agentRunAt),
});

const counter: Counter = CounterSchema.parse({
  value: invoices.length,
  ...audit(businessCreatedAt, "system"),
  updatedAt: NOW,
});

/** What the payment watcher and agents would have told the owner lately. */
const notificationSpecs = [
  ...invoices
    .filter(({ invoice }) => invoice.status === "paid")
    .slice(-3)
    .map(({ id, invoice }) => ({
      id,
      type: "invoice_paid" as const,
      title: `${invoice.customerSnapshot.companyName ?? invoice.customerSnapshot.name} paid ${invoice.number}`,
      body: `${formatMoney(invoice.total)} received.`,
      link: `/invoices/${id}`,
      at: invoice.paidAt ?? NOW,
      subject: { type: "invoice" as const, id },
    })),
  ...payments
    .filter(({ payment }) => payment.matchStatus === "unmatched")
    .map(({ id, payment }) => ({
      id,
      type: "payment_unmatched" as const,
      title: "Payment without a reference",
      body: `We received ${formatMoney(payment.amount)} without a payment reference. Choose the invoice it's for.`,
      link: "/payments",
      at: payment.receivedAt,
      subject: { type: "payment" as const, id },
    })),
  ...invoices
    .filter(({ invoice }) => invoice.status === "overdue")
    .slice(0, 2)
    .map(({ id, invoice }) => ({
      id,
      type: "invoice_overdue" as const,
      title: `${invoice.number} is overdue`,
      body: `${formatMoney(invoice.amountDue)} was due on ${invoice.dueDate}.`,
      link: `/invoices/${id}`,
      at: daysAgo(1, 7),
      subject: { type: "invoice" as const, id },
    })),
].sort((a, b) => b.at.getTime() - a.at.getTime());

// The newest four are unread.
const notifications = notificationSpecs.map((spec, index) => {
  const notification: UserNotification = UserNotificationSchema.parse({
    businessId: BUSINESS_ID,
    type: spec.type,
    title: spec.title,
    body: spec.body,
    link: spec.link,
    subject: spec.subject,
    readAt: index < 4 ? null : addDays(spec.at, 0),
    ...audit(spec.at, "system"),
  });
  return { id: `${spec.type}-${spec.id}`, notification };
});

// ---------------------------------------------------------------------------
// Write.
// ---------------------------------------------------------------------------

async function seedOwner(): Promise<void> {
  const { uid, email, password, displayName } = OWNER;
  try {
    await auth.updateUser(uid, {
      email,
      password,
      displayName,
      emailVerified: true,
    });
  } catch (error) {
    const notFound =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "auth/user-not-found";
    if (!notFound) throw error;
    await auth.createUser({
      uid,
      email,
      password,
      displayName,
      emailVerified: true,
    });
  }
  await auth.setCustomUserClaims(uid, {
    biz: { [BUSINESS_ID]: ROLE_CLAIM.owner },
  });
}

async function clearBusiness(): Promise<void> {
  await db.recursiveDelete(db.doc(paths.business(BUSINESS_ID)));
  await db.recursiveDelete(db.collection(paths.notifications(OWNER.uid)));
  const refs = await db
    .collection(COLLECTIONS.paymentRefs)
    .where("businessId", "==", BUSINESS_ID)
    .get();
  await Promise.all(refs.docs.map((doc) => doc.ref.delete()));
}

async function writeAll(): Promise<number> {
  const writer = db.bulkWriter();
  let count = 0;
  const set = (path: string, data: object) => {
    void writer.set(db.doc(path), data);
    count += 1;
  };
  const inBusiness = (
    collection: Parameters<typeof paths.inBusiness>[1],
    id: string,
  ) => `${paths.inBusiness(BUSINESS_ID, collection)}/${id}`;

  set(paths.user(OWNER.uid), user);
  for (const { id, notification } of notifications)
    set(`${paths.notifications(OWNER.uid)}/${id}`, notification);
  set(paths.business(BUSINESS_ID), business);
  set(inBusiness("members", OWNER.uid), member);
  set(inBusiness("wallets", WALLET_ID), wallet);
  set(inBusiness("counters", "invoiceNumber"), counter);
  for (const { id, customer } of customers)
    set(inBusiness("customers", id), customer);
  for (const { id, product } of products)
    set(inBusiness("products", id), product);
  for (const { id, invoice } of invoices)
    set(inBusiness("invoices", id), invoice);
  for (const { id, payment } of payments)
    set(inBusiness("payments", id), payment);
  set(inBusiness("agentRuns", "run-demo-approval"), agentRun);
  for (const { id, transaction } of transactions)
    set(inBusiness("transactions", id), transaction);
  for (const { id, ref } of paymentRefs) set(paths.paymentRef(id), ref);

  await writer.close();
  return count;
}

await seedOwner();
await clearBusiness();
const written = await writeAll();

const counts = new Map<InvoiceStatus, number>();
for (const { invoice } of invoices) {
  counts.set(invoice.status, (counts.get(invoice.status) ?? 0) + 1);
}
const byStatus = [...counts]
  .map(([status, count]) => `${status} ${String(count)}`)
  .join(", ");
console.log(`Seeded ${String(written)} documents into ${env.FIREBASE_PROJECT_ID} (${env.FIRESTORE_EMULATOR_HOST}).
  Business:  ${business.name} (${BUSINESS_ID})
  Invoices:  ${byStatus}
  Payments:  ${String(payments.length)} (2 unmatched)
  Notices:   ${String(notifications.length)} (4 unread)
  Sign in:   ${OWNER.email} / ${OWNER.password}`);
