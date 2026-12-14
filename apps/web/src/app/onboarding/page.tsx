import { LoadingState } from "@stellaros/ui/components/loading-state";
import type { Metadata } from "next";
import { Suspense } from "react";
import { OnboardingFlow } from "@/features/onboarding/onboarding-flow";

export const metadata: Metadata = { title: "Set up your business · StellarOS" };

export default function OnboardingPage() {
  // OnboardingFlow reads ?new=, which is only known in the browser for this static page.
  return (
    <Suspense fallback={<LoadingState className="py-24" />}>
      <OnboardingFlow />
    </Suspense>
  );
}
