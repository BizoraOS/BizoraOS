"use client";

import {
  type ComparedMoney,
  type DashboardSectionError,
  type DashboardSummary,
  isSectionError,
  type Money,
} from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import { StatCard } from "@stellaros/ui/components/stat-card";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  BotIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  FilePlusIcon,
  HandCoinsIcon,
  InboxIcon,
  type LucideIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { relativeTime } from "@/components/app-shell/relative-time";
import {
  canOpen,
  hrefFor,
  isLivePath,
  type Page,
  PAGES,
} from "@/components/app-shell/nav";
import { PageShell } from "@/components/page-shell";
import { useAuth } from "@/lib/auth/auth-provider";
import { getDashboardSummary } from "@/lib/api/dashboard";
import { apiErrorMessage } from "@/lib/api/error-message";
import { useBusiness } from "@/lib/business/business-provider";
import { useRole } from "@/lib/business/require-role";
import { amountIn, percentChange } from "./summary-math";

const CHANGE_LABEL = "vs last month";

const QUICK_ACTIONS: readonly {
  label: string;
  icon: LucideIcon;
  page: Page;
  query?: string;
}[] = [
  { label: "New invoice", icon: FilePlusIcon, page: PAGES.newInvoice },
  {
    label: "Add customer",
    icon: UserPlusIcon,
    page: PAGES.addCustomer,
    query: "?new=1",
  },
  {
    label: "Request payment",
    icon: HandCoinsIcon,
    page: PAGES.requestPayment,
    query: "?request=1",
  },
];

/**
 * The dashboard home (docs/design/ux.md, Dashboard): stat cards, "Needs your
 * attention" and quick actions, from GET /v1/dashboard/summary. Every widget has its
 * own loading and error state, so one failure never blanks the page.
 */
export function DashboardHome() {
  const { user } = useAuth();
  const { activeBusiness } = useBusiness();
  const { role, atLeast } = useRole();
  const businessId = activeBusiness?.businessId ?? null;

  const query = useQuery({
    // Role and user too: the API leaves money widgets out for members.
    queryKey: ["dashboard-summary", businessId, role, user?.uid],
    queryFn: ({ signal }) => {
      if (businessId === null) throw new Error("No active business");
      return getDashboardSummary(businessId, signal);
    },
    enabled: businessId !== null,
    // The API caches for 60 s; asking sooner returns the same figures.
    staleTime: 60_000,
  });

  const retry = () => void query.refetch();
  const failed = query.isError
    ? apiErrorMessage(query.error, "We couldn't load this.")
    : null;
  const data = query.data;
  const showMoney = atLeast("admin");
  const actions = QUICK_ACTIONS.filter((action) => canOpen(action.page, role));

  return (
    <PageShell
      title="Dashboard"
      description="What's owed, what's paid and what needs you."
      actions={
        actions.length > 0
          ? actions.map((action, index) => (
              <Button
                key={action.label}
                asChild
                variant={index === 0 ? "default" : "outline"}
                className="h-11 sm:h-9"
              >
                <Link href={`${hrefFor(action.page)}${action.query ?? ""}`}>
                  <action.icon aria-hidden />
                  {action.label}
                </Link>
              </Button>
            ))
          : undefined
      }
    >
      <div className="space-y-6">
        <section
          aria-label="Key figures"
          className={
            showMoney
              ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
              : "grid gap-4 sm:grid-cols-2"
          }
        >
          {showMoney && (
            <Widget
              title="Revenue this month"
              loading={query.isPending}
              failed={failed}
              section={data?.revenue}
              retry={retry}
              render={(revenue) => (
                <MoneyCard
                  label="Revenue this month"
                  figure={revenue}
                  currency={data?.currency ?? ""}
                />
              )}
            />
          )}
          <Widget
            title="Outstanding"
            loading={query.isPending}
            failed={failed}
            section={data?.outstanding}
            retry={retry}
            render={(outstanding) => (
              <MoneyCard
                label="Outstanding"
                figure={outstanding.amount}
                currency={data?.currency ?? ""}
                count={outstanding.count.current}
                noun="invoice"
              />
            )}
          />
          <Widget
            title="Overdue"
            loading={query.isPending}
            failed={failed}
            section={data?.overdue}
            retry={retry}
            render={(overdue) => (
              <MoneyCard
                label="Overdue"
                figure={overdue.amount}
                currency={data?.currency ?? ""}
                count={overdue.count.current}
                noun="invoice"
                riseIsBad
              />
            )}
          />
          {showMoney && (
            <Widget
              title="USDC wallet balance"
              loading={query.isPending}
              failed={failed}
              section={data?.balance}
              retry={retry}
              render={(balance) => (
                <MoneyCard
                  label="USDC wallet balance"
                  figure={balance}
                  currency="USDC"
                />
              )}
            />
          )}
        </section>

        <Attention
          showMoney={showMoney}
          data={data}
          loading={query.isPending}
          failed={failed}
          retry={retry}
        />
      </div>
    </PageShell>
  );
}

// ---------------------------------------------------------------------------
// Stat cards
// ---------------------------------------------------------------------------

function MoneyCard({
  label,
  figure,
  currency,
  count,
  noun,
  riseIsBad = false,
}: {
  label: string;
  figure: ComparedMoney;
  currency: string;
  count?: number;
  noun?: string;
  riseIsBad?: boolean;
}) {
  const current = amountIn(figure.current, currency);
  const percent = percentChange(current, amountIn(figure.previous, currency));
  const others = figure.current.filter((money) => money.currency !== currency);
  return (
    <StatCard
      label={label}
      value={
        <span className="flex flex-wrap items-baseline gap-x-2">
          <MoneyDisplay money={current} />
          {count !== undefined && noun !== undefined && (
            <span className="text-sm font-normal text-muted-foreground">
              {count} {count === 1 ? noun : `${noun}s`}
            </span>
          )}
          {others.length > 0 && (
            <span className="text-sm font-normal text-muted-foreground">
              + {others.length} more{" "}
              {others.length === 1 ? "currency" : "currencies"}
            </span>
          )}
        </span>
      }
      change={
        percent === null
          ? undefined
          : { percent, label: CHANGE_LABEL, positiveIsGood: !riseIsBad }
      }
    />
  );
}

/**
 * One widget's states: skeleton while loading, an inline error with Try again when
 * the request or just this section failed, otherwise the content. A widget the API
 * omitted (not allowed for the role) renders nothing.
 */
function Widget<S>({
  title,
  loading,
  failed,
  section,
  retry,
  render,
  skeleton = <StatSkeleton />,
}: {
  title: string;
  loading: boolean;
  failed: string | null;
  section: S | undefined;
  retry: () => void;
  render: (value: NonNullable<Exclude<S, DashboardSectionError>>) => ReactNode;
  skeleton?: ReactNode;
}) {
  if (loading) return skeleton;
  if (failed !== null) {
    return <WidgetError title={title} message={failed} retry={retry} />;
  }
  if (loaded(section)) return render(section);
  // Omitted by the API: not for this role.
  if (section === undefined) return null;
  return (
    <WidgetError
      title={title}
      message={
        isSectionError(section)
          ? section.error.message
          : "We couldn't load this."
      }
      retry={retry}
    />
  );
}

/** Narrows a dashboard section to its data: present, and not an error. */
function loaded<S>(
  section: S | undefined,
): section is NonNullable<Exclude<S, DashboardSectionError>> {
  return section !== undefined && section !== null && !isSectionError(section);
}

function StatSkeleton() {
  return (
    <div className="space-y-3 rounded-xl border p-5" aria-hidden>
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-7 w-36" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

function WidgetError({
  title,
  message,
  retry,
}: {
  title: string;
  message: string;
  retry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-28 flex-col justify-between gap-3 rounded-xl border border-danger/30 bg-danger-subtle p-4 text-sm text-danger-subtle-foreground"
    >
      <p className="flex items-start gap-2">
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="font-medium">{title}</span>: {message}
        </span>
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9 self-start"
        onClick={retry}
      >
        Try again
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Needs your attention
// ---------------------------------------------------------------------------

type AttentionData = DashboardSummary["attention"];

function Attention({
  showMoney,
  data,
  loading,
  failed,
  retry,
}: {
  showMoney: boolean;
  data: DashboardSummary | undefined;
  loading: boolean;
  failed: string | null;
  retry: () => void;
}) {
  const attention: AttentionData | undefined = data?.attention;
  // The summary's own time, so "2 days ago" matches the figures and render stays pure.
  const now = new Date(data?.asOf ?? 0);
  const listSkeleton = <ListSkeleton />;
  const sections = attention === undefined ? [] : Object.values(attention);
  const allClear =
    attention !== undefined &&
    sections.every(
      (section) => !isSectionError(section) && section.total === 0,
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Needs your attention</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {allClear && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheckIcon className="size-4 text-success" aria-hidden />
            Nothing needs you right now.
          </p>
        )}
        <Widget
          title="Overdue invoices"
          loading={loading}
          failed={failed}
          section={attention?.overdueInvoices}
          retry={retry}
          skeleton={listSkeleton}
          render={(list) => (
            <AttentionGroup
              icon={AlertTriangleIcon}
              title="Overdue invoices"
              total={list.total}
              items={list.items.map((item) => ({
                key: item.id,
                href: hrefFor(PAGES.invoice, { id: item.id }),
                primary: `${item.number} · ${item.customerName}`,
                secondary: `${String(item.daysOverdue)} ${item.daysOverdue === 1 ? "day" : "days"} overdue`,
                money: item.amountDue,
              }))}
            />
          )}
        />
        <Widget
          title="Waiting for approval"
          loading={loading}
          failed={failed}
          section={attention?.approvals}
          retry={retry}
          skeleton={listSkeleton}
          render={(list) => (
            <AttentionGroup
              icon={BotIcon}
              title="Waiting for your approval"
              total={list.total}
              items={list.items.map((item) => ({
                key: item.runId,
                href: hrefFor(PAGES.approvals),
                primary: item.summary,
                secondary: `${AGENT_LABELS[item.agent]} · ${String(item.pendingApprovals)} ${item.pendingApprovals === 1 ? "approval" : "approvals"} · ${relativeTime(new Date(item.createdAt), now)}`,
              }))}
            />
          )}
        />
        {showMoney && (
          <Widget
            title="Unmatched payments"
            loading={loading}
            failed={failed}
            section={attention?.unmatchedPayments}
            retry={retry}
            skeleton={listSkeleton}
            render={(list) => (
              <AttentionGroup
                icon={InboxIcon}
                title="Payments without a reference"
                total={list.total}
                items={list.items.map((item) => ({
                  key: item.id,
                  href: "/payments",
                  primary: "Choose the invoice it's for",
                  secondary: `Received ${relativeTime(new Date(item.receivedAt), now)}`,
                  money: item.amount,
                }))}
              />
            )}
          />
        )}
        {showMoney && (
          <Widget
            title="Failed transactions"
            loading={loading}
            failed={failed}
            section={attention?.failedTransactions}
            retry={retry}
            skeleton={listSkeleton}
            render={(list) => (
              <AttentionGroup
                icon={CircleAlertIcon}
                title="Failed transactions"
                total={list.total}
                items={list.items.map((item) => ({
                  key: item.id,
                  href: "/wallet",
                  primary: `${TRANSACTION_LABELS[item.kind]} failed`,
                  secondary:
                    item.failureReason ??
                    relativeTime(new Date(item.createdAt), now),
                  money: item.amount,
                }))}
              />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}

const AGENT_LABELS = {
  invoice: "Invoice Agent",
  payment: "Payment Agent",
  business_analyst: "Business Analyst",
  bookkeeping: "Bookkeeping Agent",
  customer_support: "Support Agent",
} as const;

const TRANSACTION_LABELS = {
  payment_received: "Payment",
  withdrawal: "Withdrawal",
  refund: "Refund",
  account_setup: "Wallet setup",
  trustline: "Wallet setup",
} as const;

/** One kind of item; hidden when there are none. Links only to pages that exist. */
function AttentionGroup({
  icon: Icon,
  title,
  total,
  items,
}: {
  icon: LucideIcon;
  title: string;
  total: number;
  items: {
    key: string;
    href: string;
    primary: string;
    secondary: string;
    money?: Money;
  }[];
}) {
  if (total === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {title}
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
          {total}
        </span>
      </h3>
      <ul className="divide-y rounded-lg border">
        {items.map((item) => {
          const body = (
            <>
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-sm">{item.primary}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {item.secondary}
                </span>
              </span>
              {item.money !== undefined && (
                <MoneyDisplay money={item.money} className="shrink-0 text-sm" />
              )}
            </>
          );
          return (
            <li key={item.key}>
              {isLivePath(item.href) ? (
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-3 px-3 py-2 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                >
                  {body}
                </Link>
              ) : (
                <div className="flex min-h-11 items-center gap-3 px-3 py-2">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {total > items.length && (
        <p className="text-xs text-muted-foreground">
          And {total - items.length} more.
        </p>
      )}
    </section>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
