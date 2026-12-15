"use client";

import type { BusinessResource } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import { LoadingState } from "@stellaros/ui/components/loading-state";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getCurrentBusiness } from "@/lib/api/businesses";
import { useAuth } from "@/lib/auth/auth-provider";
import { useBusiness } from "@/lib/business/business-provider";
import { BusinessStep } from "./business-step";
import { DoneStep } from "./done-step";
import { PaymentsStep } from "./payments-step";
import { type StepKey, StepIndicator } from "./step-indicator";
import { TeamStep } from "./team-step";

type View =
  | { step: "business" }
  | { step: Exclude<StepKey, "business">; business: BusinessResource };

/**
 * /onboarding. Where it starts:
 * - no business yet, or `?new=1` (adding another business): step 1;
 * - an owned business whose onboarding isn't finished: the step saved on it, so a
 *   user who left halfway resumes there;
 * - otherwise there's nothing to do: on to /dashboard.
 */
export function OnboardingFlow() {
  const { user, loading } = useAuth();
  const business = useBusiness();
  const router = useRouter();
  const addAnother = useSearchParams().get("new") === "1";
  // Set as the user moves through the steps; until then the view comes from the server.
  const [view, setView] = useState<View | null>(null);
  const [resumed, setResumed] = useState<BusinessResource | null>(null);
  const [resumeFailed, setResumeFailed] = useState(false);

  const unfinished =
    business.status === "ready" && !addAnother
      ? ([business.activeBusiness, ...business.memberships].find(
          (membership) =>
            membership?.role === "owner" &&
            membership.onboardingStep !== "done",
        ) ?? null)
      : null;

  const redirectTo =
    !loading && user === null
      ? "/login?returnTo=%2Fonboarding"
      : user !== null && !user.emailVerified
        ? "/verify-email"
        : view === null &&
            business.status === "ready" &&
            !addAnother &&
            unfinished === null &&
            business.memberships.length > 0
          ? "/dashboard"
          : null;

  useEffect(() => {
    if (redirectTo !== null) router.replace(redirectTo);
  }, [redirectTo, router]);

  // Resuming: load the business to show its saved answers.
  const resumeId = view === null ? (unfinished?.businessId ?? null) : null;
  useEffect(() => {
    if (resumeId === null) return;
    let cancelled = false;
    getCurrentBusiness(resumeId)
      .then((loaded) => {
        if (!cancelled) setResumed(loaded);
      })
      .catch(() => {
        if (!cancelled) setResumeFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [resumeId]);

  const current: View | null =
    view ??
    (business.status !== "ready" || redirectTo !== null
      ? null
      : unfinished === null
        ? { step: "business" }
        : resumed !== null && resumed.id === unfinished.businessId
          ? { step: unfinished.onboardingStep, business: resumed }
          : null);

  if (business.status === "error" || resumeFailed) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <p className="text-sm text-muted-foreground">
          We couldn&apos;t load your progress. Check your connection and try
          again.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            window.location.reload();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (current === null || user === null) {
    return <LoadingState className="py-24" />;
  }

  return (
    <div className="flex flex-col gap-10">
      <StepIndicator current={current.step} />
      {current.step === "business" && (
        <BusinessStep
          uid={user.uid}
          onCreated={async (created) => {
            business.switchBusiness(created.id);
            // Picks up the new membership; the token refresh for the new claims
            // happens in AuthProvider when claimsVersion changes.
            await business.refresh().catch(() => undefined);
            setView({ step: "team", business: created });
          }}
        />
      )}
      {current.step === "team" && (
        <TeamStep
          business={current.business}
          onSaved={(saved) => {
            setView({ step: "payments", business: saved });
          }}
        />
      )}
      {current.step === "payments" && (
        <PaymentsStep
          business={current.business}
          onBack={() => {
            setView({ step: "team", business: current.business });
          }}
          onFinished={(finished) => {
            setView({ step: "done", business: finished });
          }}
        />
      )}
      {current.step === "done" && <DoneStep business={current.business} />}
    </div>
  );
}
