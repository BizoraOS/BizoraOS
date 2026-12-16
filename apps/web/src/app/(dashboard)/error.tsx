"use client";

import { Button } from "@stellaros/ui/components/button";
import { CircleAlertIcon } from "lucide-react";
import { useEffect } from "react";

/**
 * Error boundary for dashboard pages. It renders inside the app shell (error.tsx
 * doesn't wrap the layout beside it), so the sidebar and top bar stay usable.
 * Copy from docs/design/ux.md (Common states: Error).
 */
export default function DashboardError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  // Server errors carry a digest that matches the server logs; client errors don't.
  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger-subtle p-4 text-danger-subtle-foreground sm:flex-row sm:items-center"
    >
      <CircleAlertIcon className="size-5 shrink-0" aria-hidden />
      <div className="flex-1 space-y-1 text-sm">
        <p className="font-medium">We couldn&apos;t load this page.</p>
        <p>
          Check your connection and try again.
          {digest !== null && <> (Reference: {digest})</>}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-11 sm:h-9"
        onClick={() => {
          retry();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
