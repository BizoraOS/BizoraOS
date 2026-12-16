"use client";

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@stellaros/ui/components/sidebar";
import { CircleHelpIcon } from "lucide-react";
import { HELP_EMAIL } from "./nav";

/** Sidebar footer: Help, once HELP_EMAIL is set. The user menu is in the top bar. */
export function NavFooter() {
  if (HELP_EMAIL === null) return null;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild tooltip="Help">
          <a href={`mailto:${HELP_EMAIL}`}>
            <CircleHelpIcon aria-hidden />
            <span>Help</span>
          </a>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
