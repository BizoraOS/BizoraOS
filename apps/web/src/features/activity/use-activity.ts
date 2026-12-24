"use client";

import {
  type ActivityItem,
  ActivityItemSchema,
  type ActivityType,
  AuditLogSchema,
  paths,
} from "@stellaros/types";
import {
  collection,
  limit as limitTo,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { listActivity } from "@/lib/api/activity";
import { db } from "@/lib/firebase";
import { timestampsToDates } from "@/lib/firebase/timestamps";

type Status = "loading" | "ready" | "error";

/** A Firestore audit log as a feed item, or null if it doesn't match the schema. */
function toActivityItem(id: string, data: unknown): ActivityItem | null {
  const log = AuditLogSchema.safeParse(timestampsToDates(data));
  if (!log.success) {
    console.warn("Skipping an audit log that doesn't match the schema", id);
    return null;
  }
  return ActivityItemSchema.parse({
    ...log.data,
    id,
    createdAt: log.data.createdAt.toISOString(),
  });
}

/**
 * The newest `limit` items, kept up to date by a Firestore listener (ADR 0006). The
 * audit_logs rule lets owners and admins read; members get "error".
 */
export function useLiveActivity(
  businessId: string | null,
  options: { type: ActivityType | null; limit: number },
): { status: Status; items: ActivityItem[] } {
  const { type, limit } = options;
  const key = `${businessId ?? ""}|${type ?? ""}|${String(limit)}`;
  const [state, setState] = useState<{
    key: string;
    status: Status;
    items: ActivityItem[];
  } | null>(null);

  useEffect(() => {
    if (businessId === null) return;
    const ref = collection(db, paths.inBusiness(businessId, "auditLogs"));
    const live = query(
      ref,
      ...(type === null ? [] : [where("target.type", "==", type)]),
      orderBy("createdAt", "desc"),
      limitTo(limit),
    );
    return onSnapshot(
      live,
      (snapshot) => {
        const items = snapshot.docs
          .map((doc) => toActivityItem(doc.id, doc.data()))
          .filter((item) => item !== null);
        setState({ key, status: "ready", items });
      },
      (error) => {
        console.error("Activity listener failed", error.code);
        setState({ key, status: "error", items: [] });
      },
    );
  }, [businessId, type, limit, key]);

  // A state for another business or filter is stale: show loading until the new one lands.
  return state?.key === key ? state : { status: "loading", items: [] };
}

/** Older pages from GET /v1/activity, for infinite scroll. */
export function useActivityPages(
  businessId: string | null,
  type: ActivityType | null,
  pageSize: number,
): {
  status: Status;
  items: ActivityItem[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
} {
  const key = `${businessId ?? ""}|${type ?? ""}`;
  const [state, setState] = useState<{
    key: string;
    status: Status;
    items: ActivityItem[];
    nextCursor: string | null;
    loadingMore: boolean;
  } | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const fetchPage = useCallback(
    (cursor: string | undefined) => {
      if (businessId === null) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      listActivity(
        businessId,
        {
          limit: pageSize,
          ...(type !== null && { type }),
          ...(cursor !== undefined && { cursor }),
        },
        controller.signal,
      )
        .then((page) => {
          setState((previous) => ({
            key,
            status: "ready",
            items:
              cursor !== undefined && previous?.key === key
                ? [...previous.items, ...page.data]
                : page.data,
            nextCursor: page.nextCursor,
            loadingMore: false,
          }));
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError")
            return;
          setState((previous) =>
            cursor !== undefined && previous?.key === key
              ? { ...previous, loadingMore: false }
              : {
                  key,
                  status: "error",
                  items: [],
                  nextCursor: null,
                  loadingMore: false,
                },
          );
        });
    },
    [businessId, type, pageSize, key],
  );

  useEffect(() => {
    fetchPage(undefined);
    return () => inFlight.current?.abort();
  }, [fetchPage]);

  const current = state?.key === key ? state : null;
  const loadMore = useCallback(() => {
    if (current === null || current.loadingMore || current.nextCursor === null)
      return;
    setState({ ...current, loadingMore: true });
    fetchPage(current.nextCursor);
  }, [current, fetchPage]);

  return {
    status: current?.status ?? "loading",
    items: current?.items ?? [],
    hasMore: current?.nextCursor != null,
    loadingMore: current?.loadingMore ?? false,
    loadMore,
  };
}

/** The current time, refreshed every minute, so "5 minutes ago" stays true. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}
