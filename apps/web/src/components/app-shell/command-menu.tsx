"use client";

import { CustomerSchema, InvoiceSchema, paths } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@stellaros/ui/components/command";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { useTheme } from "@stellaros/ui/components/theme-provider";
import {
  collection,
  endAt,
  getDocs,
  limit,
  orderBy,
  query,
  startAt,
  where,
} from "firebase/firestore";
import {
  BuildingIcon,
  FileTextIcon,
  FilePlusIcon,
  MonitorIcon,
  MoonIcon,
  SearchIcon,
  SparklesIcon,
  SunIcon,
  UserIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { z } from "zod";
import { useBusiness } from "@/lib/business/business-provider";
import { useRole } from "@/lib/business/require-role";
import { db } from "@/lib/firebase";
import { timestampsToDates } from "@/lib/firebase/timestamps";
import { ASSISTANT_PANEL, canOpen, hrefFor, PAGES, visibleNav } from "./nav";

const RESULTS = 5;
const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

const CustomerHitSchema = CustomerSchema.pick({
  name: true,
  companyName: true,
  email: true,
});
const InvoiceHitSchema = z.object({
  number: InvoiceSchema.shape.number,
  customerSnapshot: InvoiceSchema.shape.customerSnapshot.pick({ name: true }),
  amountDue: InvoiceSchema.shape.amountDue,
});
type CustomerHit = z.infer<typeof CustomerHitSchema> & { id: string };
type InvoiceHit = z.infer<typeof InvoiceHitSchema> & { id: string };

function parseHits<T>(
  schema: z.ZodType<T>,
  docs: { id: string; data: () => unknown }[],
): (T & { id: string })[] {
  return docs.flatMap((snapshot) => {
    const result = schema.safeParse(timestampsToDates(snapshot.data()));
    return result.success ? [{ ...result.data, id: snapshot.id }] : [];
  });
}

/** Prefix search over customers (by name) and invoices (by number). */
async function search(
  businessId: string,
  text: string,
  want: { customers: boolean; invoices: boolean },
): Promise<{ customers: CustomerHit[]; invoices: InvoiceHit[] }> {
  const name = text.toLowerCase();
  const number = text.toUpperCase();
  const [customers, invoices] = await Promise.all([
    want.customers
      ? getDocs(
          query(
            collection(db, paths.inBusiness(businessId, "customers")),
            where("deletedAt", "==", null),
            where("archivedAt", "==", null),
            orderBy("nameLower"),
            startAt(name),
            endAt(`${name}`),
            limit(RESULTS),
          ),
        ).then((snapshot) => parseHits(CustomerHitSchema, snapshot.docs))
      : [],
    want.invoices
      ? getDocs(
          query(
            collection(db, paths.inBusiness(businessId, "invoices")),
            where("deletedAt", "==", null),
            orderBy("number"),
            startAt(number),
            endAt(`${number}`),
            limit(RESULTS),
          ),
        ).then((snapshot) => parseHits(InvoiceHitSchema, snapshot.docs))
      : [],
  ]);
  return { customers, invoices };
}

/** "⌘K" on Apple devices, "Ctrl K" elsewhere. Rendered only on the client. */
function shortcutLabel(): string {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
}

/** True when a keypress lands in a text field, where "/" must type a slash. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The search button and command palette (⌘K / Ctrl K, or "/" outside a text field):
 * go to pages, create things, search customers and invoices, and switch theme.
 * Every entry points at a live page only (nav.ts), so nothing here can 404.
 */
export function CommandMenu({ onAskAi }: { onAskAi: () => void }) {
  const router = useRouter();
  const { role } = useRole();
  const { activeBusiness } = useBusiness();
  const { setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [hits, setHits] = useState<{
    for: string;
    customers: CustomerHit[];
    invoices: InvoiceHit[];
  } | null>(null);

  const searchCustomers = canOpen(PAGES.customer, role);
  const searchInvoices = canOpen(PAGES.invoice, role);
  const businessId = activeBusiness?.businessId ?? null;
  const trimmed = text.trim();
  const searching =
    (searchCustomers || searchInvoices) && trimmed.length >= MIN_QUERY;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const commandK =
        event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      const slash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !isTyping(event.target);
      if (commandK || slash) {
        event.preventDefault();
        setOpen((wasOpen) => (commandK ? !wasOpen : true));
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!searching || businessId === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      search(businessId, trimmed, {
        customers: searchCustomers,
        invoices: searchInvoices,
      })
        .then((result) => {
          if (!cancelled) setHits({ for: trimmed, ...result });
        })
        .catch(() => {
          if (!cancelled)
            setHits({ for: trimmed, customers: [], invoices: [] });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searching, businessId, trimmed, searchCustomers, searchInvoices]);

  const results = searching && hits?.for === trimmed ? hits : null;

  const run = (action: () => void) => {
    setOpen(false);
    setText("");
    action();
  };
  const go = (href: string) => {
    run(() => {
      router.push(href);
    });
  };

  return (
    <>
      <Button
        variant="outline"
        className="h-9 gap-2 px-2 text-muted-foreground sm:w-56 sm:justify-start sm:px-3"
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SearchIcon />
        <span className="hidden flex-1 text-left sm:inline">Search…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[10px] font-medium sm:inline">
          {shortcutLabel()}
        </kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setText("");
        }}
        title="Search and commands"
        description="Go to a page, search customers and invoices, or run an action."
      >
        <Command>
          <CommandInput
            placeholder={
              searchCustomers || searchInvoices
                ? "Search pages, customers, invoices…"
                : "Search pages and actions…"
            }
            value={text}
            onValueChange={setText}
          />
          <CommandList>
            <CommandEmpty>
              {searching && results === null ? "Searching…" : "No results."}
            </CommandEmpty>

            {results !== null && results.customers.length > 0 && (
              <CommandGroup heading="Customers">
                {results.customers.map((customer) => (
                  <Hit
                    key={customer.id}
                    value={`customer ${customer.id} ${customer.name}`}
                    keywords={[trimmed]}
                    icon={<UserIcon />}
                    onSelect={() => {
                      go(hrefFor(PAGES.customer, { id: customer.id }));
                    }}
                  >
                    <span className="truncate">{customer.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {customer.companyName ?? customer.email}
                    </span>
                  </Hit>
                ))}
              </CommandGroup>
            )}
            {results !== null && results.invoices.length > 0 && (
              <CommandGroup heading="Invoices">
                {results.invoices.map((invoice) => (
                  <Hit
                    key={invoice.id}
                    value={`invoice ${invoice.id} ${invoice.number}`}
                    keywords={[trimmed]}
                    icon={<FileTextIcon />}
                    onSelect={() => {
                      go(hrefFor(PAGES.invoice, { id: invoice.id }));
                    }}
                  >
                    <span className="truncate">
                      {invoice.number} · {invoice.customerSnapshot.name}
                    </span>
                    <MoneyDisplay
                      money={invoice.amountDue}
                      className="text-xs text-muted-foreground"
                    />
                  </Hit>
                ))}
              </CommandGroup>
            )}

            <CommandGroup heading="Go to">
              {visibleNav(role)
                .flatMap((group) => group.items)
                .map((item) => (
                  <CommandItem
                    key={item.href}
                    value={`go ${item.title}`}
                    onSelect={() => {
                      go(item.href);
                    }}
                  >
                    <item.icon />
                    {item.title}
                  </CommandItem>
                ))}
            </CommandGroup>

            <CommandGroup heading="Create">
              {canOpen(PAGES.newInvoice, role) && (
                <CommandItem
                  value="create new invoice"
                  onSelect={() => {
                    go(hrefFor(PAGES.newInvoice));
                  }}
                >
                  <FilePlusIcon />
                  New invoice
                </CommandItem>
              )}
              {ASSISTANT_PANEL === "live" && (
                <CommandItem
                  value="ask ai assistant"
                  onSelect={() => {
                    run(onAskAi);
                  }}
                >
                  <SparklesIcon />
                  Ask AI
                </CommandItem>
              )}
              {canOpen(PAGES.createBusiness, role) && (
                <CommandItem
                  value="create new business"
                  onSelect={() => {
                    go(`${hrefFor(PAGES.createBusiness)}?new=1`);
                  }}
                >
                  <BuildingIcon />
                  New business
                </CommandItem>
              )}
            </CommandGroup>

            <CommandGroup heading="Theme">
              {(
                [
                  ["light", "Light", SunIcon],
                  ["dark", "Dark", MoonIcon],
                  ["system", "System", MonitorIcon],
                ] as const
              ).map(([theme, label, Icon]) => (
                <CommandItem
                  key={theme}
                  value={`theme ${label}`}
                  onSelect={() => {
                    run(() => {
                      setTheme(theme);
                    });
                  }}
                >
                  <Icon />
                  {label} theme
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

function Hit({
  value,
  keywords,
  icon,
  onSelect,
  children,
}: {
  value: string;
  keywords: string[];
  icon: ReactNode;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <CommandItem value={value} keywords={keywords} onSelect={onSelect}>
      {icon}
      <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
        {children}
      </span>
    </CommandItem>
  );
}
