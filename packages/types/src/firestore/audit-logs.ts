import { z } from "zod";
import { MoneySchema } from "../money.js";
import {
  ActorIdSchema,
  AuditFieldsSchema,
  EntityRefSchema,
  RoleSchema,
} from "./common.js";

/**
 * businesses/{businessId}/audit_logs/{logId}: append-only record of security- and
 * money-relevant actions (approvals, role changes, wallet actions, exports). Owners and
 * admins also read it as the activity feed, so each entry carries what a sentence
 * such as "Ada created invoice INV-0042 for $1,200" needs, captured at write time.
 */
export const AuditLogSchema = z.object({
  /** Dotted verb, e.g. "invoice.sent", "withdrawal.approved", "member.role_changed". */
  action: z.string().regex(/^[a-z_]+(?:\.[a-z_]+)+$/),
  actor: ActorIdSchema,
  actorRole: RoleSchema.nullable(),
  /** The actor's display name when the action happened; null for system and agents. */
  actorName: z.string().max(120).nullable(),
  target: EntityRefSchema,
  /** How people refer to the target, e.g. "INV-0042" or "Acme Ltd". */
  targetLabel: z.string().max(200).nullable(),
  /** The amount the action is about, e.g. an invoice total or a payment. */
  amount: MoneySchema.nullable(),
  /** Matches X-Request-Id and the API log lines for the request. */
  requestId: z.string().max(128).nullable(),
  /** Small, non-secret summary of what changed. Never secrets or full documents. */
  changes: z.record(z.string(), z.unknown()).nullable(),
  ...AuditFieldsSchema.shape,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;
