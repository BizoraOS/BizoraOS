import { type NextRequest, NextResponse } from "next/server";
import { SESSION_HINT_COOKIE } from "@/lib/auth/session-hint";

/**
 * Optimistic route protection (ADR 0007): sends visitors without the session-hint
 * cookie to /sign-in before a signed-in page renders. This is a UX redirect, not a
 * security boundary: the pages render no tenant data on the server, and every read and
 * write is checked by Firestore rules or the API against a verified ID token.
 *
 * The sign-in page must accept `next` only as a same-origin path ("/..." but not
 * "//..."), or it becomes an open redirect.
 */
export function proxy(request: NextRequest): NextResponse {
  if (request.cookies.get(SESSION_HINT_COOKIE)?.value === "1") {
    return NextResponse.next();
  }
  const signIn = new URL("/sign-in", request.url);
  const { pathname, search } = request.nextUrl;
  signIn.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(signIn);
}

// Signed-in routes from docs/design/ux.md (§ Routes). Public routes (/, /sign-in,
// /sign-up, /reset-password, /invite, /pay, /legal) are not listed. Matchers must be
// literals so Next.js can analyse them at build time.
export const config = {
  matcher: [
    "/onboarding/:path*",
    "/verify-email",
    "/dashboard/:path*",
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
