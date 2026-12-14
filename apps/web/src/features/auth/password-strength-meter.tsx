import { type PasswordStrength, STRENGTH_LABELS } from "./password-strength";

const BAR_COLOR: Readonly<Record<PasswordStrength, string>> = {
  0: "bg-destructive",
  1: "bg-destructive",
  2: "bg-warning",
  3: "bg-success",
  4: "bg-success",
};

/** Four-segment meter plus a text label, so strength never relies on color alone. */
export function PasswordStrengthMeter({
  strength,
  id,
}: {
  strength: PasswordStrength;
  id: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={`h-1 flex-1 rounded-full transition-colors motion-reduce:transition-none ${
              strength >= segment ? BAR_COLOR[strength] : "bg-muted"
            }`}
          />
        ))}
      </div>
      <p
        id={id}
        aria-live="polite"
        className="w-16 text-right text-xs text-muted-foreground"
      >
        {STRENGTH_LABELS[strength]}
      </p>
    </div>
  );
}
