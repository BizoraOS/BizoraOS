import { z } from "zod";
import { MoneySchema, type Money } from "../money.js";

/*
 * Conventions for every Firestore document (see docs/database/firestore-schema.md):
 * - Timestamps are Firestore Timestamps in the database and `Date` here. The API and
 *   web convert at the boundary (withConverter), so this package stays Firebase-free.
 * - Optional fields are stored as explicit `null`, never omitted, so queries such as
 *   `where("deletedAt", "==", null)` match every live document.
 * - Money is `Money`: integer minor units in a string plus a currency code.
 */

export const RoleSchema = z.enum(["owner", "admin", "member"]);
export type Role = z.infer<typeof RoleSchema>;

/** Roles are ordered owner > admin > member (docs/api/api-spec.md, Authentication). */
export const ROLE_RANK: Readonly<Record<Role, number>> = {
  member: 1,
  admin: 2,
  owner: 3,
};

/** True if `role` is `minimum` or higher: roleAtLeast("owner", "admin") is true. */
export function roleAtLeast(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

/** Compact role codes stored in Firebase custom claims: `{ biz: { [businessId]: "o" } }`. */
export const ROLE_CLAIM = {
  owner: "o",
  admin: "a",
  member: "m",
} as const satisfies Record<Role, string>;

export const RoleClaimSchema = z.enum(["o", "a", "m"]);

export const BusinessClaimsSchema = z.object({
  biz: z.record(z.string(), RoleClaimSchema),
});
export type BusinessClaims = z.infer<typeof BusinessClaimsSchema>;

/** Who did something: a Firebase uid, "system" / "system:<job>", or "agent:<name>". */
export const ActorIdSchema = z
  .string()
  .regex(
    /^(?:system(?::[a-z0-9-]+)?|agent:[a-z0-9-]+|[A-Za-z0-9_-]{1,128})$/,
    "Invalid actor id",
  );
export type ActorId = z.infer<typeof ActorIdSchema>;

/** createdAt, updatedAt, createdBy: present on every document. */
export const AuditFieldsSchema = z.object({
  createdAt: z.date(),
  updatedAt: z.date(),
  createdBy: ActorIdSchema,
});

/** Present on documents users can delete. Deleting sets these; documents are never removed. */
export const SoftDeleteFieldsSchema = z.object({
  deletedAt: z.date().nullable(),
  deletedBy: ActorIdSchema.nullable(),
});

export const CurrencySchema = MoneySchema.shape.currency;

/** Calendar date without time or zone, e.g. an invoice due date: "2026-12-31". */
export const IsoDateSchema = z.iso.date();

/** ISO 3166-1 alpha-2, e.g. "NG". */
export const CountryCodeSchema = z
  .string()
  .regex(/^[A-Z]{2}$/, "Invalid country code");

export const StellarNetworkSchema = z.enum(["testnet", "mainnet"]);

/** Stellar account public key (ed25519, StrKey "G…"). */
export const StellarPublicKeySchema = z
  .string()
  .regex(/^G[A-Z2-7]{55}$/, "Invalid Stellar public key");

/** Stellar transaction hash: 64 lowercase hex characters. */
export const StellarTxHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, "Invalid transaction hash");

export const AddressSchema = z.object({
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).nullable(),
  city: z.string().min(1).max(100),
  region: z.string().max(100).nullable(),
  postalCode: z.string().max(20).nullable(),
  country: CountryCodeSchema,
});
export type Address = z.infer<typeof AddressSchema>;

/** A pointer to another document in the same business. */
export const EntityRefSchema = z.object({
  type: z.enum([
    "invoice",
    "customer",
    "payment",
    "transaction",
    "product",
    "inventory_movement",
    "ledger_entry",
    "agent_run",
    "member",
    "invitation",
    "wallet",
    "business",
    "manual",
  ]),
  id: z.string().min(1).max(128),
});
export type EntityRef = z.infer<typeof EntityRefSchema>;

/** True when every amount is in `currency`. Use in refinements on documents that hold Money. */
export function allInCurrency(
  amounts: readonly Money[],
  currency: string,
): boolean {
  return amounts.every((amount) => amount.currency === currency);
}
