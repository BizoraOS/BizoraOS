import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import {
  type Business,
  type BusinessResource,
  BusinessResourceSchema,
  BusinessSchema,
  type CreateBusinessRequest,
  type Member,
  paths,
  type UpdateOnboardingRequest,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { AuditService, userActor } from "../audit/audit.service.js";
import { CustomClaimsService } from "../auth/custom-claims.service.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { MeService } from "../me/me.service.js";

/**
 * Custom claims hold one entry per business and must stay under 1,000 bytes; about
 * 25 fit comfortably (docs/architecture/system-architecture.md, Custom claims).
 */
export const MAX_MEMBERSHIPS = 25;

const UserMembershipsSchema = z.object({
  memberships: z.record(z.string(), z.unknown()),
  defaultBusinessId: z.string().nullable(),
});

@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(MeService) private readonly me: MeService,
    @Inject(CustomClaimsService) private readonly claims: CustomClaimsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Creates the business and makes the caller its owner. One Firestore transaction
   * writes the business, members/{uid}, the audit log entry and the user's
   * memberships index, so a failure leaves nothing behind.
   *
   * Custom claims live in Firebase Auth, outside any Firestore transaction, so they
   * are set right after the commit. If that fails, the user still has access:
   * BusinessGuard falls back to members/{uid} when a claim is missing, and the next
   * membership change rewrites the claims.
   */
  async create(
    caller: AuthUser,
    input: CreateBusinessRequest,
    requestId: string | null,
  ): Promise<BusinessResource> {
    assertTimezone(input.timezone);
    await this.me.ensureUser(caller);

    const id = createId();
    const now = new Date();
    const audit = { createdAt: now, updatedAt: now, createdBy: caller.uid };
    const business: Business = BusinessSchema.parse({
      name: input.name,
      type: input.type,
      legalName: input.legalName ?? null,
      country: input.country,
      timezone: input.timezone,
      defaultCurrency: input.defaultCurrency,
      logoPath: null,
      address: input.address ?? null,
      taxId: input.taxId ?? null,
      invoiceSettings: {
        numberPrefix: "INV",
        defaultDueDays: 14,
        footerNote: null,
      },
      ownerUid: caller.uid,
      status: "active",
      kycStatus: "not_started",
      plan: "free",
      teamSize: null,
      goals: [],
      onboardingStep: "team",
      onboardingCompletedAt: null,
      ...audit,
      deletedAt: null,
      deletedBy: null,
    });
    const member: Member = {
      role: "owner",
      // ensureUser guarantees an email.
      email: caller.email ?? "",
      displayName: caller.name,
      invitedBy: null,
      joinedAt: now,
      ...audit,
      deletedAt: null,
      deletedBy: null,
    };

    const userRef = this.db.doc(paths.user(caller.uid));
    const businessRef = this.db.doc(paths.business(id));
    await this.db.runTransaction(async (transaction) => {
      const user = UserMembershipsSchema.parse(
        (await transaction.get(userRef)).data(),
      );
      if (Object.keys(user.memberships).length >= MAX_MEMBERSHIPS) {
        throw new HttpException(
          {
            code: "BUSINESS_LIMIT_REACHED",
            message: `You can belong to at most ${String(MAX_MEMBERSHIPS)} businesses.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      transaction.create(businessRef, business);
      transaction.create(
        this.db.doc(`${paths.inBusiness(id, "members")}/${caller.uid}`),
        member,
      );
      this.audit.write(transaction, id, {
        action: "business.created",
        actor: userActor(caller, "owner"),
        target: { type: "business", id },
        targetLabel: input.name,
        requestId,
        changes: { name: input.name },
      });
      // Business ids are URL-safe, so the dotted field path is unambiguous.
      transaction.update(userRef, {
        [`memberships.${id}`]: "owner",
        defaultBusinessId: user.defaultBusinessId ?? id,
        updatedAt: now,
      });
    });

    try {
      await this.claims.syncMembershipClaims(caller.uid, [id]);
    } catch (error) {
      this.logger.error(
        { err: error, businessId: id, uid: caller.uid },
        "Business created but custom claims were not updated",
      );
    }
    return toResource(id, business);
  }

  async getCurrent(context: BusinessContext): Promise<BusinessResource> {
    return toResource(context.id, await this.read(context.id));
  }

  /** Saves onboarding progress. Finishing is final: a "done" business stays done. */
  async updateOnboarding(
    context: BusinessContext,
    input: UpdateOnboardingRequest,
  ): Promise<BusinessResource> {
    const ref = this.db.doc(paths.business(context.id));
    const updated = await this.db.runTransaction(async (transaction) => {
      const business = parseBusiness((await transaction.get(ref)).data());
      if (business === null) throw businessNotFound();
      if (business.onboardingStep === "done") return business;

      const now = new Date();
      const changes = {
        onboardingStep: input.step,
        ...(input.teamSize !== undefined && { teamSize: input.teamSize }),
        ...(input.goals !== undefined && { goals: [...new Set(input.goals)] }),
        ...(input.step === "done" && { onboardingCompletedAt: now }),
        updatedAt: now,
      };
      transaction.update(ref, changes);
      return { ...business, ...changes };
    });
    return toResource(context.id, updated);
  }

  /** The live business document, validated; 404 if missing or deleted. */
  async read(businessId: string): Promise<Business> {
    const snapshot = await this.db.doc(paths.business(businessId)).get();
    const business = parseBusiness(snapshot.data());
    if (business === null) throw businessNotFound();
    return business;
  }
}

export function toResource(id: string, business: Business): BusinessResource {
  return BusinessResourceSchema.parse({
    id,
    ...(datesToIsoStrings(business) as object),
  });
}

function parseBusiness(data: unknown): Business | null {
  if (data === undefined) return null;
  const business = BusinessSchema.parse(timestampsToDates(data));
  return business.deletedAt === null ? business : null;
}

function businessNotFound(): NotFoundException {
  return new NotFoundException({
    code: "NOT_FOUND",
    message: "This business doesn't exist",
  });
}

function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new BadRequestException({
      code: "INVALID_TIMEZONE",
      message: `Unknown time zone "${timezone}"`,
    });
  }
}
