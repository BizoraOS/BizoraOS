import { type NextRequest, NextResponse } from "next/server";
import { SESSION_HINT_COOKIE } from "@/lib/auth/session-hint";

/**
 * Optimistic route protection (ADR 0007): sends visitors without the session-hint
 * cookie to /login before a signed-in page renders. This is a UX redirect, not a
 * security boundary: the pages render no tenant data on the server, and every read and
 * write is checked by Firestore rules or the API against a verified ID token.
 *
 * /login validates `returnTo` (safeReturnTo in features/auth/redirect.ts) so it can't be
 * used as an open redirect.
 */
export function proxy(request: NextRequest): NextResponse {
  if (request.cookies.get(SESSION_HINT_COOKIE)?.value === "1") {
    return NextResponse.next();
  }
  const login = new URL("/login", request.url);
  const { pathname, search } = request.nextUrl;
  login.searchParams.set("returnTo", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

// Signed-in routes from docs/design/ux.md (§ Sitemap). Public routes (/, /login,
// /signup, /forgot-password, /invite, /pay, /legal) are not listed. Matchers must be
// literals so Next.js can analyse them at build time.
export const config = {
  matcher: [
    "/onboarding/:path*",
    "/verify-email",
    "/dashboard/:path*",
    "/activity/:path*",
    "/customers/:path*",
    "/invoices/:path*",
    "/payments/:path*",
    "/wallet/:path*",
    "/approvals/:path*",
    "/agent/:path*",
    "/notifications/:path*",
    "/settings/:path*",
    "/products/:path*",
    "/inventory/:path*",
    "/ledger/:path*",
    "/reports/:path*",
  ],
};
