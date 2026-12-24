import type { ActivityItem, ActivityType, EntityRef } from "@stellaros/types";
import { formatMoney } from "@stellaros/utils";

type EntityType = EntityRef["type"];

/** Filter tabs on /activity, in order. `null` is "All". */
export const ACTIVITY_FILTERS: readonly {
  value: ActivityType | null;
  label: string;
}[] = [
  { value: null, label: "All" },
  { value: "invoice", label: "Invoices" },
  { value: "payment", label: "Payments" },
  { value: "customer", label: "Customers" },
  { value: "wallet", label: "Wallet" },
  { value: "agent_run", label: "Agents" },
];

const NOUNS: Record<EntityType, string> = {
  invoice: "invoice",
  customer: "customer",
  payment: "payment",
  transaction: "transaction",
  product: "product",
  inventory_movement: "stock movement",
  ledger_entry: "ledger entry",
  agent_run: "agent run",
  member: "member",
  invitation: "invitation",
  wallet: "wallet",
  business: "business",
  manual: "record",
};

/**
 * Pages that show a record, by type. Add a type here when its detail page ships, so
 * the feed never links to a page that doesn't exist (AGENTS.md, Hackathon scope).
 */
const RECORD_LINKS: Partial<Record<EntityType, (id: string) => string>> = {};

/** "Ada", "Invoice Agent", "StellarOS", or "Someone" for a uid without a name. */
export function actorLabel(
  item: Pick<ActivityItem, "actor" | "actorName">,
): string {
  if (item.actorName !== null) return item.actorName;
  if (item.actor.startsWith("agent:")) {
    const name = item.actor.slice("agent:".length).replaceAll("-", " ");
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} Agent`;
  }
  if (item.actor === "system" || item.actor.startsWith("system:")) {
    return "StellarOS";
  }
  return "Someone";
}

/** "Ada created invoice INV-0042 for $1,200.00" */
export function activitySentence(item: ActivityItem): string {
  const verb = (item.action.split(".").at(-1) ?? item.action).replaceAll(
    "_",
    " ",
  );
  const label = item.targetLabel === null ? "" : ` ${item.targetLabel}`;
  const amount = item.amount === null ? "" : ` for ${formatMoney(item.amount)}`;
  return `${actorLabel(item)} ${verb} ${NOUNS[item.target.type]}${label}${amount}`;
}

/** Where the item links to, or null while the record has no page. */
export function activityHref(item: ActivityItem): string | null {
  return RECORD_LINKS[item.target.type]?.(item.target.id) ?? null;
}

const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "just now", "5 minutes ago", "yesterday", then a date such as "Dec 3". */
export function formatRelativeTime(
  date: Date,
  now: Date,
  locale = "en-US",
): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 45) return "just now";
  if (Math.abs(seconds) >= 7 * 86_400) {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
    }).format(date);
  }
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size)
      return format.format(Math.round(seconds / size), unit);
  }
  return format.format(Math.round(seconds / 60), "minute");
}

/** Live and paged items together: one per id, newest first. */
export function mergeActivity(
  ...lists: readonly ActivityItem[][]
): ActivityItem[] {
  const byId = new Map<string, ActivityItem>();
  for (const item of lists.flat())
    if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()].sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}
