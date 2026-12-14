"use client";

import { paths } from "@stellaros/types";
import {
  onIdTokenChanged,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { auth, db } from "@/lib/firebase";
import { setSessionHint } from "./session-hint";

interface AuthState {
  /** The Firebase user, or null when signed out. */
  user: User | null;
  /** True until Firebase has restored (or ruled out) a session on page load. */
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Tracks the signed-in Firebase user with onIdTokenChanged, which also fires when the
 * ID token refreshes, and keeps the proxy's session-hint cookie in step. When the API
 * changes the user's roles it bumps users/{uid}.claimsVersion; this provider then
 * refreshes the ID token so the new custom claims reach Firestore rules and the API.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      onIdTokenChanged(auth, (next) => {
        setUser(next);
        setLoading(false);
        setSessionHint(next !== null);
      }),
    [],
  );

  useEffect(() => {
    if (user === null) return;
    let seenVersion: number | undefined;
    return onSnapshot(
      doc(db, paths.user(user.uid)),
      (snapshot) => {
        const version: unknown = snapshot.get("claimsVersion");
        if (typeof version !== "number") return;
        if (seenVersion !== undefined && version !== seenVersion) {
          void user.getIdToken(true);
        }
        seenVersion = version;
      },
      // Before GET /v1/me creates users/{uid} there is nothing to watch.
      () => undefined,
    );
  }, [user]);

  const value = useMemo<AuthState>(
    () => ({ user, loading, signOut: () => firebaseSignOut(auth) }),
    [user, loading],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (state === null) {
    throw new Error("useAuth() must be used inside <AuthProvider>");
  }
  return state;
}
