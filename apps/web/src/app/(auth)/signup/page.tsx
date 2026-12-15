import { LoadingState } from "@stellaros/ui/components/loading-state";
import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupForm } from "@/features/auth/signup-form";

export const metadata: Metadata = { title: "Create your account · StellarOS" };

export default function SignupPage() {
  // SignupForm reads ?returnTo=, which is only known in the browser for this static page.
  return (
    <Suspense fallback={<LoadingState className="py-24" />}>
      <SignupForm />
    </Suspense>
  );
}
