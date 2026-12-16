"use client";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@stellaros/ui/components/sidebar";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBusiness } from "@/lib/business/business-provider";
import { useRole } from "@/lib/business/require-role";
import { BusinessSwitcher } from "./business-switcher";
import { badgesFor, isActive, type NavBadge, visibleNav } from "./nav";
import { NavFooter } from "./nav-footer";
import { useNavCounts } from "./use-nav-counts";

/** What a badge's number means, for screen readers and the collapsed tooltip. */
const BADGE_LABELS: Record<NavBadge, string> = {
  overdueInvoices: "overdue",
  unmatchedPayments: "unmatched",
};

/**
 * The app sidebar: 240 px, collapsible to icons on desktop (with tooltips), a Sheet
 * on mobile (opened from the top bar). Driven by NAV in ./nav.ts: only live pages
 * the role can use are listed.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const { role } = useRole();
  const { activeBusiness } = useBusiness();
  const { setOpenMobile } = useSidebar();
  const groups = visibleNav(role);
  const counts = useNavCounts(
    activeBusiness?.businessId ?? null,
    badgesFor(groups),
    pathname,
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <BusinessSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Main">
          {groups.map((group, index) => (
            <SidebarGroup key={group.label ?? index}>
              {group.label !== undefined && (
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              )}
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = isActive(item, pathname);
                  const count =
                    item.badge === undefined ? undefined : counts[item.badge];
                  const badge =
                    item.badge !== undefined && count !== undefined && count > 0
                      ? `${String(count)} ${BADGE_LABELS[item.badge]}`
                      : null;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={
                          badge === null
                            ? item.title
                            : `${item.title} · ${badge}`
                        }
                      >
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          onClick={() => {
                            setOpenMobile(false);
                          }}
                        >
                          <item.icon aria-hidden />
                          <span>{item.title}</span>
                          {badge !== null && (
                            <span className="sr-only">, {badge}</span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                      {badge !== null && (
                        <SidebarMenuBadge aria-hidden>
                          {String(count)}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <NavFooter />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
