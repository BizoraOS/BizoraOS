import { NAV } from "./nav";

export interface Crumb {
  label: string;
  /** Null for the current page, and for segments without a page of their own. */
  href: string | null;
}

/** Labels for path segments that aren't nav items, e.g. /invoices/new. */
const SEGMENT_LABELS: Readonly<Record<string, string>> = {
  new: "New",
  edit: "Edit",
  settings: "Settings",
};

/**
 * Breadcrumbs for a dashboard path: "/invoices/abc/edit" gives Invoices / abc / Edit.
 * Only built nav pages are links, so a crumb never leads to a 404; unknown
 * segments (ids) are shown as they are.
 */
export function breadcrumbsFromPath(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter((segment) => segment !== "");
  return segments.map((segment, index) => {
    const href = `/${segments.slice(0, index + 1).join("/")}`;
    const item = NAV.flatMap((group) => group.items).find(
      (candidate) => candidate.href === href,
    );
    const isLast = index === segments.length - 1;
    return {
      label: item?.title ?? SEGMENT_LABELS[segment] ?? decodeSegment(segment),
      href: !isLast && item?.status === "live" ? href : null,
    };
  });
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
