import { LoadingState } from "@stellaros/ui/components/loading-state";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Sign in · StellarOS" };

export default function LoginPage() {
  // LoginForm reads ?returnTo=, which is only known in the browser for this static page.
  return (
    <Suspense fallback={<LoadingState className="py-24" />}>
      <LoginForm />
    </Suspense>
  );
}
