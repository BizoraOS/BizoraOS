"use client";

import { paths } from "@stellaros/types";
import {
  collection,
  getCountFromServer,
  query,
  type Query,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import type { NavBadge } from "./nav";

/** The Firestore query each badge counts. Reads go through the security rules. */
const BADGE_QUERIES: Record<NavBadge, (businessId: string) => Query> = {
  overdueInvoices: (businessId) =>
    query(
      collection(db, paths.inBusiness(businessId, "invoices")),
      where("status", "==", "overdue"),
      where("deletedAt", "==", null),
    ),
  unmatchedPayments: (businessId) =>
    query(
      collection(db, paths.inBusiness(businessId, "payments")),
      where("matchStatus", "==", "unmatched"),
    ),
};

function isNavBadge(value: string): value is NavBadge {
  return Object.hasOwn(BADGE_QUERIES, value);
}

/**
 * Counts for the sidebar badges of the active business, fetched once per business
 * (and per navigation, via `refreshKey`). A failed count just shows no badge: the
 * sidebar must never break because a number couldn't load.
 */
export function useNavCounts(
  businessId: string | null,
  badges: readonly NavBadge[],
  refreshKey: string,
): Partial<Record<NavBadge, number>> {
  const [counts, setCounts] = useState<{
    businessId: string | null;
    values: Partial<Record<NavBadge, number>>;
  }>({ businessId: null, values: {} });
  const badgeKey = badges.join(",");

  useEffect(() => {
    if (businessId === null || badgeKey === "") return;
    let cancelled = false;
    void Promise.all(
      badgeKey
        .split(",")
        .filter(isNavBadge)
        .map(async (badge) => {
          try {
            const snapshot = await getCountFromServer(
              BADGE_QUERIES[badge](businessId),
            );
            return [badge, snapshot.data().count] as const;
          } catch {
            return null;
          }
        }),
    ).then((results) => {
      if (cancelled) return;
      setCounts({
        businessId,
        values: Object.fromEntries(results.filter((result) => result !== null)),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, badgeKey, refreshKey]);

  // Never show another business's numbers while the new ones load.
  return counts.businessId === businessId ? counts.values : {};
}
