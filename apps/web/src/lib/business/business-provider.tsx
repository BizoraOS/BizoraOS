"use client";

import type { Me, MembershipSummary } from "@stellaros/types";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getMe } from "@/lib/api/me";
import { useAuth } from "@/lib/auth/auth-provider";

interface BusinessState {
  /** "idle" while signed out or unverified: there is nothing to load. */
  status: "idle" | "loading" | "ready" | "error";
  me: Me | null;
  memberships: MembershipSummary[];
  /** The business the app is working in; null if the user has none. */
  activeBusiness: MembershipSummary | null;
  /** The business switcher calls this. Remembered per user in this browser. */
  switchBusiness: (businessId: string) => void;
  /** Reloads GET /v1/me, e.g. after creating a business. */
  refresh: () => Promise<Me>;
}

const BusinessContext = createContext<BusinessState | null>(null);

const storageKey = (uid: string) => `stellaros:active-business:${uid}`;

function readStored(uid: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(uid));
  } catch {
    return null;
  }
}

function writeStored(uid: string, businessId: string): void {
  try {
    window.localStorage.setItem(storageKey(uid), businessId);
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
}

/**
 * The signed-in user's businesses (GET /v1/me) and which one is active. API calls for
 * the active business pass `activeBusiness.businessId` as X-Business-Id.
 *
 * The active business is the one last picked in this browser, else the user's
 * defaultBusinessId, else the first membership.
 */
export function BusinessProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Unverified users can't use the app yet (/verify-email), so don't load for them.
  const uid = user?.emailVerified === true ? user.uid : null;
  // Keyed by uid, so another account's data is never shown after switching accounts.
  const [loaded, setLoaded] = useState<{
    uid: string;
    me: Me | null;
    chosenId: string | null;
  } | null>(null);

  const refresh = useCallback(async () => {
    if (uid === null) throw new Error("Not signed in");
    const me = await getMe();
    setLoaded({ uid, me, chosenId: readStored(uid) });
    return me;
  }, [uid]);

  useEffect(() => {
    if (uid === null) return;
    let cancelled = false;
    getMe()
      .then((me) => {
        if (!cancelled) setLoaded({ uid, me, chosenId: readStored(uid) });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ uid, me: null, chosenId: null });
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const value = useMemo<BusinessState>(() => {
    const current = loaded !== null && loaded.uid === uid ? loaded : null;
    const me = current?.me ?? null;
    const memberships = me?.memberships ?? [];
    const byId = (id: string | null | undefined) =>
      memberships.find((membership) => membership.businessId === id);
    return {
      status:
        uid === null
          ? "idle"
          : current === null
            ? "loading"
            : me === null
              ? "error"
              : "ready",
      me,
      memberships,
      activeBusiness:
        byId(current?.chosenId) ??
        byId(me?.user.defaultBusinessId) ??
        memberships[0] ??
        null,
      // Unknown ids are kept but ignored above, so a business created a moment ago
      // becomes active as soon as refresh() returns it.
      switchBusiness: (businessId) => {
        if (uid === null) return;
        writeStored(uid, businessId);
        setLoaded((previous) =>
          previous?.uid === uid
            ? { ...previous, chosenId: businessId }
            : previous,
        );
      },
      refresh,
    };
  }, [loaded, uid, refresh]);

  return <BusinessContext value={value}>{children}</BusinessContext>;
}

/** The business switcher hook. Must be used inside <BusinessProvider>. */
export function useBusiness(): BusinessState {
  const state = useContext(BusinessContext);
  if (state === null) {
    throw new Error("useBusiness() must be used inside <BusinessProvider>");
  }
  return state;
}
