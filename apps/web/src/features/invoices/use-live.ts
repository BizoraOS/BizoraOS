"use client";

import { paths } from "@stellaros/types";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";

const FALLBACK_POLL_MS = 5_000;

/**
 * A number that goes up whenever the business's invoices change in Firestore (ADR 0006:
 * the web reads live under security rules). Pages reload through the API when it
 * changes, so the API stays the one place documents are validated and shaped. If the
 * listener is refused (e.g. custom claims not refreshed yet), it falls back to polling.
 */
export function useInvoicesVersion(
  businessId: string,
  invoiceId?: string,
): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const bump = () => {
      setVersion((current) => current + 1);
    };
    const fallback = () => {
      timer ??= setInterval(bump, FALLBACK_POLL_MS);
    };
    const invoices = paths.inBusiness(businessId, "invoices");
    const unsubscribe =
      invoiceId === undefined
        ? onSnapshot(
            query(
              collection(db, invoices),
              where("deletedAt", "==", null),
              orderBy("createdAt", "desc"),
              limit(100),
            ),
            bump,
            fallback,
          )
        : onSnapshot(doc(db, `${invoices}/${invoiceId}`), bump, fallback);
    return () => {
      unsubscribe();
      if (timer !== null) clearInterval(timer);
    };
  }, [businessId, invoiceId]);

  return version;
}
