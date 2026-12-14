export const MIN_PASSWORD_LENGTH = 8;

export type PasswordStrength = 0 | 1 | 2 | 3 | 4;

export const STRENGTH_LABELS: Readonly<Record<PasswordStrength, string>> = {
  0: "Too short",
  1: "Weak",
  2: "Fair",
  3: "Good",
  4: "Strong",
};

/** Sign-up requires at least this. */
export const MIN_PASSWORD_STRENGTH: PasswordStrength = 2;

/**
 * A rough 0–4 score for the strength meter: length counts most, then variety of
 * character types. Repeated or sequential runs ("aaaa", "1234", "abcd") lose a point.
 * Not a guarantee of safety; Firebase also enforces its own password policy.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length < MIN_PASSWORD_LENGTH) return 0;

  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) =>
    kind.test(password),
  ).length;
  let score = 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (kinds >= 2) score += 1;
  if (kinds >= 3) score += 1;
  if (hasPredictableRun(password)) score -= 1;

  return Math.max(1, Math.min(4, score)) as PasswordStrength;
}

/** Four or more repeated or consecutive characters, e.g. "aaaa", "1234", "dcba". */
function hasPredictableRun(password: string): boolean {
  let run = 1;
  let previousStep: number | null = null;
  for (let index = 1; index < password.length; index += 1) {
    const step = password.charCodeAt(index) - password.charCodeAt(index - 1);
    if (
      Math.abs(step) <= 1 &&
      (previousStep === null || step === previousStep)
    ) {
      run += 1;
      if (run >= 4) return true;
    } else {
      run = Math.abs(step) <= 1 ? 2 : 1;
    }
    previousStep = Math.abs(step) <= 1 ? step : null;
  }
  return false;
}
