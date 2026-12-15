"use client";

import type { User } from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth/auth-provider";

export const DEFAULT_AFTER_SIGN_IN = "/dashboard";
export const VERIFY_EMAIL_PATH = "/verify-email";

/** Pages a signed-in user should never be sent back to. */
const AUTH_PAGES = ["/login", "/signup", "/forgot-password", VERIFY_EMAIL_PATH];

/**
 * The `returnTo` query parameter set by src/proxy.ts, if it is safe to redirect to: a path
 * on this site. Anything else (absolute URLs, "//evil.example", "/\evil.example",
 * auth pages) falls back to /dashboard, so these pages can't be used as an open redirect.
 */
export function safeReturnTo(next: string | null): string {
  if (
    next === null ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\") ||
    isAuthPage(next)
  ) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return next;
}

function isAuthPage(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0] ?? path;
  return AUTH_PAGES.some(
    (page) => pathname === page || pathname.startsWith(`${page}/`),
  );
}

/** Email/password accounts must verify their address first; Google ones already have. */
export function needsEmailVerification(user: User): boolean {
  return !user.emailVerified;
}

/**
 * Sends a signed-in user on to `returnTo` (or /dashboard), or to /verify-email if their
 * address isn't verified yet. Returns true while that is happening or while Firebase is
 * still restoring the session, so the page can show a loading state instead of flashing
 * the form. This is also the redirect right after a sign-in: AuthProvider picks up the
 * new user and the effect moves on.
 *
 * `paused` hands control to the page, e.g. while /signup creates the account and its
 * users/{uid} document before choosing where to go.
 */
export function useRedirectWhenSignedIn({ paused = false } = {}): boolean {
  const { user, loading } = useAuth();
  const router = useRouter();
  const next = safeReturnTo(useSearchParams().get("returnTo"));

  useEffect(() => {
    if (paused || loading || user === null) return;
    router.replace(needsEmailVerification(user) ? VERIFY_EMAIL_PATH : next);
  }, [paused, loading, user, router, next]);

  return loading || (user !== null && !paused);
}
