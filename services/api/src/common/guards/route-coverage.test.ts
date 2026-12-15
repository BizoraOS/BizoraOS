import "reflect-metadata";
import {
  METHOD_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants.js";
import { describe, expect, it } from "vitest";
import { AppModule } from "../../app.module.js";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { ROLES_KEY } from "../decorators/roles.decorator.js";
import { IS_SIGNED_IN_KEY } from "../decorators/signed-in.decorator.js";

type Class = abstract new (...args: never[]) => unknown;

/** Every controller registered under AppModule, following module imports. */
function controllersOf(module: unknown, seen = new Set<unknown>()): Class[] {
  if (typeof module !== "function" || seen.has(module)) return [];
  seen.add(module);
  const controllers: Class[] =
    (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) as
      Class[] | undefined) ?? [];
  const imports: unknown[] =
    (Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) as
      unknown[] | undefined) ?? [];
  return [
    ...controllers,
    ...imports.flatMap((child) => controllersOf(child, seen)),
  ];
}

/** "GET v1/me", ... for each route handler, with its access decorators. */
function routes() {
  return controllersOf(AppModule).flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? "");
    const prototype = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(prototype)
      .map((name) => ({ name, handler: prototype[name] }))
      .filter(
        ({ name, handler }) =>
          name !== "constructor" &&
          typeof handler === "function" &&
          Reflect.hasMetadata(METHOD_METADATA, handler),
      )
      .map(({ name, handler }) => {
        const targets = [handler as object, controller];
        const has = (key: string) =>
          targets.some(
            (target) => Reflect.getMetadata(key, target) !== undefined,
          );
        return {
          route: `${controller.name}.${name} (${base}/${String(Reflect.getMetadata(PATH_METADATA, handler as object))})`,
          isPublic: has(IS_PUBLIC_KEY),
          signedIn: has(IS_SIGNED_IN_KEY),
          roles: has(ROLES_KEY),
        };
      });
  });
}

describe("route access", () => {
  const all = routes();

  it("finds the app's routes", () => {
    expect(all.length).toBeGreaterThanOrEqual(7);
  });

  it("declares exactly one access level on every route", () => {
    // @Public(), @SignedIn() (any user, no business) or @Roles(min) (business-scoped,
    // checked against members/{uid} or the token's claims on the server).
    const wrong = all.filter(
      (route) =>
        [route.isPublic, route.signedIn, route.roles].filter(Boolean).length !==
        1,
    );
    expect(wrong.map((route) => route.route)).toEqual([]);
  });
});
