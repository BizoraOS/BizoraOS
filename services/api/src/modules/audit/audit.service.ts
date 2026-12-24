import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common";
import {
  type ActivityItem,
  ActivityItemSchema,
  type ActivityPage,
  type ActivityType,
  type ActorId,
  type AuditLog,
  AuditLogSchema,
  type EntityRef,
  type Money,
  paths,
  type Role,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import {
  FieldPath,
  type Firestore,
  Timestamp,
  type Transaction,
} from "firebase-admin/firestore";
import { z } from "zod";
import type { AuthUser } from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";

export interface AuditActor {
  id: ActorId;
  role: Role | null;
  name: string | null;
}

/** What a module reports about a change. AuditService adds the timestamps. */
export interface AuditEntry {
  /** Dotted verb, e.g. "invoice.created". The feed shows the last part as the verb. */
  action: string;
  actor: AuditActor;
  target: EntityRef;
  targetLabel?: string | null;
  amount?: Money | null;
  changes?: Record<string, unknown> | null;
  requestId: string | null;
}

/** The signed-in caller as an audit actor. */
export function userActor(user: AuthUser, role: Role | null): AuditActor {
  return {
    id: user.uid,
    role,
    name: (user.name ?? user.email)?.slice(0, 120) ?? null,
  };
}

const CursorSchema = z.tuple([
  z.number().int().nonnegative(),
  z.string().min(1).max(128),
]);

/**
 * The one place audit log entries are written and read. Every module that changes an
 * invoice, payment, customer, wallet or agent run calls it, so the audit trail and
 * the activity feed come from the same record.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  /**
   * Adds the entry to `transaction`, so it commits or fails together with the change
   * it describes. Prefer this whenever the change is written in a transaction.
   */
  write(transaction: Transaction, businessId: string, entry: AuditEntry): void {
    transaction.create(this.newRef(businessId), toAuditLog(entry, new Date()));
  }

  /** For a change written outside a transaction. */
  async record(businessId: string, entry: AuditEntry): Promise<void> {
    await this.newRef(businessId).create(toAuditLog(entry, new Date()));
  }

  /** Newest first, `limit` at a time (GET /v1/activity). */
  async list(
    businessId: string,
    query: {
      type?: ActivityType | undefined;
      limit: number;
      cursor?: string | undefined;
    },
  ): Promise<ActivityPage> {
    const collection = this.db.collection(
      paths.inBusiness(businessId, "auditLogs"),
    );
    let firestoreQuery = (
      query.type === undefined
        ? collection
        : collection.where("target.type", "==", query.type)
    )
      .orderBy("createdAt", "desc")
      .orderBy(FieldPath.documentId(), "desc");
    if (query.cursor !== undefined) {
      const [millis, id] = decodeCursor(query.cursor);
      firestoreQuery = firestoreQuery.startAfter(
        Timestamp.fromMillis(millis),
        id,
      );
    }

    // One extra document says whether there is another page.
    const snapshot = await firestoreQuery.limit(query.limit + 1).get();
    const docs = snapshot.docs.slice(0, query.limit);
    const data = docs.flatMap((doc) => {
      const item = toActivityItem(doc.id, doc.data());
      if (item === null) {
        // One bad entry (e.g. written before a schema change) must not hide the feed.
        this.logger.warn(
          { businessId, logId: doc.id },
          "Skipping invalid audit log",
        );
        return [];
      }
      return [item];
    });
    const last = docs.at(-1);
    const lastCreatedAt: unknown = last?.get("createdAt");
    return {
      data,
      nextCursor:
        snapshot.docs.length > query.limit &&
        last !== undefined &&
        lastCreatedAt instanceof Timestamp
          ? encodeCursor(lastCreatedAt.toMillis(), last.id)
          : null,
    };
  }

  private newRef(businessId: string) {
    return this.db
      .collection(paths.inBusiness(businessId, "auditLogs"))
      .doc(createId());
  }
}

function toAuditLog(entry: AuditEntry, now: Date): AuditLog {
  return AuditLogSchema.parse({
    action: entry.action,
    actor: entry.actor.id,
    actorRole: entry.actor.role,
    actorName: entry.actor.name,
    target: entry.target,
    targetLabel: entry.targetLabel ?? null,
    amount: entry.amount ?? null,
    requestId: entry.requestId,
    changes: entry.changes ?? null,
    createdAt: now,
    updatedAt: now,
    createdBy: entry.actor.id,
  });
}

/** The feed item for an audit log document, or null if it doesn't match the schema. */
export function toActivityItem(id: string, data: unknown): ActivityItem | null {
  const log = AuditLogSchema.safeParse(timestampsToDates(data));
  if (!log.success) return null;
  return ActivityItemSchema.parse({
    id,
    ...(datesToIsoStrings(log.data) as object),
  });
}

export function encodeCursor(millis: number, id: string): string {
  return Buffer.from(JSON.stringify([millis, id])).toString("base64url");
}

function decodeCursor(cursor: string): [number, string] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    parsed = undefined;
  }
  const result = CursorSchema.safeParse(parsed);
  if (!result.success) {
    throw new BadRequestException({
      code: "VALIDATION_FAILED",
      message: "Invalid request query",
      details: [{ path: "cursor", message: "Invalid cursor" }],
    });
  }
  return result.data;
}
