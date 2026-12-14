import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";

// Common error codes from docs/api/api-spec.md (Errors). AllExceptionsFilter turns
// these into the standard { error: { code, message, requestId } } envelope.

export const unauthenticated = (message: string) =>
  new UnauthorizedException({ code: "UNAUTHENTICATED", message });

export const businessRequired = () =>
  new BadRequestException({
    code: "BUSINESS_REQUIRED",
    message: "A valid X-Business-Id header is required",
  });

export const notAMember = () =>
  new ForbiddenException({
    code: "NOT_A_MEMBER",
    message: "You are not a member of this business",
  });

export const forbidden = (message: string) =>
  new ForbiddenException({ code: "FORBIDDEN", message });
