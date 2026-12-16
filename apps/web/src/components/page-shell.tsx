import { PageHeader } from "@stellaros/ui/components/page-header";
import type { ReactNode } from "react";

/**
 * The body of every dashboard page: PageHeader, the content, and an optional
 * right-side panel (e.g. the invoice detail's Payment and Activity cards). The panel
 * sits beside the content from 1024 px and drops below it on smaller screens.
 */
export function PageShell({
  title,
  description,
  actions,
  aside,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons on the right of the header; the primary action goes last. */
  actions?: ReactNode;
  /** The right-side panel. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <PageHeader title={title} description={description} actions={actions} />
      <div
        className={
          aside === undefined
            ? undefined
            : "grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
        }
      >
        <div className="min-w-0">{children}</div>
        {aside !== undefined && (
          <aside className="space-y-4 lg:sticky lg:top-0">{aside}</aside>
        )}
      </div>
    </div>
  );
}
