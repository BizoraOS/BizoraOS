import { ThemeToggle } from "@stellaros/ui/components/theme-toggle";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/features/onboarding/sign-out-button";
import { BusinessProvider } from "@/lib/business/business-provider";

export default function OnboardingLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <BusinessProvider>
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="flex items-center justify-between border-b px-4 py-3 sm:px-8">
          <Link
            href="/"
            className="rounded-sm text-base font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            StellarOS
          </Link>
          <div className="flex items-center gap-2">
            <SignOutButton />
            <ThemeToggle />
          </div>
        </header>
        <main
          id="main"
          className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 sm:py-12"
        >
          {children}
        </main>
      </div>
    </BusinessProvider>
  );
}
