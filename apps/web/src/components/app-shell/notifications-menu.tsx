"use client";

import {
  paths,
  type UserNotification,
  UserNotificationSchema,
} from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@stellaros/ui/components/dropdown-menu";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { useBusiness } from "@/lib/business/business-provider";
import { db } from "@/lib/firebase";
import { timestampsToDates } from "@/lib/firebase/timestamps";
import { useRole } from "@/lib/business/require-role";
import { canOpen, hrefFor, isLivePath, PAGES } from "./nav";
import { relativeTime } from "./relative-time";

const LATEST = 10;
/** Unread notifications counted live; the badge shows "99+" past this. */
const UNREAD_CAP = 100;

type Item = UserNotification & { id: string };

interface Feed {
  uid: string;
  latest: Item[];
  /** Ids of unread notifications, up to UNREAD_CAP. */
  unread: string[];
}

/** Valid notifications only: a malformed document is skipped, not shown. */
function parse(docs: { id: string; data: () => unknown }[]): Item[] {
  return docs.flatMap((snapshot) => {
    const result = UserNotificationSchema.safeParse(
      timestampsToDates(snapshot.data()),
    );
    return result.success ? [{ ...result.data, id: snapshot.id }] : [];
  });
}

/** The signed-in user's latest notifications and unread ids, live. */
function useNotifications(uid: string): Feed | null {
  const [feed, setFeed] = useState<Feed | null>(null);

  useEffect(() => {
    const notifications = collection(db, paths.notifications(uid));
    const unsubscribeLatest = onSnapshot(
      query(notifications, orderBy("createdAt", "desc"), limit(LATEST)),
      (snapshot) => {
        setFeed((previous) => ({
          uid,
          unread: previous?.uid === uid ? previous.unread : [],
          latest: parse(snapshot.docs),
        }));
      },
      () => undefined,
    );
    const unsubscribeUnread = onSnapshot(
      query(
        notifications,
        where("readAt", "==", null),
        orderBy("createdAt", "desc"),
        limit(UNREAD_CAP),
      ),
      (snapshot) => {
        setFeed((previous) => ({
          uid,
          latest: previous?.uid === uid ? previous.latest : [],
          unread: snapshot.docs.map((snapshot) => snapshot.id),
        }));
      },
      () => undefined,
    );
    return () => {
      unsubscribeLatest();
      unsubscribeUnread();
    };
  }, [uid]);

  return feed?.uid === uid ? feed : null;
}

/** The rules let a user set readAt once, to the server time, and nothing else. */
function markRead(uid: string, ids: readonly string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.update(doc(db, paths.notifications(uid), id), {
      readAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  return batch.commit();
}

/** Top bar bell: unread count, the latest notifications, and mark as read. */
export function NotificationsMenu() {
  const { user } = useAuth();
  if (user === null) return null;
  return <Menu uid={user.uid} />;
}

function Menu({ uid }: { uid: string }) {
  const feed = useNotifications(uid);
  const { activeBusiness, memberships, switchBusiness } = useBusiness();
  const { role } = useRole();
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const unread = feed?.unread.length ?? 0;
  const unreadLabel = unread >= UNREAD_CAP ? "99+" : String(unread);
  const businessName = (id: string) =>
    memberships.length > 1
      ? memberships.find((membership) => membership.businessId === id)?.name
      : undefined;

  const open = (item: Item) => {
    if (item.readAt === null) {
      void markRead(uid, [item.id]).catch(() => undefined);
    }
    // Only follow links to pages that exist (AGENTS.md, Hackathon scope).
    if (item.link === null || !isLivePath(item.link)) return;
    if (item.businessId !== activeBusiness?.businessId) {
      switchBusiness(item.businessId);
    }
    router.push(item.link);
  };

  return (
    <DropdownMenu
      onOpenChange={(isOpen) => {
        if (isOpen) setNow(new Date());
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-9"
          aria-label={
            unread === 0
              ? "Notifications"
              : `Notifications, ${unreadLabel} unread`
          }
        >
          <BellIcon />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums"
            >
              {unreadLabel}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-80 max-w-[calc(100vw-2rem)]"
      >
        <div className="flex items-center justify-between gap-2 pr-1">
          <DropdownMenuLabel>Notifications</DropdownMenuLabel>
          {unread > 0 && (
            // A menu item, so arrow keys reach it; it keeps the menu open.
            <DropdownMenuItem
              className="h-auto px-1.5 py-1 text-xs font-medium text-primary"
              onSelect={(event) => {
                event.preventDefault();
                void markRead(uid, feed?.unread ?? []).catch(() => undefined);
              }}
            >
              Mark all as read
            </DropdownMenuItem>
          )}
        </div>
        <DropdownMenuSeparator />
        {feed === null ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        ) : feed.latest.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            You&apos;re all caught up.
          </p>
        ) : (
          feed.latest.map((item) => (
            <DropdownMenuItem
              key={item.id}
              className="items-start gap-3 py-2"
              onSelect={() => {
                open(item);
              }}
            >
              <span
                aria-hidden
                className={
                  item.readAt === null
                    ? "mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                    : "mt-1.5 size-2 shrink-0"
                }
              />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-sm font-medium">
                  {item.readAt === null && (
                    <span className="sr-only">Unread: </span>
                  )}
                  {item.title}
                </span>
                {item.body !== "" && (
                  <span className="line-clamp-2 text-xs text-muted-foreground">
                    {item.body}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {relativeTime(item.createdAt, now)}
                  {businessName(item.businessId) !== undefined &&
                    ` · ${businessName(item.businessId) ?? ""}`}
                </span>
              </span>
            </DropdownMenuItem>
          ))
        )}
        {canOpen(PAGES.notifications, role) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="justify-center">
              <Link href={hrefFor(PAGES.notifications)}>View all</Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
