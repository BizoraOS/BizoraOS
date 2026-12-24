import { describe, expect, it } from "vitest";
import {
  ActorIdSchema,
  AgentMessageSchema,
  AgentRunSchema,
  AuditLogSchema,
  BusinessSchema,
  CounterSchema,
  CustomerSchema,
  InventoryMovementSchema,
  InvitationSchema,
  InvoiceSchema,
  LedgerEntrySchema,
  MemberSchema,
  PaymentRefSchema,
  PaymentSchema,
  paths,
  ProductSchema,
  TransactionSchema,
  UserNotificationSchema,
  UserSchema,
  WalletChallengeSchema,
  WalletSecretSchema,
  WalletSchema,
} from "../index.js";

const at = new Date("2026-12-07T10:00:00Z");
const audit = { createdAt: at, updatedAt: at, createdBy: "uOwner123" };
const live = { deletedAt: null, deletedBy: null };
const usd = (amount: string) => ({ amount, currency: "USD" });
const usdc = (amount: string) => ({ amount, currency: "USDC" });
const G = `G${"A".repeat(55)}`;
const hash = "a".repeat(64);

const invoice = {
  number: "INV-0042",
  status: "sent",
  customerId: "cust_1",
  customerSnapshot: {
    name: "Acme Ltd",
    companyName: null,
    email: "ap@acme.example",
    address: null,
  },
  currency: "USD",
  lineItems: [
    {
      id: "li_1",
      description: "Brand refresh, March",
      quantity: "1",
      unitPrice: usd("240000"),
      taxRateBps: 0,
      productId: null,
      lineTotal: usd("240000"),
    },
  ],
  subtotal: usd("240000"),
  discountTotal: usd("0"),
  taxTotal: usd("0"),
  total: usd("240000"),
  amountPaid: usd("0"),
  amountDue: usd("240000"),
  issueDate: "2026-12-07",
  dueDate: "2026-12-21",
  notes: null,
  terms: null,
  paymentReference: "SOS-7K3F9Q2M",
  receivingWalletId: "wal_1",
  publicLinkId: "pl_9x2",
  pdfPath: null,
  source: "manual",
  agentRunId: null,
  sentAt: at,
  paidAt: null,
  voidedAt: null,
  voidReason: null,
  ...audit,
  ...live,
};

const ledgerEntry = {
  date: "2026-12-07",
  description: "Payment for INV-0042",
  currency: "USDC",
  lines: [
    {
      accountCode: "1010-usdc-wallet",
      direction: "debit",
      amount: usdc("24000000000"),
    },
    {
      accountCode: "1200-receivables",
      direction: "credit",
      amount: usdc("24000000000"),
    },
  ],
  accountCodes: ["1010-usdc-wallet", "1200-receivables"],
  source: { type: "payment", id: "123456789" },
  status: "posted",
  reversalOf: null,
  ...audit,
};

// One realistic document per collection, mirroring docs/database/firestore-schema.md.
const examples = [
  [
    "users",
    UserSchema,
    {
      email: "adaeze@studio.example",
      displayName: "Adaeze",
      photoUrl: null,
      defaultBusinessId: "biz_lagos01",
      memberships: { biz_lagos01: "owner" },
      claimsVersion: 3,
      preferences: { theme: "system", locale: "en-NG" },
      ...audit,
      ...live,
    },
  ],
  [
    "notifications",
    UserNotificationSchema,
    {
      businessId: "biz_lagos01",
      type: "invoice_paid",
      title: "INV-0042 paid",
      body: "Acme Ltd paid 2,400.00 USDC.",
      link: "/invoices/inv_1",
      subject: { type: "invoice", id: "inv_1" },
      readAt: null,
      ...audit,
      createdBy: "system:payments-watcher",
    },
  ],
  [
    "businesses",
    BusinessSchema,
    {
      name: "Adaeze Studio",
      type: "agency",
      legalName: "Adaeze Studio Ltd",
      country: "NG",
      timezone: "Africa/Lagos",
      defaultCurrency: "USDC",
      logoPath: null,
      address: null,
      taxId: null,
      invoiceSettings: {
        numberPrefix: "INV",
        defaultDueDays: 14,
        footerNote: null,
      },
      ownerUid: "uOwner123",
      status: "active",
      kycStatus: "not_started",
      plan: "free",
      teamSize: "6_20",
      goals: ["invoicing", "payments"],
      onboardingStep: "done",
      onboardingCompletedAt: at,
      ...audit,
      ...live,
    },
  ],
  [
    "members",
    MemberSchema,
    {
      role: "admin",
      email: "tunde@books.example",
      displayName: "Tunde",
      invitedBy: "uOwner123",
      joinedAt: at,
      ...audit,
      ...live,
    },
  ],
  [
    "invitations",
    InvitationSchema,
    {
      email: "chidi@studio.example",
      role: "member",
      status: "pending",
      tokenHash: hash,
      expiresAt: at,
      acceptedBy: null,
      acceptedAt: null,
      ...audit,
    },
  ],
  [
    "customers",
    CustomerSchema,
    {
      name: "Acme Ltd",
      nameLower: "acme ltd",
      companyName: null,
      email: "ap@acme.example",
      phone: null,
      address: null,
      country: "GB",
      taxId: null,
      defaultCurrency: "USD",
      notes: null,
      archivedAt: null,
      ...audit,
      ...live,
    },
  ],
  ["invoices", InvoiceSchema, invoice],
  [
    "payments",
    PaymentSchema,
    {
      invoiceId: "inv_1",
      customerId: "cust_1",
      walletId: "wal_1",
      transactionId: "txn_1",
      amount: usdc("24000000000"),
      matchStatus: "matched",
      stellarOperationId: "219038725634093057",
      txHash: hash,
      fromAccount: G,
      memo: "SOS-7K3F9Q2M",
      receivedAt: at,
      assignedBy: null,
      assignedAt: null,
      ...audit,
      createdBy: "system:payments-watcher",
    },
  ],
  [
    "wallets",
    WalletSchema,
    {
      type: "custodial",
      network: "testnet",
      publicKey: G,
      label: "Main USDC wallet",
      status: "active",
      trustlines: [{ assetCode: "USDC", issuer: G, status: "active" }],
      balances: [usdc("24000000000")],
      balancesUpdatedAt: at,
      isDefaultReceiving: true,
      verifiedAt: null,
      ...audit,
      ...live,
    },
  ],
  [
    "wallet_secrets",
    WalletSecretSchema,
    {
      businessId: "biz_lagos01",
      walletId: "wal_1",
      publicKey: G,
      algorithm: "AES-256-GCM",
      kmsKeyName:
        "projects/stellaros-staging/locations/europe-west1/keyRings/wallets/cryptoKeys/stellar-signing",
      wrappedDataKey: "CiQAbc+/de==",
      iv: "bWFkZXVwaXY=",
      ciphertext: "c2VjcmV0",
      authTag: "dGFn",
      rotatedAt: null,
      ...audit,
      createdBy: "system",
    },
  ],
  [
    "wallet_challenges",
    WalletChallengeSchema,
    {
      businessId: "biz_lagos01",
      publicKey: G,
      network: "testnet",
      expiresAt: at,
      usedAt: null,
      ...audit,
    },
  ],
  [
    "transactions",
    TransactionSchema,
    {
      walletId: "wal_1",
      direction: "outgoing",
      kind: "withdrawal",
      status: "pending_approval",
      amount: usdc("10000000000"),
      fee: { amount: "100", currency: "XLM" },
      counterparty: G,
      memo: null,
      unsignedXdr: "AAAAAgAAAA…",
      proposalHash: hash,
      proposedBy: "uOwner123",
      approvedBy: null,
      approvedAt: null,
      txHash: null,
      ledger: null,
      submittedAt: null,
      confirmedAt: null,
      failureReason: null,
      ...audit,
    },
  ],
  [
    "products",
    ProductSchema,
    {
      name: "Logo design",
      nameLower: "logo design",
      sku: null,
      description: null,
      unitPrice: usd("50000"),
      unit: "pcs",
      trackInventory: false,
      stockQuantity: 0,
      reorderPoint: null,
      archivedAt: null,
      ...audit,
      ...live,
    },
  ],
  [
    "inventory_movements",
    InventoryMovementSchema,
    {
      productId: "prod_1",
      type: "sale",
      quantityDelta: -2,
      balanceAfter: 8,
      unitCost: null,
      reference: { type: "invoice", id: "inv_1" },
      note: null,
      ...audit,
    },
  ],
  ["ledger_entries", LedgerEntrySchema, ledgerEntry],
  [
    "agent_runs",
    AgentRunSchema,
    {
      agent: "invoice",
      trigger: "user",
      status: "waiting_for_approval",
      outcome: null,
      input: {
        prompt:
          "Invoice Acme $2,400 for the March brand refresh, due in 14 days",
      },
      promptVersion: "invoice.v1",
      model: "gemini-flash-pinned",
      pendingApprovals: 1,
      outputRef: { type: "invoice", id: "inv_1" },
      usage: { inputTokens: 1200, outputTokens: 300, costMicrosUsd: 450 },
      error: null,
      review: null,
      startedAt: at,
      completedAt: null,
      ...audit,
    },
  ],
  [
    "agent_messages (user)",
    AgentMessageSchema,
    {
      sequence: 0,
      role: "user",
      content: "Invoice Acme $2,400 for the March brand refresh",
      ...audit,
    },
  ],
  [
    "agent_messages (tool_call)",
    AgentMessageSchema,
    {
      sequence: 1,
      role: "tool_call",
      toolName: "find_customers",
      toolCallId: "call_1",
      toolClass: "read",
      arguments: { query: "Acme", limit: 5 },
      ...audit,
      createdBy: "agent:invoice",
    },
  ],
  [
    "agent_messages (tool_result)",
    AgentMessageSchema,
    {
      sequence: 2,
      role: "tool_result",
      toolCallId: "call_1",
      ok: true,
      result: [{ id: "cust_1", name: "Acme Ltd" }],
      error: null,
      ...audit,
      createdBy: "agent:invoice",
    },
  ],
  [
    "agent_messages (approval_request)",
    AgentMessageSchema,
    {
      sequence: 5,
      role: "approval_request",
      toolCallId: "call_3",
      approvalId: "apr_1",
      action: "request_send_invoice",
      preview: {
        title: "Send INV-0042 to Acme Ltd",
        lines: ["To: ap@acme.example", "Total: $2,400.00 due 21 Dec 2026"],
      },
      payloadHash: hash,
      requiredRole: "member",
      expiresAt: at,
      ...audit,
      createdBy: "agent:invoice",
    },
  ],
  [
    "agent_messages (approval_decision)",
    AgentMessageSchema,
    {
      sequence: 6,
      role: "approval_decision",
      approvalId: "apr_1",
      decision: "approved",
      decidedBy: "uOwner123",
      reason: null,
      executionResult: {
        ok: true,
        ref: { type: "invoice", id: "inv_1" },
        error: null,
      },
      ...audit,
    },
  ],
  [
    "audit_logs",
    AuditLogSchema,
    {
      action: "invoice.sent",
      actor: "uOwner123",
      actorRole: "owner",
      actorName: "Adaeze",
      target: { type: "invoice", id: "inv_1" },
      targetLabel: "INV-0042",
      amount: usd("120000"),
      requestId: "plia06CLhL2GzjTZLeh3",
      changes: { status: { from: "draft", to: "sent" } },
      ...audit,
    },
  ],
  ["counters", CounterSchema, { value: 42, ...audit, createdBy: "system" }],
  [
    "payment_refs",
    PaymentRefSchema,
    {
      businessId: "biz_lagos01",
      invoiceId: "inv_1",
      walletId: "wal_1",
      ...audit,
    },
  ],
] as const;

describe("Firestore document schemas", () => {
  it.each(examples)("accepts a valid %s document", (_name, schema, doc) => {
    const result = schema.safeParse(doc);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("rejects an invoice with an amount in another currency", () => {
    const mixed = { ...invoice, taxTotal: usdc("0") };
    expect(InvoiceSchema.safeParse(mixed).success).toBe(false);
  });

  it("rejects float amounts and zero quantities", () => {
    const float = { ...invoice, total: { amount: "2400.00", currency: "USD" } };
    const zeroQty = {
      ...invoice,
      lineItems: [{ ...invoice.lineItems[0], quantity: "0.000" }],
    };
    expect(InvoiceSchema.safeParse(float).success).toBe(false);
    expect(InvoiceSchema.safeParse(zeroQty).success).toBe(false);
  });

  it("rejects a due date before the issue date", () => {
    expect(
      InvoiceSchema.safeParse({ ...invoice, dueDate: "2026-12-01" }).success,
    ).toBe(false);
  });

  it("keeps agent run status, outcome and error consistent", () => {
    const run = examples.find(([name]) => name === "agent_runs")?.[2];
    const completedWithoutOutcome = {
      ...run,
      status: "completed",
      pendingApprovals: 0,
    };
    const failedWithoutError = {
      ...run,
      status: "failed",
      pendingApprovals: 0,
    };
    const runningWithApprovals = { ...run, status: "running" };
    expect(AgentRunSchema.safeParse(completedWithoutOutcome).success).toBe(
      false,
    );
    expect(AgentRunSchema.safeParse(failedWithoutError).success).toBe(false);
    expect(AgentRunSchema.safeParse(runningWithApprovals).success).toBe(false);
    expect(
      AgentRunSchema.safeParse({
        ...run,
        status: "completed",
        outcome: "succeeded",
        pendingApprovals: 0,
      }).success,
    ).toBe(true);
  });

  it("rejects agent messages with an unknown role or missing role fields", () => {
    const base = { sequence: 0, ...audit };
    expect(
      AgentMessageSchema.safeParse({ ...base, role: "system", content: "x" })
        .success,
    ).toBe(false);
    expect(
      AgentMessageSchema.safeParse({
        ...base,
        role: "tool_call",
        toolName: "find_customers",
      }).success,
    ).toBe(false);
  });

  it("rejects an unbalanced ledger entry", () => {
    const unbalanced = {
      ...ledgerEntry,
      lines: [
        ledgerEntry.lines[0],
        { ...ledgerEntry.lines[1], amount: usdc("1") },
      ],
    };
    expect(LedgerEntrySchema.safeParse(unbalanced).success).toBe(false);
  });

  it("only accepts known actor id shapes", () => {
    for (const actor of [
      "uOwner123",
      "system",
      "system:reconcile",
      "agent:invoice",
    ]) {
      expect(ActorIdSchema.safeParse(actor).success).toBe(true);
    }
    for (const actor of ["", "agent:", "system:Bad Job", "a/b"]) {
      expect(ActorIdSchema.safeParse(actor).success).toBe(false);
    }
  });

  it("builds tenant-scoped paths", () => {
    expect(paths.inBusiness("biz_1", "ledgerEntries")).toBe(
      "businesses/biz_1/ledger_entries",
    );
    expect(paths.agentMessages("biz_1", "run_1")).toBe(
      "businesses/biz_1/agent_runs/run_1/agent_messages",
    );
    expect(paths.walletSecret("wal_1")).toBe("wallet_secrets/wal_1");
  });
});
