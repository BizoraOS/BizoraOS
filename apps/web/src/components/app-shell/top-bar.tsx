"use client";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@stellaros/ui/components/breadcrumb";
import { Button } from "@stellaros/ui/components/button";
import { Separator } from "@stellaros/ui/components/separator";
import { SidebarTrigger } from "@stellaros/ui/components/sidebar";
import { ThemeToggle } from "@stellaros/ui/components/theme-toggle";
import { SparklesIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState } from "react";
import { AssistantPanel } from "./assistant-panel";
import { breadcrumbsFromPath } from "./breadcrumbs";
import { CommandMenu } from "./command-menu";
import { ASSISTANT_PANEL } from "./nav";
import { NetworkBadge } from "./network-badge";
import { NotificationsMenu } from "./notifications-menu";
import { UserMenu } from "./user-menu";

/**
 * Breadcrumbs on the left; search, Ask AI (once the assistant is live), the network
 * badge, notifications, theme and the account menu on the right.
 */
export function TopBar() {
  const pathname = usePathname();
  const crumbs = breadcrumbsFromPath(pathname);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const assistantLive = ASSISTANT_PANEL === "live";

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger className="-ml-1 size-9" />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-center"
      />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, index) => (
            <Fragment key={`${String(index)}-${crumb.label}`}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {crumb.href === null ? (
                  <BreadcrumbPage className="truncate">
                    {crumb.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={crumb.href}>{crumb.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <CommandMenu
          onAskAi={() => {
            setAssistantOpen(true);
          }}
        />
        {assistantLive && (
          <Button
            variant="outline"
            className="h-9 px-2 sm:px-3"
            aria-label="Ask AI"
            onClick={() => {
              setAssistantOpen(true);
            }}
          >
            <SparklesIcon />
            <span className="hidden md:inline">Ask AI</span>
          </Button>
        )}
        <NetworkBadge />
        <NotificationsMenu />
        {/* On phones the palette's Theme commands replace the toggle. */}
        <div className="hidden sm:block">
          <ThemeToggle />
        </div>
        <UserMenu />
      </div>
      {assistantLive && (
        <AssistantPanel open={assistantOpen} onOpenChange={setAssistantOpen} />
      )}
    </header>
  );
}
