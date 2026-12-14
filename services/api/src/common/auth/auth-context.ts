import type {
  BusinessClaims,
  BusinessId,
  Role,
  RoleClaimSchema,
  UserId,
} from "@stellaros/types";
import type { z } from "zod";

/** The verified caller, set on request.user by FirebaseAuthGuard. */
export interface AuthUser {
  uid: UserId;
  email: string | null;
  emailVerified: boolean;
  /** From the identity provider (e.g. Google); null for email/password. */
  name: string | null;
  picture: string | null;
  /** Custom claims; `biz` maps businessId -> role code and may lag membership changes. */
  claims: BusinessClaims;
  /** When the user last actually signed in (not when the token was refreshed). */
  authTime: Date;
  /** "password", "google.com", ... */
  signInProvider: string;
}

/** The business selected by X-Business-Id, set on request.business by BusinessGuard. */
export interface BusinessContext {
  id: BusinessId;
  role: Role;
}

// Express's Request extends the global Express.Request, so this types req.user and
// req.business everywhere.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express's augmentation point
  namespace Express {
    interface Request {
      user?: AuthUser;
      business?: BusinessContext;
    }
  }
}

/** Higher outranks lower: @Roles("admin") admits admins and owners. */
export const ROLE_RANK: Readonly<Record<Role, number>> = {
  member: 1,
  admin: 2,
  owner: 3,
};

/** Custom-claim role codes back to roles: "o" -> "owner". Inverse of ROLE_CLAIM. */
export const ROLE_FROM_CLAIM: Readonly<
  Record<z.infer<typeof RoleClaimSchema>, Role>
> = { o: "owner", a: "admin", m: "member" };
