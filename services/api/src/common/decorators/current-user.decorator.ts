import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import type { AuthUser } from "../auth/auth-context.js";

/** The verified caller. Not available on @Public() routes. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const { user } = context.switchToHttp().getRequest<Request>();
    if (user === undefined) {
      throw new Error(
        "@CurrentUser() used on a route without FirebaseAuthGuard",
      );
    }
    return user;
  },
);
