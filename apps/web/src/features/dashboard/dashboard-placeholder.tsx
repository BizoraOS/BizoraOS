"use client";

import { Badge } from "@stellaros/ui/components/badge";
import { Button } from "@stellaros/ui/components/button";
import { EmptyState } from "@stellaros/ui/components/empty-state";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { FileTextIcon } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { useBusiness } from "@/lib/business/business-provider";
import { useRole } from "@/lib/business/require-role";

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
        icon={FileTextIcon}
        title="Get paid in USDC"
        description="Create an invoice, share its payment link, and watch it flip to Paid the moment your client pays."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link href="/invoices">View invoices</Link>
            </Button>
            <Button asChild>
              <Link href="/invoices/new">Create your first invoice</Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
