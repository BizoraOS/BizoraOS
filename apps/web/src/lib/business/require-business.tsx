"use client";

import { Button } from "@stellaros/ui/components/button";
import { LoadingState } from "@stellaros/ui/components/loading-state";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { useBusiness } from "./business-provider";

type Gate =
  | { kind: "wait" }
  | { kind: "redirect"; to: string }
  | { kind: "error" }
  | { kind: "ok" };

/**
 * Guards the signed-in app (the (dashboard) layout). Sends users who aren't signed
 * in to /login, unverified ones to /verify-email, and anyone without a business, or
 * an owner who hasn't finished setting up the active one, to /onboarding.
 */
export function RequireBusiness({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const business = useBusiness();
  const router = useRouter();
  const pathname = usePathname();

  const gate: Gate = (() => {
    if (loading) return { kind: "wait" };
    if (user === null) {
      return {
        kind: "redirect",
        to: `/login?returnTo=${encodeURIComponent(pathname)}`,
      };
    }
    if (!user.emailVerified) return { kind: "redirect", to: "/verify-email" };
    if (business.status === "error") return { kind: "error" };
    if (business.status !== "ready") return { kind: "wait" };
    const active = business.activeBusiness;
    if (
      active === null ||
      (active.role === "owner" && active.onboardingStep !== "done")
    ) {
      return { kind: "redirect", to: "/onboarding" };
    }
    return { kind: "ok" };
  })();

  const redirectTo = gate.kind === "redirect" ? gate.to : null;
  useEffect(() => {
    if (redirectTo !== null) router.replace(redirectTo);
  }, [redirectTo, router]);

  if (gate.kind === "ok") return children;
  if (gate.kind === "error") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-muted-foreground">
          We couldn&apos;t load your account. Check your connection and try
          again.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void business.refresh().catch(() => undefined)}
        >
          Try again
        </Button>
      </div>
    );
  }
  return <LoadingState className="min-h-dvh" />;
}
