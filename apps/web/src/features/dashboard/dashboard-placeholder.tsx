import { EmptyState } from "@stellaros/ui/components/empty-state";
import { LayoutDashboardIcon } from "lucide-react";
import { PageShell } from "@/components/page-shell";

/**
 * Stands in for the dashboard until it's built, so the sign-in, sign-up and
 * onboarding redirects land somewhere real and RequireBusiness guards it. The
 * business name, role, switcher and sign-out live in the app shell.
 */
export function DashboardPlaceholder() {
  return (
    <PageShell
      title="Dashboard"
      description="What's owed, what's paid and what needs you."
    >
      <EmptyState
        icon={LayoutDashboardIcon}
        title="Your dashboard is on its way"
        description="Invoices, payments and your balance will show here."
      />
    </PageShell>
  );
}
