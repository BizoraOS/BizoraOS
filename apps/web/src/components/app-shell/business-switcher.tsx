"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@stellaros/ui/components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@stellaros/ui/components/sidebar";
import { ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useBusiness } from "@/lib/business/business-provider";

export const ROLE_LABELS = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
} as const;

/** Sidebar header: the active business, and a menu to switch or create one. */
export function BusinessSwitcher() {
  const { activeBusiness, memberships, switchBusiness } = useBusiness();
  const { isMobile, setOpenMobile } = useSidebar();
  if (activeBusiness === null) return null;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={activeBusiness.name}
              className="data-open:bg-sidebar-accent"
            >
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
              >
                {activeBusiness.name.charAt(0).toUpperCase()}
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate font-medium">
                  {activeBusiness.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {ROLE_LABELS[activeBusiness.role]}
                </span>
              </span>
              <ChevronsUpDownIcon className="ml-auto" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side={isMobile ? "bottom" : "right"}
            className="min-w-56"
          >
            <DropdownMenuLabel>Businesses</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={activeBusiness.businessId}
              onValueChange={(businessId) => {
                switchBusiness(businessId);
                setOpenMobile(false);
              }}
            >
              {memberships.map((membership) => (
                <DropdownMenuRadioItem
                  key={membership.businessId}
                  value={membership.businessId}
                >
                  <span className="truncate">{membership.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/onboarding?new=1">
                <PlusIcon aria-hidden />
                Create business
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
