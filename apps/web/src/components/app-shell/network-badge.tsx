"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@stellaros/ui/components/tooltip";
import { FlaskConicalIcon } from "lucide-react";
import { env } from "@/lib/env";

/**
 * "Test mode" off mainnet. The UI never says "testnet" (docs/design/ux.md, Microcopy).
 * Nothing shows on mainnet.
 */
export function NetworkBadge() {
  if (env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet") return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          // Focusable so keyboard users can read the tooltip too.
          tabIndex={0}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-warning/40 bg-warning-subtle px-2.5 text-xs font-medium text-warning-subtle-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <FlaskConicalIcon className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Test mode</span>
          <span className="sr-only sm:hidden">Test mode</span>
          <span className="sr-only">
            : payments use test USDC with no real value.
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Payments use test USDC with no real value.
      </TooltipContent>
    </Tooltip>
  );
}
