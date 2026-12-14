import { ThemeToggle } from "@stellaros/ui/components/theme-toggle";
import { BotIcon, GlobeIcon, LandmarkIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const POINTS = [
  {
    Icon: GlobeIcon,
    title: "Get paid by clients abroad in minutes",
    body: "Send an invoice with a payment link. Clients pay in USDC, a digital US dollar, and you see it the moment it lands.",
  },
  {
    Icon: LandmarkIcon,
    title: "Hold dollars, not exchange-rate risk",
    body: "Your balance stays in USDC until you choose to withdraw. Only owners can move money out.",
  },
  {
    Icon: BotIcon,
    title: "Let the Invoice Agent do the chasing",
    body: "It drafts invoices and reminders for you to review. Nothing is sent without your approval.",
  },
] as const;

/**
 * Split layout for /login and /forgot-password: the form on the left, what StellarOS
 * does on the right. Below 1024 px the panels stack, form first.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-2">
      <div className="flex flex-col px-4 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between">
          <Link
            href="/"
            className="rounded-sm text-base font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            StellarOS
          </Link>
          <ThemeToggle />
        </header>
        <main
          id="main"
          className="flex flex-1 items-center justify-center py-10"
        >
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>

      <aside
        aria-label="About StellarOS"
        className="flex items-center border-t bg-muted px-4 py-10 sm:px-8 lg:border-t-0 lg:border-l lg:px-12"
      >
        <div className="mx-auto flex w-full max-w-md flex-col gap-8">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-primary">
              The operating system for small businesses
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-balance">
              Invoices, payments and bookkeeping in one calm place.
            </h2>
          </div>
          <ul className="flex flex-col gap-6">
            {POINTS.map(({ Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background text-primary">
                  <Icon className="size-4" aria-hidden />
                </div>
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
