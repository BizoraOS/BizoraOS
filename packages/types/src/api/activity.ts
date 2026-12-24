import { z } from "zod";
import { AuditLogSchema } from "../firestore/audit-logs.js";
import { EntityRefSchema } from "../firestore/common.js";
import { apiResource } from "./resource.js";

/** The kinds of record the activity feed can be filtered by (`?type=`). */
export const ActivityTypeSchema = EntityRefSchema.shape.type.extract([
  "invoice",
  "payment",
  "customer",
  "wallet",
  "agent_run",
]);
export type ActivityType = z.infer<typeof ActivityTypeSchema>;

/** GET /v1/activity query. Unknown parameters are rejected. */
export const ListActivityQuerySchema = z.strictObject({
  type: ActivityTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /** Opaque; the `nextCursor` of the previous page. */
  cursor: z.string().min(1).max(512).optional(),
});
export type ListActivityQuery = z.output<typeof ListActivityQuerySchema>;

/** One feed entry: an audit log without its internal fields (requestId, changes). */
export const ActivityItemSchema = apiResource(
  AuditLogSchema.pick({
    action: true,
    actor: true,
    actorName: true,
    target: true,
    targetLabel: true,
    amount: true,
    createdAt: true,
  }),
);
export type ActivityItem = z.infer<typeof ActivityItemSchema>;

export const ActivityPageSchema = z.object({
  data: z.array(ActivityItemSchema),
  nextCursor: z.string().nullable(),
});
export type ActivityPage = z.infer<typeof ActivityPageSchema>;
