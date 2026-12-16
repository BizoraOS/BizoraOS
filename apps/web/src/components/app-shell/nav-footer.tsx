"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@stellaros/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@stellaros/ui/components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@stellaros/ui/components/sidebar";
import { ChevronsUpDownIcon, CircleHelpIcon, LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { HELP_EMAIL } from "./nav";

/** Sidebar footer: Help (once HELP_EMAIL is set) and the user menu. */
export function NavFooter() {
  return (
    <SidebarMenu>
      {HELP_EMAIL !== null && (
        <SidebarMenuItem>
          <SidebarMenuButton asChild tooltip="Help">
            <a href={`mailto:${HELP_EMAIL}`}>
              <CircleHelpIcon aria-hidden />
              <span>Help</span>
            </a>
          </SidebarMenuButton>
        </SidebarMenuItem>
      )}
      <UserMenu />
    </SidebarMenu>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const { isMobile } = useSidebar();
  const router = useRouter();
  if (user === null) return null;
  const name = user.displayName ?? user.email ?? "Your account";

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            size="lg"
            tooltip={name}
            className="data-open:bg-sidebar-accent"
          >
            <Avatar className="size-8" aria-hidden>
              {user.photoURL !== null && (
                <AvatarImage src={user.photoURL} alt="" />
              )}
              <AvatarFallback>{initials(name)}</AvatarFallback>
            </Avatar>
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate font-medium">{name}</span>
              {user.email !== null && user.email !== name && (
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              )}
            </span>
            <ChevronsUpDownIcon className="ml-auto" aria-hidden />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          side={isMobile ? "top" : "right"}
          className="min-w-56"
        >
          <DropdownMenuLabel className="grid font-normal">
            <span className="truncate font-medium text-foreground">{name}</span>
            {user.email !== null && (
              <span className="truncate text-xs text-muted-foreground">
                {user.email}
              </span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              void signOut().then(() => {
                router.replace("/login");
              })
            }
          >
            <LogOutIcon aria-hidden />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

/** "Ada Obi" → "AO", "ada@studio.example" → "A". */
export function initials(name: string): string {
  const words = name.split(/[\s@]+/).filter((word) => word !== "");
  const letters =
    words.length > 1 && !name.includes("@")
      ? `${words[0]?.charAt(0) ?? ""}${words.at(-1)?.charAt(0) ?? ""}`
      : (words[0]?.charAt(0) ?? "?");
  return letters.toUpperCase();
}
