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
  isActive,
  NAV,
  type NavGroup,
  type NavItem,
  visibleNav,
} from "./nav";

// nav-footer.tsx is a client module; only its pure helper is under test here.
vi.mock("next/navigation", () => ({}));
vi.mock("@/lib/auth/auth-provider", () => ({}));
const { initials } = await import("./nav-footer");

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
