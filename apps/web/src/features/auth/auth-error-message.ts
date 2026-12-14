import { FirebaseError } from "firebase/app";

/**
 * Friendly copy for Firebase Auth error codes (docs/design/ux.md, Microcopy: say what
 * happened and what to do next). Returns null when there is nothing to show, e.g. the
 * user closed the Google window themselves.
 *
 * Wrong password and unknown email share one message on purpose: saying which one was
 * wrong tells an attacker which emails have accounts. Firebase's email enumeration
 * protection reports both as auth/invalid-credential anyway.
 */
export function authErrorMessage(
  error: unknown,
  fallback = "We couldn't sign you in. Try again in a moment.",
): string | null {
  const code = error instanceof FirebaseError ? error.code : null;
  if (code !== null && Object.hasOwn(MESSAGES, code)) {
    return MESSAGES[code] ?? null;
  }
  return fallback;
}

const INCORRECT = "Email or password is incorrect.";
const TOO_MANY = "Too many attempts. Try again in a few minutes.";
const OFFLINE =
  "We couldn't reach the server. Check your connection and try again.";

const MESSAGES: Readonly<Record<string, string | null>> = {
  // Wrong credentials (never say which part)
  "auth/invalid-credential": INCORRECT,
  "auth/invalid-login-credentials": INCORRECT,
  "auth/wrong-password": INCORRECT,
  "auth/user-not-found": INCORRECT,
  "auth/invalid-email": "Enter a valid email address.",
  "auth/missing-email": "Enter your email address.",
  "auth/missing-password": "Enter your password.",
  "auth/user-disabled":
    "This account has been turned off. Contact support if you think this is a mistake.",

  // Sign-up
  "auth/email-already-in-use":
    "An account already uses this email. Sign in instead, or reset your password.",
  "auth/weak-password": "Choose a stronger password: at least 8 characters.",
  "auth/password-does-not-meet-requirements":
    "Choose a stronger password: mix upper and lower case letters, numbers and symbols.",

  // Rate limits
  "auth/too-many-requests": TOO_MANY,
  "auth/quota-exceeded": TOO_MANY,

  // Network
  "auth/network-request-failed": OFFLINE,
  "auth/timeout": OFFLINE,

  // Google popup
  "auth/popup-closed-by-user": null,
  "auth/cancelled-popup-request": null,
  "auth/user-cancelled": null,
  "auth/popup-blocked":
    "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.",
  "auth/account-exists-with-different-credential":
    "An account with this email already exists. Sign in with your email and password.",

  // Setup problems the user can't fix themselves
  "auth/operation-not-allowed":
    "This sign-in method isn't available right now.",
  "auth/unauthorized-domain":
    "Sign-in isn't available on this web address. Use the main StellarOS site.",
  "auth/web-storage-unsupported":
    "Your browser is blocking storage that sign-in needs. Allow cookies for this site or leave private browsing, then try again.",
  // Anything else, e.g. auth/internal-error, gets the caller's fallback.
};
