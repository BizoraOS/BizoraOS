"use client";

import type { Money, PublicInvoice } from "@stellaros/types";
import { AddressDisplay } from "@stellaros/ui/components/address-display";
import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import { StatusBadge } from "@stellaros/ui/components/status-badge";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@stellaros/ui/components/tabs";
import { formatMoney } from "@stellaros/utils";
import {
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  WalletIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { QrCode } from "@/components/qr-code";
import { ApiClientError } from "@/lib/api/client";
import {
  checkForPayment,
  getPublicInvoice,
  getPublicInvoiceStatus,
} from "@/lib/api/public-pay";
import { formatIsoDate } from "@/features/invoices/format";
import { FreighterPaymentError, payWithFreighter } from "./freighter";

const POLL_MS = 5_000;

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; invoice: PublicInvoice };

/** The payer's page (docs/design/ux.md, Payment page). No account needed. */
export function PayPage({ publicLinkId }: { publicLinkId: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // amountPaid when the payer pressed "I've paid": we wait until it changes.
  const [waitingFrom, setWaitingFrom] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState({
        status: "ready",
        invoice: await getPublicInvoice(publicLinkId),
      });
    } catch (error) {
      setState(loadError(error));
    }
  }, [publicLinkId]);

  useEffect(() => {
    let cancelled = false;
    getPublicInvoice(publicLinkId)
      .then((invoice) => {
        if (!cancelled) setState({ status: "ready", invoice });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState(loadError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [publicLinkId]);

  const invoice = state.status === "ready" ? state.invoice : null;
  const open =
    invoice !== null && invoice.status !== "paid" && invoice.status !== "void";

  // While the invoice is open, poll its status so a payment shows up by itself.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      getPublicInvoiceStatus(publicLinkId)
        .then((status) => {
          setState((current) =>
            current.status === "ready"
              ? { status: "ready", invoice: { ...current.invoice, ...status } }
              : current,
          );
        })
        .catch(() => {
          // Keep the last known state; the next poll tries again.
        });
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [open, publicLinkId]);

  const waiting =
    waitingFrom !== null && waitingFrom === invoice?.amountPaid.amount;

  async function markPaid() {
    setWaitingFrom(invoice?.amountPaid.amount ?? null);
    try {
      await checkForPayment(publicLinkId);
      await load();
    } catch {
      // The status poll keeps looking.
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-6 px-4 py-8 sm:py-12">
      {state.status === "loading" && <LoadingCard />}
      {state.status === "error" && (
        <Card>
          <CardHeader>
            <CardTitle>This invoice can&apos;t be shown</CardTitle>
            <CardDescription>{state.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}
      {invoice !== null && (
        <>
          <header className="flex flex-col gap-1 text-center">
            <p className="text-sm text-muted-foreground">Invoice from</p>
            <h1 className="text-xl font-semibold tracking-tight">
              {invoice.businessName}
            </h1>
          </header>
          <Summary invoice={invoice} />
          <div aria-live="polite" className="flex flex-col gap-6">
            {invoice.status === "paid" ? (
              <PaidNotice invoice={invoice} />
            ) : invoice.payment === null ? (
              <Card>
                <CardHeader>
                  <CardTitle>How to pay</CardTitle>
                  <CardDescription>
                    This invoice can&apos;t be paid online. Contact{" "}
                    {invoice.businessName} for payment details.
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <HowToPay
                invoice={invoice}
                payment={invoice.payment}
                waiting={waiting}
                onPaid={() => void markPaid()}
              />
            )}
          </div>
          <footer className="flex flex-col gap-3 text-sm text-muted-foreground">
            <details className="rounded-lg border px-4 py-3">
              <summary className="cursor-pointer font-medium text-foreground">
                What is USDC?
              </summary>
              <p className="mt-2">
                USDC is a digital US dollar: 1 USDC is designed to always equal
                1 US dollar. It moves on Stellar, a payment network built for
                this, and usually arrives in seconds.
              </p>
            </details>
            {invoice.payment?.network === "testnet" && (
              <p>Test mode: payments use test USDC with no real value.</p>
            )}
            <p className="text-center">Powered by StellarOS</p>
          </footer>
        </>
      )}
    </main>
  );
}

function Summary({ invoice }: { invoice: PublicInvoice }) {
  const partly = invoice.status === "partially_paid";
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{invoice.number}</CardTitle>
          <InvoiceBadge status={invoice.status} />
        </div>
        <CardDescription>
          Billed to {invoice.customerName} · Due{" "}
          {formatIsoDate(invoice.dueDate)}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y text-sm">
          {invoice.lineItems.map((line, index) => (
            <li key={index} className="flex justify-between gap-4 py-2">
              <span>
                {line.description}
                {line.quantity !== "1" && (
                  <span className="text-muted-foreground">
                    {" "}
                    × {line.quantity}
                  </span>
                )}
              </span>
              <MoneyDisplay money={line.lineTotal} />
            </li>
          ))}
        </ul>
        {invoice.taxTotal.amount !== "0" && (
          <Row label="Tax" money={invoice.taxTotal} />
        )}
        {invoice.discountTotal.amount !== "0" && (
          <Row label="Discount" money={negate(invoice.discountTotal)} />
        )}
        <Row label="Total" money={invoice.total} />
        <div className="flex items-end justify-between gap-4 border-t pt-4">
          <span className="text-sm font-medium">Amount due</span>
          <MoneyDisplay
            money={invoice.amountDue}
            className="text-2xl font-semibold"
          />
        </div>
        {partly && (
          <p className="text-sm text-muted-foreground">
            Received {formatMoney(invoice.amountPaid)} of{" "}
            {formatMoney(invoice.total)}. {formatMoney(invoice.amountDue)} still
            due.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function HowToPay({
  invoice,
  payment,
  waiting,
  onPaid,
}: {
  invoice: PublicInvoice;
  payment: NonNullable<PublicInvoice["payment"]>;
  waiting: boolean;
  onPaid: () => void;
}) {
  const [freighter, setFreighter] = useState<
    | { status: "idle" | "working" }
    | { status: "error"; message: string }
    | { status: "sent"; hash: string }
  >({ status: "idle" });

  async function pay() {
    setFreighter({ status: "working" });
    try {
      const hash = await payWithFreighter(payment);
      setFreighter({ status: "sent", hash });
      onPaid();
    } catch (error) {
      setFreighter({
        status: "error",
        message:
          error instanceof FreighterPaymentError
            ? error.message
            : "Something stopped the payment. Nothing was sent; try again.",
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>How to pay</CardTitle>
        <CardDescription>
          Pay {formatMoney(invoice.amountDue)} in USDC.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Tabs defaultValue="wallet">
          <TabsList className="w-full">
            <TabsTrigger value="wallet">Pay with a Stellar wallet</TabsTrigger>
            <TabsTrigger value="manual">Pay manually</TabsTrigger>
          </TabsList>
          <TabsContent value="wallet" className="flex flex-col gap-4 pt-4">
            <Button
              type="button"
              size="lg"
              className="h-11 w-full"
              disabled={freighter.status === "working"}
              aria-busy={freighter.status === "working"}
              onClick={() => void pay()}
            >
              {freighter.status === "working" ? (
                <Loader2Icon
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
              ) : (
                <WalletIcon aria-hidden />
              )}
              {freighter.status === "working"
                ? "Waiting for Freighter…"
                : "Pay with Freighter"}
            </Button>
            {freighter.status === "error" && (
              <p className="text-sm text-danger" role="alert">
                {freighter.message}
              </p>
            )}
            {freighter.status === "sent" && (
              <p className="text-sm">
                Payment sent.{" "}
                <a
                  className="underline underline-offset-4"
                  href={explorerUrl(payment.network, freighter.hash)}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on Stellar explorer
                </a>
              </p>
            )}
            <Button asChild variant="outline" size="lg" className="h-11 w-full">
              <a href={payment.sep7Uri}>
                <ExternalLinkIcon aria-hidden />
                Open in another wallet
              </a>
            </Button>
            <div className="flex flex-col items-center gap-2">
              <QrCode
                value={payment.sep7Uri}
                label={`QR code to pay ${invoice.number}`}
              />
              <p className="text-xs text-muted-foreground">
                Scan with a Stellar wallet app.
              </p>
            </div>
          </TabsContent>
          <TabsContent value="manual" className="flex flex-col gap-3 pt-4">
            <DetailRow label="Send to">
              <AddressDisplay
                address={payment.destination}
                visibleChars={8}
                label="Wallet address"
              />
            </DetailRow>
            <DetailRow label="Amount">
              <CopyValue
                value={payment.amount}
                display={`${payment.amount} USDC`}
              />
            </DetailRow>
            <DetailRow label="Payment reference (memo)">
              <CopyValue value={payment.memo} />
            </DetailRow>
            <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-subtle-foreground">
              Include the payment reference, or your payment can&apos;t be
              matched to this invoice automatically.
            </p>
          </TabsContent>
        </Tabs>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="h-11 w-full"
          disabled={waiting}
          onClick={onPaid}
        >
          {waiting ? (
            <>
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
              Waiting for payment…
            </>
          ) : (
            "I've paid"
          )}
        </Button>
      </CardContent>
    </Card>
  );
}

function PaidNotice({ invoice }: { invoice: PublicInvoice }) {
  return (
    <Card>
      <CardHeader className="items-center text-center">
        <CheckCircle2Icon className="size-8 text-success" aria-hidden />
        <CardTitle>Paid ✓</CardTitle>
        <CardDescription>
          {invoice.businessName} received {formatMoney(invoice.amountPaid)}.
          Thank you.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function InvoiceBadge({ status }: { status: PublicInvoice["status"] }) {
  switch (status) {
    case "paid":
      return <StatusBadge status="paid" />;
    case "partially_paid":
      return <StatusBadge status="pending" label="Partially paid" />;
    case "overdue":
      return <StatusBadge status="overdue" />;
    case "void":
      return <StatusBadge status="draft" label="Void" />;
    case "draft":
      return <StatusBadge status="draft" />;
    case "sent":
      return <StatusBadge status="pending" label="Awaiting payment" />;
  }
}

function Row({ label, money }: { label: string; money: Money }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <MoneyDisplay money={money} />
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** A value in the mono font with a copy button ("Copied" for 2 s). */
function CopyValue({ value, display }: { value: string; display?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return (
    <span className="flex items-center gap-1">
      <span className="font-mono text-sm tabular-nums">{display ?? value}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={copied ? "Copied" : `Copy ${value}`}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </Button>
    </span>
  );
}

function LoadingCard() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-48" />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-8 w-40 self-end" />
      </CardContent>
    </Card>
  );
}

function loadError(error: unknown): LoadState {
  return {
    status: "error",
    message:
      error instanceof ApiClientError && error.code === "INVOICE_VOID"
        ? error.message
        : "We couldn't load this invoice. Check the link or try again.",
  };
}

function negate(money: Money): Money {
  return { ...money, amount: `-${money.amount}` };
}

function explorerUrl(network: "testnet" | "mainnet", hash: string): string {
  return `https://stellar.expert/explorer/${network === "mainnet" ? "public" : "testnet"}/tx/${hash}`;
}
