import type { BusinessGoal, BusinessResource } from "@stellaros/types";
import { Badge } from "@stellaros/ui/components/badge";
import { Button } from "@stellaros/ui/components/button";
import {
  ArrowRightIcon,
  BoxesIcon,
  CheckIcon,
  FileTextIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

interface NextStep {
  key: string;
  title: string;
  body: string;
  href: string | null;
  Icon: typeof FileTextIcon;
  /** Shown first when the owner picked this goal. */
  goal: BusinessGoal | null;
}

const NEXT_STEPS: readonly NextStep[] = [
  {
    key: "invoice",
    title: "Create your first invoice",
    body: "Add a customer, your line items and a due date.",
    href: "/invoices/new",
    Icon: FileTextIcon,
    goal: "invoicing",
  },
  {
    key: "wallet",
    title: "Set up your USDC wallet",
    body: "Let clients pay you in digital dollars. Coming next.",
    href: null,
    Icon: WalletIcon,
    goal: "payments",
  },
  {
    key: "team",
    title: "Invite your team",
    body: "Add an accountant or teammates with the right access.",
    href: "/settings/team",
    Icon: UsersIcon,
    goal: null,
  },
  {
    key: "inventory",
    title: "Track your inventory",
    body: "Stock levels and reorder points. Coming soon.",
    href: null,
    Icon: BoxesIcon,
    goal: "inventory",
  },
];

/** The owner's next steps, their goals first; no team invite for a team of one. */
export function nextSteps(business: BusinessResource): NextStep[] {
  return NEXT_STEPS.filter(
    (step) => step.key !== "team" || business.teamSize !== "just_me",
  )
    .filter(
      (step) =>
        step.key !== "inventory" || business.goals.includes("inventory"),
    )
    .map((step, index) => ({ step, index }))
    .sort((a, b) => {
      const rank = (step: NextStep) =>
        step.goal !== null && business.goals.includes(step.goal) ? 0 : 1;
      return rank(a.step) - rank(b.step) || a.index - b.index;
    })
    .map(({ step }) => step);
}

/** Step 4. Onboarding is saved as done before this shows. */
export function DoneStep({ business }: { business: BusinessResource }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div className="flex size-11 items-center justify-center rounded-full bg-success-subtle text-success-subtle-foreground">
        <CheckIcon className="size-5" aria-hidden />
      </div>
      <div className="flex flex-col gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none"
        >
          {business.name} is ready
        </h1>
        <p className="text-sm text-muted-foreground">
          Here&apos;s what to do next. Everything is also on your dashboard.
        </p>
      </div>

      <ol className="flex flex-col divide-y rounded-xl border">
        {nextSteps(business).map(({ key, title, body, href, Icon }) => (
          <li key={key} className="flex items-center gap-4 p-4">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background text-primary">
              <Icon className="size-4" aria-hidden />
            </div>
            <div className="flex flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{body}</p>
            </div>
            {href === null ? (
              <Badge variant="secondary">Soon</Badge>
            ) : (
              <Button asChild variant="ghost" size="icon" aria-label={title}>
                <Link href={href}>
                  <ArrowRightIcon />
                </Link>
              </Button>
            )}
          </li>
        ))}
      </ol>

      <Button asChild size="lg" className="h-11 sm:self-end sm:min-w-40">
        <Link href="/dashboard">Go to dashboard</Link>
      </Button>
    </div>
  );
}
