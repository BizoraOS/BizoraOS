"use client";

import type { ActivityItem, EntityRef } from "@stellaros/types";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import {
  ActivityIcon,
  BanknoteIcon,
  BotIcon,
  Building2Icon,
  FileTextIcon,
  type LucideIcon,
  UserIcon,
  WalletIcon,
} from "lucide-react";
import Link from "next/link";
import {
  activityHref,
  activitySentence,
  formatRelativeTime,
} from "./describe-activity";
import { useNow } from "./use-activity";

const ICONS: Partial<Record<EntityRef["type"], LucideIcon>> = {
  invoice: FileTextIcon,
  payment: BanknoteIcon,
  customer: UserIcon,
  wallet: WalletIcon,
  agent_run: BotIcon,
  business: Building2Icon,
};

/** Feed rows: icon, sentence, relative time, and a link when the record has a page. */
export function ActivityList({ items }: { items: ActivityItem[] }) {
  const now = useNow();
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <ActivityRow key={item.id} item={item} now={now} />
      ))}
    </ul>
  );
}

function ActivityRow({ item, now }: { item: ActivityItem; now: Date }) {
  const Icon = ICONS[item.target.type] ?? ActivityIcon;
  const href = activityHref(item);
  const createdAt = new Date(item.createdAt);
  const body = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">
        {activitySentence(item)}
      </span>
      <time
        dateTime={item.createdAt}
        title={createdAt.toLocaleString()}
        className="shrink-0 text-xs text-muted-foreground tabular-nums"
      >
        {formatRelativeTime(createdAt, now)}
      </time>
    </>
  );
  const className = "flex items-center gap-3 px-1 py-2.5";
  return (
    <li>
      {href === null ? (
        <div className={className}>{body}</div>
      ) : (
        <Link
          href={href}
          className={`${className} rounded-md hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring`}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

export function ActivityListSkeleton({ rows }: { rows: number }) {
  return (
    <ul className="divide-y" aria-busy="true" aria-label="Loading activity">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="flex items-center gap-3 px-1 py-2.5">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-3 w-16" />
        </li>
      ))}
    </ul>
  );
}
