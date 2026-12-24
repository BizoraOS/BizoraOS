"use client";

import { Badge } from "@stellaros/ui/components/badge";
import { Button } from "@stellaros/ui/components/button";
import { EmptyState } from "@stellaros/ui/components/empty-state";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { LayoutDashboardIcon } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { RecentActivityCard } from "@/features/activity/recent-activity-card";
import { useBusiness } from "@/lib/business/business-provider";
import { RequireRole, useRole } from "@/lib/business/require-role";

const ROLE_LABELS = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
} as const;

/**
 * Stands in for the dashboard until it's built, so the sign-in, sign-up and
 * onboarding redirects land somewhere real and RequireBusiness guards it.
 */
export function DashboardPlaceholder() {
  const { activeBusiness } = useBusiness();
  const { role } = useRole();
  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
      <PageHeader
        title="Dashboard"
        description={
          <span className="flex items-center gap-2">
            {activeBusiness?.name}
            {role !== null && (
              <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>
            )}
          </span>
        }
        actions={
          <>
            <SignOutButton />
            <Button asChild variant="outline">
              <Link href="/onboarding?new=1">Add a business</Link>
            </Button>
          </>
        }
      />
      <EmptyState
        icon={LayoutDashboardIcon}
        title="Your dashboard is on its way"
        description="Invoices, payments and your balance will show here."
      />
      <RequireRole minimum="admin">
        <div className="mt-6">
          <RecentActivityCard />
        </div>
      </RequireRole>
    </main>
  );
}
