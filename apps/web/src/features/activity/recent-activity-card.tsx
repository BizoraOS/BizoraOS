"use client";

import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import Link from "next/link";
import { useBusiness } from "@/lib/business/business-provider";
import { ActivityList, ActivityListSkeleton } from "./activity-list";
import { useLiveActivity } from "./use-activity";

const RECENT = 10;

/** The dashboard's last 10 activity items, live. Render inside <RequireRole minimum="admin">. */
export function RecentActivityCard() {
  const businessId = useBusiness().activeBusiness?.businessId ?? null;
  const { status, items } = useLiveActivity(businessId, {
    type: null,
    limit: RECENT,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardAction>
          <Button asChild variant="ghost" size="sm">
            <Link href="/activity">View all</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {status === "loading" ? (
          <ActivityListSkeleton rows={3} />
        ) : status === "error" ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            We couldn&apos;t load activity. Refresh the page to try again.
          </p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No activity yet. Changes to invoices, payments and customers show up
            here.
          </p>
        ) : (
          <ActivityList items={items} />
        )}
      </CardContent>
    </Card>
  );
}
