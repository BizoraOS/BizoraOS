# 0007. Protect web routes with an optimistic proxy redirect, not a session cookie

- **Status:** Accepted
- **Date:** 2026-12-14

## Context

Signed-in pages (`/dashboard`, `/invoices`, …) should not flash for a signed-out
visitor, and a signed-out visitor should land on `/login` and come back after
signing in.

Firebase Auth keeps the session in the browser (IndexedDB), so the Next.js
server cannot see it. Two common ways to give the server a session:

1. **Firebase session cookies.** After sign-in, the client posts its ID token to a
   Next.js route handler, which calls `createSessionCookie` with the Admin SDK and
   sets an `HttpOnly` cookie. `proxy.ts` or server components verify it on every
   request.
2. **Optimistic redirect.** The client sets a cookie that only says "signed in";
   `proxy.ts` redirects when it is missing. Access control stays where it already
   is.

Per [ADR 0006](0006-web-reads-firestore-directly.md), the web server renders no
tenant data. The browser reads Firestore directly under security rules, and every
write, Stellar action and AI call goes to the API with a Bearer ID token that the
API verifies. Nothing on the Next.js server needs to know who the user is.

## Decision

Use the **optimistic redirect**:

- `AuthProvider` (`apps/web/src/lib/auth/auth-provider.tsx`) follows the Firebase
  user with `onIdTokenChanged` and sets or clears the `stellaros_signed_in` cookie
  (`SameSite=Lax`, `Secure` on HTTPS, no token inside).
- `apps/web/src/proxy.ts` matches the signed-in routes from
  [docs/design/ux.md](../design/ux.md) and redirects to `/login?returnTo=<path>` when
  the cookie is missing.
- Signed-in layouts still wait for `useAuth().loading` and send a stale-cookie
  visitor (cookie set, no Firebase user) to `/login`, clearing the cookie. The
  `(dashboard)` layout (`RequireBusiness`) also requires a verified email and a
  business, sending users to `/verify-email` or `/onboarding`.

## Consequences

- The cookie is forgeable, and that is fine: forging it shows an empty shell.
  Data still requires a valid ID token at Firestore and at the API.
- The web service needs no Admin SDK and no credentials, keeping the
  least-privilege split from the architecture (the web service account has no
  data access).
- No extra request after sign-in or on token refresh, and no second session with
  its own expiry and revocation to keep in step with Firebase's.
- Server components cannot personalise or fetch per-user data. If that is ever
  needed (e.g. server-rendered dashboards), switch to Firebase session cookies,
  minted by the API so that only the API holds credentials, in a new ADR.
- `returnTo` on `/login` must be accepted only as a same-origin path, or it
  becomes an open redirect (`safeReturnTo` in
  `apps/web/src/features/auth/redirect.ts`).

## Alternatives considered

- **Firebase session cookies:** a real server-side session, but it puts Admin SDK
  credentials in the web service and adds a session to manage, without protecting
  any data that is not already protected. Revisit when the server renders private
  data.
- **ID token in a cookie, verified in `proxy.ts`:** no Admin SDK needed (verify
  against Google's public keys), but the token expires hourly, so the cookie must
  be rewritten on every refresh, and it still guards nothing the API and rules do
  not.
- **Client-side redirects only:** simplest, but signed-out visitors briefly see
  the signed-in shell and every layout repeats the logic.
