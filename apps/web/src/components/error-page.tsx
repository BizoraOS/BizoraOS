import { Button } from "@stellaros/ui/components/button";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Full-page error in the design-system style: status code, plain-language title and
 * what to do next (docs/design/ux.md, Microcopy). Used by the 404 and 403 pages.
 */
export function ErrorPage({
  code,
  icon: Icon,
  title,
  description,
  action = { href: "/dashboard", label: "Go to dashboard" },
  children,
}: {
  code: 403 | 404;
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  action?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-16 text-center"
    >
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-full border bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </div>
        <p className="text-sm font-medium text-muted-foreground tabular-nums">
          Error {code}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground text-balance">
          {description}
        </p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg" className="h-11">
            <Link href={action.href}>{action.label}</Link>
          </Button>
          {children}
        </div>
      </div>
    </main>
  );
}
