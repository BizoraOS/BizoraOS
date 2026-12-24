"use client";

import type { ActivityType } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import { EmptyState } from "@stellaros/ui/components/empty-state";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { Tabs, TabsList, TabsTrigger } from "@stellaros/ui/components/tabs";
import { ActivityIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBusiness } from "@/lib/business/business-provider";
import { ActivityList, ActivityListSkeleton } from "./activity-list";
import { ACTIVITY_FILTERS, mergeActivity } from "./describe-activity";
import { useActivityPages, useLiveActivity } from "./use-activity";

const PAGE_SIZE = 25;
const ALL = "all";

/**
 * /activity: the newest items stay live through a Firestore listener; older ones load
 * from GET /v1/activity as the list scrolls. Both are merged by id.
 */
export function ActivityFeed() {
  const businessId = useBusiness().activeBusiness?.businessId ?? null;
  const [type, setType] = useState<ActivityType | null>(null);
  const live = useLiveActivity(businessId, { type, limit: PAGE_SIZE });
  const pages = useActivityPages(businessId, type, PAGE_SIZE);
  const items = mergeActivity(live.items, pages.items);

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasMore, loadMore } = pages;
  useEffect(() => {
    const element = sentinel.current;
    if (element === null || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [hasMore, loadMore]);

  const loading =
    items.length === 0 &&
    (live.status === "loading" || pages.status === "loading");
  const failed = live.status === "error" && pages.status === "error";

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
      <PageHeader
        title="Activity"
        description="Everything that changed in this business, newest first."
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        }
      />
      <Tabs
        value={type ?? ALL}
        onValueChange={(value) => {
          setType(
            ACTIVITY_FILTERS.find((filter) => filter.value === value)?.value ??
              null,
          );
        }}
        className="mb-4"
      >
        <TabsList aria-label="Filter activity">
          {ACTIVITY_FILTERS.map((filter) => (
            <TabsTrigger key={filter.label} value={filter.value ?? ALL}>
              {filter.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {loading ? (
        <ActivityListSkeleton rows={8} />
      ) : failed ? (
        <EmptyState
          icon={ActivityIcon}
          title="We couldn't load activity"
          description="Check your connection and refresh the page."
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ActivityIcon}
          title="No activity yet"
          description={
            type === null
              ? "Changes to invoices, payments and customers show up here as they happen."
              : "Nothing of this kind has happened yet."
          }
        />
      ) : (
        <>
          <ActivityList items={items} />
          {hasMore && (
            <div ref={sentinel} className="flex justify-center py-4">
              <Button
                variant="ghost"
                size="sm"
                disabled={pages.loadingMore}
                onClick={loadMore}
              >
                {pages.loadingMore ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
