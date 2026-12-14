import "reflect-metadata";
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  type ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Role } from "@stellaros/types";
import type { Request } from "express";
import {
  type Auth,
  type DecodedIdToken,
  FirebaseAuthError,
} from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../auth/auth-context.js";
import { Public } from "../decorators/public.decorator.js";
import { Roles } from "../decorators/roles.decorator.js";
import { Sensitive } from "../decorators/sensitive.decorator.js";
import { BusinessGuard } from "./business.guard.js";
import { FirebaseAuthGuard } from "./firebase-auth.guard.js";
import { RolesGuard } from "./roles.guard.js";

// Routes carrying the metadata the guards read.
@Controller("test")
class TestController {
  @Public() @Get() health() {
    return "health";
  }
  @Get() me() {
    return "me";
  }
  @Roles("member") @Get() invoices() {
    return "invoices";
  }
  @Roles("admin") @Get() settings() {
    return "settings";
  }
  @Roles("owner") @Sensitive() @Get() withdraw() {
    return "withdraw";
  }
}
type Route = Exclude<keyof TestController, "constructor">;

const reflector = new Reflector();
const BIZ = "biz_lagos01";
const UID = "uOwner123";

function context(route: Route, request: Partial<Request>): ExecutionContext {
  const headers = (request.headers ?? {}) as Record<string, string>;
  const req = {
    ...request,
    header: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  return {
    // Nest also passes the handler unbound; the guards only read its metadata.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    getHandler: () => TestController.prototype[route],
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function requestOf(ctx: ExecutionContext): Request {
  return ctx.switchToHttp().getRequest<Request>();
}

function authUser(biz: Record<string, "o" | "a" | "m"> = {}): AuthUser {
  return {
    uid: UID as AuthUser["uid"],
    email: "adaeze@studio.example",
    emailVerified: true,
    name: null,
    picture: null,
    claims: { biz },
    authTime: new Date("2026-12-14T10:00:00Z"),
    signInProvider: "password",
  };
}

describe("FirebaseAuthGuard", () => {
  const decoded = {
    uid: UID,
    email: "adaeze@studio.example",
    email_verified: true,
    name: "Adaeze",
    auth_time: 1_765_706_400,
    firebase: { sign_in_provider: "google.com" },
    biz: { [BIZ]: "o" },
  } as unknown as DecodedIdToken;
  const verifyIdToken = vi.fn<Auth["verifyIdToken"]>();
  const guard = new FirebaseAuthGuard(
    { verifyIdToken } as unknown as Auth,
    reflector,
  );

  beforeEach(() => {
    verifyIdToken.mockReset().mockResolvedValue(decoded);
  });

  it("lets @Public() routes through without a token", async () => {
    await expect(guard.canActivate(context("health", {}))).resolves.toBe(true);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it("rejects a missing or malformed Authorization header", async () => {
    for (const authorization of [undefined, "", "Basic abc", "Bearer"]) {
      const ctx = context("me", {
        headers: authorization === undefined ? {} : { authorization },
      });
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        response: { code: "UNAUTHENTICATED" },
      });
    }
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it("verifies the token and attaches the user", async () => {
    const ctx = context("me", { headers: { authorization: "Bearer tok" } });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith("tok", false);
    expect(requestOf(ctx).user).toEqual({
      uid: UID,
      email: "adaeze@studio.example",
      emailVerified: true,
      name: "Adaeze",
      picture: null,
      claims: { biz: { [BIZ]: "o" } },
      authTime: new Date(1_765_706_400_000),
      signInProvider: "google.com",
    });
  });

  it("checks revocation only on @Sensitive() routes", async () => {
    await guard.canActivate(
      context("withdraw", { headers: { authorization: "Bearer tok" } }),
    );
    expect(verifyIdToken).toHaveBeenCalledWith("tok", true);
  });

  it("maps expired, invalid and revoked tokens to 401 UNAUTHENTICATED", async () => {
    for (const code of [
      "id-token-expired",
      "invalid-id-token",
      "id-token-revoked",
    ]) {
      verifyIdToken.mockRejectedValueOnce(
        new FirebaseAuthError({ code, message: code }),
      );
      const result = guard.canActivate(
        context("me", { headers: { authorization: "Bearer tok" } }),
      );
      await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it("lets other failures (e.g. Firebase unreachable) become a 500", async () => {
    const outage = new Error("ECONNRESET");
    verifyIdToken.mockRejectedValueOnce(outage);
    await expect(
      guard.canActivate(
        context("me", { headers: { authorization: "Bearer tok" } }),
      ),
    ).rejects.toBe(outage);
  });

  it("ignores malformed custom claims instead of trusting them", async () => {
    verifyIdToken.mockResolvedValueOnce({
      ...decoded,
      biz: { [BIZ]: "superuser" },
    });
    const ctx = context("me", { headers: { authorization: "Bearer tok" } });
    await guard.canActivate(ctx);
    expect(requestOf(ctx).user?.claims).toEqual({ biz: {} });
  });
});

describe("BusinessGuard", () => {
  let memberDocs: Record<string, Record<string, unknown> | undefined>;
  const doc = vi.fn((path: string) => ({
    get: () =>
      Promise.resolve({
        exists: memberDocs[path] !== undefined,
        data: () => memberDocs[path],
      }),
  }));
  const guard = new BusinessGuard({ doc } as unknown as Firestore, reflector);
  const memberPath = `businesses/${BIZ}/members/${UID}`;

  const run = (
    route: Route,
    user: AuthUser | undefined,
    businessId: string | null = BIZ,
  ) => {
    const ctx = context(route, {
      user,
      headers: businessId === null ? {} : { "x-business-id": businessId },
    });
    return { ctx, result: guard.canActivate(ctx) };
  };

  beforeEach(() => {
    memberDocs = {};
    doc.mockClear();
  });

  it("ignores routes without @Roles()", async () => {
    await expect(run("me", authUser(), null).result).resolves.toBe(true);
  });

  it("requires a valid X-Business-Id", async () => {
    for (const id of [null, "", "a/b", ".."]) {
      await expect(
        run("invoices", authUser({ [BIZ]: "m" }), id).result,
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it("takes the role from the token claim without reading Firestore", async () => {
    const { ctx, result } = run("invoices", authUser({ [BIZ]: "a" }));
    await expect(result).resolves.toBe(true);
    expect(requestOf(ctx).business).toEqual({ id: BIZ, role: "admin" });
    expect(doc).not.toHaveBeenCalled();
  });

  it("falls back to members/{uid} when the claim is missing", async () => {
    memberDocs[memberPath] = { role: "member", deletedAt: null };
    const { ctx, result } = run("invoices", authUser());
    await expect(result).resolves.toBe(true);
    expect(doc).toHaveBeenCalledWith(memberPath);
    expect(requestOf(ctx).business).toEqual({ id: BIZ, role: "member" });
  });

  it("rejects non-members and removed members with 403 NOT_A_MEMBER", async () => {
    await expect(run("invoices", authUser()).result).rejects.toMatchObject({
      response: { code: "NOT_A_MEMBER" },
    });
    memberDocs[memberPath] = { role: "admin", deletedAt: new Date() };
    await expect(run("invoices", authUser()).result).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("re-reads members/{uid} on @Sensitive() routes, overriding a stale claim", async () => {
    // Demoted from owner to admin, but the token still says owner.
    memberDocs[memberPath] = { role: "admin", deletedAt: null };
    const { ctx, result } = run("withdraw", authUser({ [BIZ]: "o" }));
    await expect(result).resolves.toBe(true);
    expect(requestOf(ctx).business?.role).toBe("admin");

    // Removed, but the token still says owner.
    memberDocs[memberPath] = undefined;
    await expect(
      run("withdraw", authUser({ [BIZ]: "o" })).result,
    ).rejects.toMatchObject({ response: { code: "NOT_A_MEMBER" } });
  });

  it("denies access when the membership document is malformed", async () => {
    memberDocs[memberPath] = { role: "superuser", deletedAt: null };
    await expect(run("invoices", authUser()).result).rejects.toMatchObject({
      response: { code: "NOT_A_MEMBER" },
    });
  });

  it("does not leak one business's claim to another", async () => {
    await expect(
      run("invoices", authUser({ other_biz: "o" })).result,
    ).rejects.toMatchObject({ response: { code: "NOT_A_MEMBER" } });
  });
});

describe("RolesGuard", () => {
  const guard = new RolesGuard(reflector);
  const allowed = (route: Route, role: Role) =>
    guard.canActivate(context(route, { business: { id: BIZ as never, role } }));

  it("ignores routes without @Roles()", () => {
    expect(guard.canActivate(context("me", {}))).toBe(true);
  });

  it("orders roles owner > admin > member", () => {
    const table: [Route, Role, boolean][] = [
      ["invoices", "member", true],
      ["invoices", "admin", true],
      ["invoices", "owner", true],
      ["settings", "member", false],
      ["settings", "admin", true],
      ["settings", "owner", true],
      ["withdraw", "member", false],
      ["withdraw", "admin", false],
      ["withdraw", "owner", true],
    ];
    for (const [route, role, expected] of table) {
      if (expected) {
        expect(allowed(route, role)).toBe(true);
      } else {
        expect(() => allowed(route, role)).toThrow(ForbiddenException);
      }
    }
  });

  it("fails loudly if BusinessGuard did not run", () => {
    expect(() => guard.canActivate(context("invoices", {}))).toThrow(
      /before BusinessGuard/,
    );
  });
});
