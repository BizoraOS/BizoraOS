import { SetMetadata } from "@nestjs/common";
import type { Role } from "@stellaros/types";

export const ROLES_KEY = "auth:roles";

/**
 * Makes a route business-scoped and sets the lowest role allowed, in the order
 * owner > admin > member. BusinessGuard then requires X-Business-Id and membership;
 * RolesGuard checks the rank.
 *   @Roles("member")  any member   (M in the API spec)
 *   @Roles("admin")   admin, owner (A)
 *   @Roles("owner")   owner only   (O)
 */
export const Roles = (minimum: Role) => SetMetadata(ROLES_KEY, minimum);
