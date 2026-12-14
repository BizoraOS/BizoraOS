import { SetMetadata } from "@nestjs/common";

export const IS_SENSITIVE_KEY = "auth:sensitive";

/**
 * Marks a 🔒 route (money, roles; docs/api/api-spec.md). FirebaseAuthGuard then also
 * rejects revoked tokens, and BusinessGuard re-reads members/{uid} instead of trusting
 * the role in the token's claims, which can lag a removal by up to an hour.
 */
export const Sensitive = () => SetMetadata(IS_SENSITIVE_KEY, true);
