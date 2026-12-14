import { Inject, Injectable } from "@nestjs/common";
import {
  BusinessIdSchema,
  paths,
  type Role,
  ROLE_CLAIM,
  RoleSchema,
} from "@stellaros/types";
import type { Auth } from "firebase-admin/auth";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { FIREBASE_AUTH, FIRESTORE } from "../firebase/firebase.tokens.js";

const UserMembershipsSchema = z.object({
  memberships: z.record(z.string(), z.unknown()),
});
const LiveMemberSchema = z.object({ role: RoleSchema, deletedAt: z.null() });

/**
 * Keeps a user's custom claims (`biz: { [businessId]: "o" | "a" | "m" }`) in step with
 * their businesses/{id}/members/{uid} documents (docs/architecture/system-architecture.md,
 * Custom claims).
 */
@Injectable()
export class CustomClaimsService {
  constructor(
    @Inject(FIREBASE_AUTH) private readonly auth: Auth,
    @Inject(FIRESTORE) private readonly db: Firestore,
  ) {}

  /**
   * Call after a membership change has been committed (business created, invitation
   * accepted, role changed, member removed), passing the business that changed.
   * Recomputes every membership from members/{uid}, sets the claims, then updates
   * users/{uid}.memberships and bumps claimsVersion so the web refreshes its token.
   * Returns the user's roles by businessId.
   */
  async syncMembershipClaims(
    uid: string,
    changedBusinessIds: readonly string[] = [],
  ): Promise<Record<string, Role>> {
    const userRef = this.db.doc(paths.user(uid));
    const userSnapshot = await userRef.get();
    const known = userSnapshot.exists
      ? Object.keys(
          UserMembershipsSchema.parse(userSnapshot.data()).memberships,
        )
      : [];
    const ids = [...new Set([...known, ...changedBusinessIds])].filter(
      (id) => BusinessIdSchema.safeParse(id).success,
    );

    const memberSnapshots =
      ids.length === 0
        ? []
        : await this.db.getAll(
            ...ids.map((id) =>
              this.db.doc(`${paths.inBusiness(id, "members")}/${uid}`),
            ),
          );
    const roles: Record<string, Role> = {};
    ids.forEach((id, index) => {
      const member = LiveMemberSchema.safeParse(memberSnapshots[index]?.data());
      if (member.success) roles[id] = member.data.role;
    });

    // Keep any unrelated custom claims; only `biz` is ours to replace.
    const { customClaims } = await this.auth.getUser(uid);
    await this.auth.setCustomUserClaims(uid, {
      ...customClaims,
      biz: Object.fromEntries(
        Object.entries(roles).map(([id, role]) => [id, ROLE_CLAIM[role]]),
      ),
    });

    // Before the first sign-in there is no users/{uid} yet; GET /v1/me creates it
    // from the claims set above.
    if (userSnapshot.exists) {
      await userRef.update({
        memberships: roles,
        claimsVersion: FieldValue.increment(1),
        updatedAt: new Date(),
      });
    }
    return roles;
  }
}
