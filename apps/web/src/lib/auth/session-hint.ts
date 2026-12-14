/*
 * A cookie that says "this browser was signed in", so src/proxy.ts can redirect
 * signed-out visitors before a protected page renders. It is NOT a credential: it
 * holds no token, the client sets it, and anyone can forge it. Real access control is
 * the API (verified ID token) and Firestore rules. See ADR 0007.
 * Kept free of Firebase imports so proxy.ts can use the name.
 */
export const SESSION_HINT_COOKIE = "stellaros_signed_in";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Browser only. Called by AuthProvider whenever the Firebase user changes. */
export function setSessionHint(signedIn: boolean): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const maxAge = signedIn ? ONE_YEAR_SECONDS : 0;
  document.cookie = `${SESSION_HINT_COOKIE}=${signedIn ? "1" : ""}; Path=/; Max-Age=${String(maxAge)}; SameSite=Lax${secure}`;
}
