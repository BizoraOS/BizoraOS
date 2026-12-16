"use client";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@stellaros/ui/components/avatar";
import { Button } from "@stellaros/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@stellaros/ui/components/dropdown-menu";
import { LogOutIcon, SettingsIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { useRole } from "@/lib/business/require-role";
import { canOpen, hrefFor, PAGES } from "./nav";

/** Top bar avatar: profile and settings (once those pages exist) and sign out. */
export function UserMenu() {
  const { user, signOut } = useAuth();
  const { role } = useRole();
  const router = useRouter();
  if (user === null) return null;
  const name = user.displayName ?? user.email ?? "Your account";
  const showProfile = canOpen(PAGES.profile, role);
  const showSettings = canOpen(PAGES.settings, role);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 rounded-full"
          aria-label="Account menu"
        >
          <Avatar className="size-8" aria-hidden>
            {user.photoURL !== null && (
              <AvatarImage src={user.photoURL} alt="" />
            )}
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="grid font-normal">
          <span className="truncate font-medium text-foreground">{name}</span>
          {user.email !== null && user.email !== name && (
            <span className="truncate text-xs text-muted-foreground">
              {user.email}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {showProfile && (
          <DropdownMenuItem asChild>
            <Link href={hrefFor(PAGES.profile)}>
              <UserIcon aria-hidden />
              Profile
            </Link>
          </DropdownMenuItem>
        )}
        {showSettings && (
          <DropdownMenuItem asChild>
            <Link href={hrefFor(PAGES.settings)}>
              <SettingsIcon aria-hidden />
              Settings
            </Link>
          </DropdownMenuItem>
        )}
        {(showProfile || showSettings) && <DropdownMenuSeparator />}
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
