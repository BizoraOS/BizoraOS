import { PageSkeleton } from "@stellaros/ui/components/loading-state";

/**
 * Shown inside the app shell while a dashboard page loads. It fades in after
 * 200 ms so fast navigations don't flash a skeleton (docs/design/ux.md, Loading).
 */
export default function DashboardLoading() {
  return (
    <PageSkeleton className="animate-in fade-in-0 [animation-delay:200ms] [animation-duration:150ms] [animation-fill-mode:both]" />
  );
}
