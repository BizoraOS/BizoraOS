"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth/auth-provider";

export const DEFAULT_AFTER_SIGN_IN = "/dashboard";

/**
 * The `next` query parameter set by src/proxy.ts, if it is safe to redirect to: a path
 * on this site. Anything else (absolute URLs, "//evil.example", "/\evil.example",
 * auth pages) falls back to /dashboard, so /login can't be used as an open redirect.
 */
export function safeNextPath(next: string | null): string {
  if (
    next === null ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\") ||
    next.startsWith("/login") ||
    next.startsWith("/forgot-password")
  ) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return next;
}

/**
 * Sends a signed-in user on to `next` (or /dashboard). Returns true while that is
 * happening or while Firebase is still restoring the session, so the page can show a
 * loading state instead of flashing the form. Also handles the redirect right after a
 * successful sign-in: AuthProvider picks up the new user and this effect moves on.
 */
export function useRedirectWhenSignedIn(): boolean {
  const { user, loading } = useAuth();
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));

  useEffect(() => {
    if (!loading && user !== null) router.replace(next);
  }, [loading, user, router, next]);

  return loading || user !== null;
}
