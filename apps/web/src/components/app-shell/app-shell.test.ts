import {
  FileTextIcon,
  LayoutDashboardIcon,
  SettingsIcon,
  WalletIcon,
} from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { breadcrumbsFromPath } from "./breadcrumbs";
import {
  badgesFor,
  canOpen,
  hrefFor,
  isActive,
  isLivePath,
  NAV,
  type NavGroup,
  type NavItem,
  PAGES,
  visibleNav,
} from "./nav";
import { relativeTime } from "./relative-time";

// user-menu.tsx is a client module; only its pure helper is under test here.
vi.mock("next/navigation", () => ({}));
vi.mock("@/lib/auth/auth-provider", () => ({}));
vi.mock("@/lib/business/require-role", () => ({}));
const { initials } = await import("./user-menu");

const dashboard: NavItem = {
  title: "Dashboard",
  href: "/dashboard",
  icon: LayoutDashboardIcon,
  status: "live",
};
const invoices: NavItem = {
  title: "Invoices",
  href: "/invoices",
  icon: FileTextIcon,
  status: "live",
  badge: "overdueInvoices",
};
const wallet: NavItem = {
  title: "Wallet",
  href: "/wallet",
  icon: WalletIcon,
  status: "live",
  minimum: "admin",
};
const settings: NavItem = {
  title: "Settings",
  href: "/settings/profile",
  icon: SettingsIcon,
  status: "live",
  matchPrefix: "/settings",
};
const FIXTURE: readonly NavGroup[] = [
  { label: "Overview", items: [dashboard, { ...invoices, status: "mvp" }] },
  { label: "Sales", items: [invoices] },
  { label: "Operations", items: [{ ...wallet, status: "post-mvp" }] },
  { label: "Finance", items: [wallet] },
  { items: [settings] },
];

const titles = (groups: readonly NavGroup[]) =>
  groups.flatMap((group) => group.items.map((item) => item.title));

describe("visibleNav", () => {
  it("shows only live items and drops groups left empty", () => {
    const groups = visibleNav("owner", FIXTURE);
    expect(titles(groups)).toEqual([
      "Dashboard",
      "Invoices",
      "Wallet",
      "Settings",
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "Overview",
      "Sales",
      "Finance",
      undefined,
    ]);
  });

  it("hides items above the role, and everything gated while the role is unknown", () => {
    expect(titles(visibleNav("admin", FIXTURE))).toContain("Wallet");
    expect(titles(visibleNav("member", FIXTURE))).not.toContain("Wallet");
    expect(titles(visibleNav(null, FIXTURE))).toEqual(
      titles(visibleNav("member", FIXTURE)),
    );
  });

  it("never lists a page that isn't live in the real config", () => {
    for (const group of visibleNav("owner")) {
      for (const item of group.items) expect(item.status).toBe("live");
    }
    expect(titles(visibleNav("owner"))).toContain("Dashboard");
  });

  it("uses unique hrefs in the real config", () => {
    const hrefs = NAV.flatMap((group) => group.items.map((item) => item.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("isActive", () => {
  it("matches the page and pages below it, not lookalikes", () => {
    expect(isActive(dashboard, "/dashboard")).toBe(true);
    expect(isActive(dashboard, "/dashboard/x")).toBe(true);
    expect(isActive(dashboard, "/dashboards")).toBe(false);
  });

  it("uses matchPrefix for sections whose link is a sub-page", () => {
    expect(isActive(settings, "/settings/team")).toBe(true);
    expect(isActive(settings, "/settings")).toBe(true);
    expect(isActive(settings, "/settingsx")).toBe(false);
  });
});

describe("badgesFor", () => {
  it("asks only for badges of visible items, once each", () => {
    expect(badgesFor(visibleNav("owner", FIXTURE))).toEqual([
      "overdueInvoices",
    ]);
    expect(badgesFor([{ items: [invoices, invoices] }])).toEqual([
      "overdueInvoices",
    ]);
    expect(badgesFor([{ items: [dashboard] }])).toEqual([]);
  });
});

describe("breadcrumbsFromPath", () => {
  it("names nav pages and leaves the current page unlinked", () => {
    expect(breadcrumbsFromPath("/dashboard")).toEqual([
      { label: "Dashboard", href: null },
    ]);
  });

  it("labels known segments and shows ids as they are", () => {
    expect(breadcrumbsFromPath("/invoices/inv%20042/edit")).toEqual([
      { label: "Invoices", href: null },
      { label: "inv 042", href: null },
      { label: "Edit", href: null },
    ]);
  });

  it("links only to live pages", () => {
    expect(breadcrumbsFromPath("/dashboard/anything")[0]).toEqual({
      label: "Dashboard",
      href: "/dashboard",
    });
    expect(breadcrumbsFromPath("/settings/team")[0]).toEqual({
      label: "Settings",
      href: null,
    });
  });

  it("ignores trailing slashes and keeps malformed escapes", () => {
    expect(breadcrumbsFromPath("/dashboard/")).toHaveLength(1);
    expect(breadcrumbsFromPath("/x/%E0%A4%A")[1]?.label).toBe("%E0%A4%A");
  });
});

describe("initials", () => {
  it("takes first and last initials of a name, or the first letter of an email", () => {
    expect(initials("Adaeze Okafor")).toBe("AO");
    expect(initials("Ada Chioma Obi")).toBe("AO");
    expect(initials("ada@studio.example")).toBe("A");
    expect(initials("")).toBe("?");
  });
});

describe("pages", () => {
  it("fills path params, escaping them", () => {
    expect(hrefFor(PAGES.invoice, { id: "a/b c" })).toBe("/invoices/a%2Fb%20c");
    expect(hrefFor(PAGES.newInvoice)).toBe("/invoices/new");
  });

  it("opens only live pages the role allows", () => {
    const settings = { path: "/settings/business", status: "live" } as const;
    expect(canOpen({ ...settings, minimum: "admin" }, "admin")).toBe(true);
    expect(canOpen({ ...settings, minimum: "admin" }, "member")).toBe(false);
    expect(canOpen({ ...settings, minimum: "admin" }, null)).toBe(false);
    expect(canOpen({ ...settings, status: "mvp" }, "owner")).toBe(false);
  });

  it("knows which links can't 404", () => {
    expect(isLivePath("/dashboard")).toBe(true);
    expect(isLivePath("/onboarding?new=1")).toBe(true);
    // Not built yet.
    expect(isLivePath("/invoices/abc")).toBe(false);
    expect(isLivePath("/notifications")).toBe(false);
    // Unknown, or only a prefix of a live page.
    expect(isLivePath("/dashboard/extra")).toBe(false);
    expect(isLivePath("/nowhere")).toBe(false);
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

  it("reads naturally from seconds to a week", () => {
    expect(relativeTime(ago(20), now)).toBe("just now");
    expect(relativeTime(ago(5 * 60), now)).toBe("5 minutes ago");
    expect(relativeTime(ago(3 * 3600), now)).toBe("3 hours ago");
    expect(relativeTime(ago(86_400), now)).toBe("yesterday");
    expect(relativeTime(ago(3 * 86_400), now)).toBe("3 days ago");
  });

  it("shows a date past a week", () => {
    expect(relativeTime(ago(10 * 86_400), now)).toBe("Dec 6, 2026");
  });
});
