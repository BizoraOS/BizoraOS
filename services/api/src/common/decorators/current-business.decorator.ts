import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import type { BusinessContext } from "../auth/auth-context.js";

/**
 * The business from X-Business-Id and the caller's role in it. The only place services
 * may take a businessId from (AGENTS.md, Multi-tenancy). Requires @Roles() on the route.
 */
export const CurrentBusiness = createParamDecorator(
  (_data: unknown, context: ExecutionContext): BusinessContext => {
    const { business } = context.switchToHttp().getRequest<Request>();
    if (business === undefined) {
      throw new Error("@CurrentBusiness() used on a route without @Roles()");
    }
    return business;
  },
);
