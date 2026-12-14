"use client";

import { Button } from "@stellaros/ui/components/button";
import { EmptyState } from "@stellaros/ui/components/empty-state";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { LayoutDashboardIcon } from "lucide-react";
import Link from "next/link";
import { useBusiness } from "@/lib/business/business-provider";

/**
 * Stands in for the dashboard until it's built, so the sign-in, sign-up and
 * onboarding redirects land somewhere real and RequireBusiness guards it.
 */
export function DashboardPlaceholder() {
  const { activeBusiness } = useBusiness();
  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
      <PageHeader
        title="Dashboard"
        description={activeBusiness?.name}
        actions={
          <Button asChild variant="outline">
            <Link href="/onboarding?new=1">Add a business</Link>
          </Button>
        }
      />
      <EmptyState
        icon={LayoutDashboardIcon}
        title="Your dashboard is on its way"
        description="Invoices, payments and your balance will show here."
      />
    </main>
  );
}
