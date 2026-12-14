import { CheckIcon } from "lucide-react";

export const STEPS = [
  { key: "business", label: "Business" },
  { key: "team", label: "Team" },
  { key: "payments", label: "Payments" },
  { key: "done", label: "Done" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

/** "Step 2 of 4" plus a row of labelled steps; completed ones show a check. */
export function StepIndicator({ current }: { current: StepKey }) {
  const index = STEPS.findIndex((step) => step.key === current);
  return (
    <nav aria-label="Onboarding progress" className="flex flex-col gap-3">
      <p className="text-xs font-medium text-muted-foreground">
        Step {index + 1} of {STEPS.length}
      </p>
      <ol className="grid grid-cols-4 gap-2">
        {STEPS.map((step, position) => {
          const state =
            position < index
              ? "complete"
              : position === index
                ? "current"
                : "upcoming";
          return (
            <li
              key={step.key}
              aria-current={state === "current" ? "step" : undefined}
              className="flex flex-col gap-2"
            >
              <span
                className={`h-1 rounded-full ${
                  state === "upcoming" ? "bg-muted" : "bg-primary"
                }`}
              />
              <span
                className={`flex items-center gap-1 text-xs ${
                  state === "current"
                    ? "font-medium text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {state === "complete" && (
                  <CheckIcon className="size-3" aria-hidden />
                )}
                {step.label}
                {state === "complete" && (
                  <span className="sr-only"> (done)</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
