import type { Metadata } from "next";
import { ActivityFeed } from "@/features/activity/activity-feed";
import { RequireRole } from "@/lib/business/require-role";

export const metadata: Metadata = { title: "Activity · StellarOS" };

/** Owners and admins: the audit log the feed reads is admin-only (firestore.rules). */
export default function ActivityPage() {
  return (
    <RequireRole minimum="admin" page>
      <ActivityFeed />
    </RequireRole>
  );
}
