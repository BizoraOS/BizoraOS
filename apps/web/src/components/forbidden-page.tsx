import { ShieldAlertIcon } from "lucide-react";
import { ErrorPage } from "./error-page";

/**
 * 403: shown in place of a page the user's role doesn't allow (RequireRole with
 * `page`). Copy from docs/design/ux.md (Common states: Forbidden).
 */
export function ForbiddenPage() {
  return (
    <ErrorPage
      code={403}
      icon={ShieldAlertIcon}
      title="You don't have access to this page"
      description="Ask an owner or admin of this business if you need it."
    />
  );
}
