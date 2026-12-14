import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  BusinessIdSchema,
  paths,
  type Role,
  RoleSchema,
} from "@stellaros/types";
import type { Request } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { FIRESTORE } from "../../modules/firebase/firebase.tokens.js";
import { ROLE_FROM_CLAIM } from "../auth/auth-context.js";
import {
  businessRequired,
  notAMember,
  unauthenticated,
} from "../auth/auth-errors.js";
import { ROLES_KEY } from "../decorators/roles.decorator.js";
import { IS_SENSITIVE_KEY } from "../decorators/sensitive.decorator.js";

/** The fields of members/{uid} this guard needs. */
const MembershipSchema = z.object({
  role: RoleSchema,
  deletedAt: z.unknown(),
});

/**
 * Global guard for business-scoped routes, i.e. those with @Roles(). Validates
 * X-Business-Id, resolves the caller's role and sets request.business.
 *
 * The role comes from the token's `biz` claim. members/{uid}, the source of truth,
 * is read instead when the route is @Sensitive(), or when the claim is missing (e.g.
 * the user just joined and their token has not refreshed yet).
 */
@Injectable()
export class BusinessGuard implements CanActivate {
  private readonly logger = new Logger(BusinessGuard.name);

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const minimum = this.reflector.getAllAndOverride<Role | undefined>(
      ROLES_KEY,
      targets,
    );
    if (minimum === undefined) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const { user } = request;
    if (user === undefined) {
      // @Public() together with @Roles(): there is no caller to check.
      throw unauthenticated("Missing bearer token");
    }

    const businessId = BusinessIdSchema.safeParse(
      request.header("x-business-id"),
    );
    if (!businessId.success) {
      throw businessRequired();
    }

    const sensitive =
      this.reflector.getAllAndOverride<boolean | undefined>(
        IS_SENSITIVE_KEY,
        targets,
      ) ?? false;
    const claim = user.claims.biz[businessId.data];
    const role =
      sensitive || claim === undefined
        ? await this.memberRole(businessId.data, user.uid)
        : ROLE_FROM_CLAIM[claim];
    if (role === null) {
      throw notAMember();
    }

    request.business = { id: businessId.data, role };
    return true;
  }

  /** The caller's role from businesses/{id}/members/{uid}; null if not an active member. */
  private async memberRole(
    businessId: string,
    uid: string,
  ): Promise<Role | null> {
    const snapshot = await this.db
      .doc(`${paths.inBusiness(businessId, "members")}/${uid}`)
      .get();
    if (!snapshot.exists) return null;

    const member = MembershipSchema.safeParse(snapshot.data());
    if (!member.success) {
      this.logger.error(
        { businessId, uid, issues: member.error.issues },
        "Malformed membership document; denying access",
      );
      return null;
    }
    return member.data.deletedAt == null ? member.data.role : null;
  }
}
