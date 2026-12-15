"use client";

import { type Role, roleAtLeast } from "@stellaros/types";
import type { ReactNode } from "react";
import { ForbiddenPage } from "@/components/forbidden-page";
import { useBusiness } from "./business-provider";

/**
 * The caller's role in the active business, from GET /v1/me. For showing and hiding
 * UI only: the API checks roles again on every request (AGENTS.md, Multi-tenancy).
 */
export function useRole(): {
  role: Role | null;
  /** True if the role is `minimum` or higher (owner > admin > member). */
  atLeast: (minimum: Role) => boolean;
} {
  const role = useBusiness().activeBusiness?.role ?? null;
  return {
    role,
    atLeast: (minimum) => role !== null && roleAtLeast(role, minimum),
  };
}

/**
 * Renders `children` only for `minimum` or higher. Otherwise actions are hidden (or
 * replaced by `fallback`); with `page`, a whole page shows the 403 page instead.
 *
 *   <RequireRole minimum="owner"><Button>Withdraw</Button></RequireRole>
 *   <RequireRole minimum="admin" page><TeamSettings /></RequireRole>
 */
export function RequireRole({
  minimum,
  page = false,
  fallback = null,
  children,
}: {
  minimum: Role;
  page?: boolean;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const { atLeast } = useRole();
  if (atLeast(minimum)) return children;
  return page ? <ForbiddenPage /> : fallback;
}
