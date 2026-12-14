import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Role } from "@stellaros/types";
import type { Request } from "express";
import { ROLE_RANK } from "../auth/auth-context.js";
import { forbidden } from "../auth/auth-errors.js";
import { ROLES_KEY } from "../decorators/roles.decorator.js";

/** Global guard: enforces @Roles(minimum) against request.business.role. Runs after BusinessGuard. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const minimum = this.reflector.getAllAndOverride<Role | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (minimum === undefined) return true;

    const { business } = context.switchToHttp().getRequest<Request>();
    if (business === undefined) {
      throw new Error(
        "RolesGuard ran before BusinessGuard set request.business",
      );
    }
    if (ROLE_RANK[business.role] < ROLE_RANK[minimum]) {
      throw forbidden(`This action requires the ${minimum} role or higher`);
    }
    return true;
  }
}
