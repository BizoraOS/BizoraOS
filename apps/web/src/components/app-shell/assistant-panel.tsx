"use client";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@stellaros/ui/components/sheet";

/**
 * The AI Assistant, in a right-side Sheet from any page (docs/design/ux.md, Invoice
 * Agent). Only rendered once ASSISTANT_PANEL in nav.ts is "live": the assistant's
 * conversation UI goes in the body when it is built.
 */
export function AssistantPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>AI Assistant</SheetTitle>
          <SheetDescription>
            It prepares drafts for you to check. Nothing is sent without your
            approval.
          </SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  );
}
