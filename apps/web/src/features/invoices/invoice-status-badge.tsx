import type { InvoiceStatus } from "@stellaros/types";
import { StatusBadge } from "@stellaros/ui/components/status-badge";

/** Invoice status -> badge, per docs/design/design-system.md (StatusBadge mapping). */
export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  switch (status) {
    case "draft":
      return <StatusBadge status="draft" />;
    case "sent":
      return <StatusBadge status="pending" label="Sent" />;
    case "partially_paid":
      return <StatusBadge status="pending" label="Partially paid" />;
    case "paid":
      return <StatusBadge status="paid" />;
    case "overdue":
      return <StatusBadge status="overdue" />;
    case "void":
      return <StatusBadge status="draft" label="Void" />;
  }
}
