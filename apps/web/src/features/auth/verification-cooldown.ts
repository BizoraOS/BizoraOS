/** ux.md: "A Resend button is available after 30 s." */
export const RESEND_COOLDOWN_SECONDS = 30;

const storageKey = (uid: string) => `stellaros:verification-sent:${uid}`;

/** Seconds left before another verification email may be sent (0 = now). */
export function resendCooldownLeft(
  sentAt: number | null,
  now: number = Date.now(),
): number {
  if (sentAt === null) return 0;
  const left = RESEND_COOLDOWN_SECONDS - Math.floor((now - sentAt) / 1000);
  return Math.max(0, Math.min(RESEND_COOLDOWN_SECONDS, left));
}

/**
 * When the last verification email went out, kept in localStorage so reloading the page
 * doesn't reset the cooldown. Firebase rate-limits sends on its side too
 * (auth/too-many-requests); this just stops people from hitting that limit.
 */
export function lastVerificationSentAt(uid: string): number | null {
  try {
    const value = Number(window.localStorage.getItem(storageKey(uid)));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function recordVerificationSent(uid: string, at: number = Date.now()) {
  try {
    window.localStorage.setItem(storageKey(uid), String(at));
  } catch {
    // Storage blocked (e.g. private mode): the cooldown only lasts for this page.
  }
}
