/**
 * Firestore paths, in one place so the API, web, jobs and rules tests agree.
 * Collection names are snake_case; field names are camelCase.
 */
export const COLLECTIONS = {
  users: "users",
  notifications: "notifications",
  businesses: "businesses",
  members: "members",
  invitations: "invitations",
  customers: "customers",
  invoices: "invoices",
  payments: "payments",
  wallets: "wallets",
  walletSecrets: "wallet_secrets",
  transactions: "transactions",
  products: "products",
  inventoryMovements: "inventory_movements",
  ledgerEntries: "ledger_entries",
  agentRuns: "agent_runs",
  agentMessages: "agent_messages",
  auditLogs: "audit_logs",
  counters: "counters",
  paymentRefs: "payment_refs",
  paymentCursors: "payment_cursors",
} as const;

type BusinessCollection =
  | "members"
  | "invitations"
  | "customers"
  | "invoices"
  | "payments"
  | "wallets"
  | "transactions"
  | "products"
  | "inventoryMovements"
  | "ledgerEntries"
  | "agentRuns"
  | "auditLogs"
  | "counters";

export const paths = {
  user: (uid: string) => `${COLLECTIONS.users}/${uid}`,
  notifications: (uid: string) =>
    `${COLLECTIONS.users}/${uid}/${COLLECTIONS.notifications}`,
  business: (businessId: string) => `${COLLECTIONS.businesses}/${businessId}`,
  /** e.g. paths.inBusiness("abc", "invoices") -> "businesses/abc/invoices" */
  inBusiness: (businessId: string, collection: BusinessCollection) =>
    `${COLLECTIONS.businesses}/${businessId}/${COLLECTIONS[collection]}`,
  agentMessages: (businessId: string, runId: string) =>
    `${COLLECTIONS.businesses}/${businessId}/${COLLECTIONS.agentRuns}/${runId}/${COLLECTIONS.agentMessages}`,
  walletSecret: (walletId: string) =>
    `${COLLECTIONS.walletSecrets}/${walletId}`,
  paymentRef: (reference: string) => `${COLLECTIONS.paymentRefs}/${reference}`,
  paymentCursor: (walletId: string) =>
    `${COLLECTIONS.paymentCursors}/${walletId}`,
} as const;
