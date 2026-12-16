import { type Role, roleAtLeast } from "@stellaros/types";
import {
  BookOpenIcon,
  BotIcon,
  ChartColumnIcon,
  CreditCardIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  PackageIcon,
  SettingsIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";

/**
 * - `live`: the page exists; the item is shown.
 * - `mvp` / `post-mvp`: not built yet; the item is hidden. Nothing on the demo path
 *   may link to a 404 or a "coming soon" (AGENTS.md, Hackathon scope), so a page
 *   flips its item to `live` in the commit that adds it.
 */
export type NavStatus = "live" | "mvp" | "post-mvp";

/** Counts shown as a badge on an item; see useNavCounts(). */
export type NavBadge = "overdueInvoices" | "unmatchedPayments";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  status: NavStatus;
  /** Hidden (not just disabled) below this role. Default: every member. */
  minimum?: Role;
  /** Active for every path under this prefix. Default: `href`. */
  matchPrefix?: string;
  badge?: NavBadge;
}

export interface NavGroup {
  /** Shown above the items; omit for an unlabelled group. */
  label?: string;
  items: readonly NavItem[];
}

/**
 * The sidebar. Adding a page is one line: add (or flip to `live`) its item here.
 * Roles follow the sitemap in docs/design/ux.md. One item per line, so leave
 * Prettier out of it.
 */
// prettier-ignore
export const NAV: readonly NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboardIcon, status: "live" },
      { title: "AI Assistant", href: "/agent", icon: BotIcon, status: "mvp" },
    ],
  },
  {
    label: "Sales",
    items: [
      { title: "Customers", href: "/customers", icon: UsersIcon, status: "mvp" },
      { title: "Invoices", href: "/invoices", icon: FileTextIcon, status: "mvp", badge: "overdueInvoices" },
      { title: "Payments", href: "/payments", icon: CreditCardIcon, status: "mvp", minimum: "admin", badge: "unmatchedPayments" },
    ],
  },
  {
    label: "Operations",
    items: [
      { title: "Inventory", href: "/inventory", icon: PackageIcon, status: "post-mvp" },
    ],
  },
  {
    label: "Finance",
    items: [
      { title: "Wallet", href: "/wallet", icon: WalletIcon, status: "mvp", minimum: "admin" },
      { title: "Bookkeeping", href: "/ledger", icon: BookOpenIcon, status: "post-mvp", minimum: "admin" },
      { title: "Reports", href: "/reports", icon: ChartColumnIcon, status: "post-mvp", minimum: "admin" },
    ],
  },
  {
    items: [
      { title: "Settings", href: "/settings/profile", icon: SettingsIcon, status: "mvp", matchPrefix: "/settings" },
    ],
  },
];

/**
 * The address the sidebar's Help link emails. The footer shows Help only once this is
 * set, so a build without an address never has a dead link.
 */
export const HELP_EMAIL: string | null = null;

/** The live groups and items this role can see, without empty groups. */
export function visibleNav(
  role: Role | null,
  nav: readonly NavGroup[] = NAV,
): NavGroup[] {
  return nav
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.status === "live" &&
          (item.minimum === undefined ||
            (role !== null && roleAtLeast(role, item.minimum))),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

/** True if `pathname` is the item's page or one below it. */
export function isActive(item: NavItem, pathname: string): boolean {
  const prefix = item.matchPrefix ?? item.href;
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The badges the visible items ask for, so hidden items never trigger a query. */
export function badgesFor(groups: readonly NavGroup[]): NavBadge[] {
  return [
    ...new Set(
      groups.flatMap((group) =>
        group.items.flatMap((item) =>
          item.badge === undefined ? [] : [item.badge],
        ),
      ),
    ),
  ];
}
