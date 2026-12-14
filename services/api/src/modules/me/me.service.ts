import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import {
  BusinessIdSchema,
  type Me,
  MeSchema,
  type MembershipSummary,
  OnboardingStepSchema,
  paths,
  RoleSchema,
  type User,
  UserSchema,
} from "@stellaros/types";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import {
  type AuthUser,
  ROLE_FROM_CLAIM,
} from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";

const LiveMemberSchema = z.object({ role: RoleSchema, deletedAt: z.null() });
const LiveBusinessSchema = z.object({
  name: z.string(),
  onboardingStep: OnboardingStepSchema,
  deletedAt: z.null(),
});

@Injectable()
export class MeService {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  /** GET /v1/me. Creates users/{uid} on the first call after sign-up. */
  async getMe(caller: AuthUser): Promise<Me> {
    const user = await this.ensureUser(caller);
    const memberships = await this.memberships(
      caller.uid,
      Object.keys(user.memberships),
    );
    return MeSchema.parse({
      user: { id: caller.uid, ...(datesToIsoStrings(user) as object) },
      memberships,
    });
  }

  /** users/{uid}, created from the caller's token on the first call. */
  async ensureUser(caller: AuthUser): Promise<User> {
    const ref = this.db.doc(paths.user(caller.uid));
    return this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (snapshot.exists) {
        return UserSchema.parse(timestampsToDates(snapshot.data()));
      }

      // Email/password and Google accounts always have an email.
      if (caller.email === null) {
        throw new ForbiddenException({
          code: "EMAIL_REQUIRED",
          message: "Sign in with an account that has an email address",
        });
      }
      const now = new Date();
      const user = UserSchema.parse({
        email: caller.email,
        displayName: caller.name?.slice(0, 120) ?? null,
        photoUrl: caller.picture,
        defaultBusinessId: null,
        // Normally empty; filled from claims if the user was added to a business
        // (e.g. by invitation) before this document existed.
        memberships: Object.fromEntries(
          Object.entries(caller.claims.biz).map(([id, code]) => [
            id,
            ROLE_FROM_CLAIM[code],
          ]),
        ),
        claimsVersion: 0,
        preferences: { theme: "system", locale: "en" },
        createdAt: now,
        updatedAt: now,
        createdBy: caller.uid,
        deletedAt: null,
        deletedBy: null,
      });
      transaction.create(ref, user);
      return user;
    });
  }

  /**
   * Businesses the user belongs to. users/{uid}.memberships lists the candidates; the
   * members/{uid} documents decide the role and whether the membership is still active.
   */
  private async memberships(
    uid: string,
    candidates: readonly string[],
  ): Promise<MembershipSummary[]> {
    const ids = candidates.filter(
      (id) => BusinessIdSchema.safeParse(id).success,
    );
    if (ids.length === 0) return [];

    const snapshots = await this.db.getAll(
      ...ids.flatMap((id) => [
        this.db.doc(paths.business(id)),
        this.db.doc(`${paths.inBusiness(id, "members")}/${uid}`),
      ]),
    );

    const result: MembershipSummary[] = [];
    ids.forEach((id, index) => {
      const business = LiveBusinessSchema.safeParse(
        snapshots[index * 2]?.data(),
      );
      const member = LiveMemberSchema.safeParse(
        snapshots[index * 2 + 1]?.data(),
      );
      if (business.success && member.success) {
        result.push({
          businessId: BusinessIdSchema.parse(id),
          name: business.data.name,
          role: member.data.role,
          onboardingStep: business.data.onboardingStep,
        });
      }
    });
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }
}
