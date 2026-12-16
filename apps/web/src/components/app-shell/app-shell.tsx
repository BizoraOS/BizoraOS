"use client";

import {
  SidebarInset,
  SidebarProvider,
} from "@stellaros/ui/components/sidebar";
import { type ReactNode, useState } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { AppSidebar } from "./app-sidebar";
import { TopBar } from "./top-bar";

const storageKey = (uid: string) => `stellaros:sidebar-open:${uid}`;

function readStored(uid: string): boolean | null {
  try {
    const value = window.localStorage.getItem(storageKey(uid));
    return value === null ? null : value === "true";
  } catch {
    return null;
  }
}

function writeStored(uid: string, open: boolean): void {
  try {
    window.localStorage.setItem(storageKey(uid), String(open));
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
}

/**
 * The signed-in app frame: sidebar, top bar and a scrolling content column capped
 * at 1200 px (docs/design/ux.md, App shell). Whether the sidebar is collapsed is
 * remembered per user in this browser.
 *
 * Goes inside RequireBusiness, which renders it only on the client once a user is
 * signed in, so reading localStorage during the first render can't cause a
 * hydration mismatch.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user === null) return null;
  // Keyed so another account starts from its own saved state.
  return (
    <Shell key={user.uid} uid={user.uid}>
      {children}
    </Shell>
  );
}

function Shell({ uid, children }: { uid: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => readStored(uid) ?? true);

  return (
    <SidebarProvider
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        writeStored(uid, next);
      }}
      className="h-svh overflow-hidden"
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-3 focus:ring-ring/50"
      >
        Skip to content
      </a>
      <AppSidebar />
      <SidebarInset className="min-w-0 overflow-hidden">
        <TopBar />
        <div
          id="main"
          tabIndex={-1}
          className="flex-1 overflow-y-auto outline-none"
        >
          <div className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
