import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { BusinessClaimsSchema, UserIdSchema } from "@stellaros/types";
import type { Request } from "express";
import {
  type Auth,
  type DecodedIdToken,
  FirebaseAuthError,
} from "firebase-admin/auth";
import { FIREBASE_AUTH } from "../../modules/firebase/firebase.tokens.js";
import type { AuthUser } from "../auth/auth-context.js";
import { unauthenticated } from "../auth/auth-errors.js";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { IS_SENSITIVE_KEY } from "../decorators/sensitive.decorator.js";

/** Auth errors that mean "bad token"; anything else (e.g. Firebase down) stays a 500. */
const REJECTED_TOKEN_CODES = new Set([
  "auth/argument-error",
  "auth/invalid-id-token",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
]);

/**
 * Global guard: verifies `Authorization: Bearer <Firebase ID token>` and sets
 * request.user. @Public() routes skip it. @Sensitive() routes also reject revoked
 * tokens, which costs a call to Firebase Auth; other routes accept a token until it
 * expires (at most an hour after a revocation).
 */
@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    @Inject(FIREBASE_AUTH) private readonly auth: Auth,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = bearerToken(request.header("authorization"));
    if (token === null) {
      throw unauthenticated("Missing bearer token");
    }

    const checkRevoked =
      this.reflector.getAllAndOverride<boolean | undefined>(
        IS_SENSITIVE_KEY,
        targets,
      ) ?? false;
    let decoded: DecodedIdToken;
    try {
      decoded = await this.auth.verifyIdToken(token, checkRevoked);
    } catch (error) {
      if (
        error instanceof FirebaseAuthError &&
        REJECTED_TOKEN_CODES.has(error.code)
      ) {
        throw unauthenticated(
          error.code === "auth/id-token-expired"
            ? "ID token expired"
            : "Invalid or revoked ID token",
        );
      }
      throw error;
    }

    request.user = toAuthUser(decoded);
    return true;
  }
}

function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer (\S+)$/i.exec(header ?? "");
  return match?.[1] ?? null;
}

function toAuthUser(token: DecodedIdToken): AuthUser {
  // Only our API sets claims, but validate anyway: malformed claims grant nothing.
  const biz: unknown = token.biz ?? {};
  const claims = BusinessClaimsSchema.safeParse({ biz });
  return {
    uid: UserIdSchema.parse(token.uid),
    email: nonEmpty(token.email),
    emailVerified: token.email_verified === true,
    name: nonEmpty(token.name),
    picture: nonEmpty(token.picture),
    claims: claims.success ? claims.data : { biz: {} },
    authTime: new Date(token.auth_time * 1000),
    signInProvider: token.firebase.sign_in_provider,
  };
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
