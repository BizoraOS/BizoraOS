"use client";

import type { InvoiceResource } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import { toast } from "@stellaros/ui/components/sonner";
import { formatMoney } from "@stellaros/utils";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  SendIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiClientError } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/error-message";
import { getInvoice, sendInvoice } from "@/lib/api/invoices";
import { createWallet, listWallets, refreshWallet } from "@/lib/api/wallets";
import { useBusiness } from "@/lib/business/business-provider";
import { formatIsoDate } from "./format";
import { InvoiceStatusBadge } from "./invoice-status-badge";
import { useInvoicesVersion } from "./use-live";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; invoice: InvoiceResource };

/** /invoices/[id]: the invoice, its payment link, and live payment status. */
export function InvoiceDetail({ invoiceId }: { invoiceId: string }) {
  const businessId = useBusiness().activeBusiness?.businessId ?? null;
  return businessId === null ? null : (
    <Detail businessId={businessId} invoiceId={invoiceId} />
  );
}

function Detail({
  businessId,
  invoiceId,
}: {
  businessId: string;
  invoiceId: string;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const version = useInvoicesVersion(businessId, invoiceId);
  const lastStatus = useRef<InvoiceResource["status"] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getInvoice(businessId, invoiceId)
      .then((invoice) => {
        if (cancelled) return;
        // Announce a payment that arrives while the page is open (ux.md flow 3.2).
        if (
          lastStatus.current !== null &&
          lastStatus.current !== invoice.status &&
          (invoice.status === "paid" || invoice.status === "partially_paid")
        ) {
          toast.success(
            `${invoice.customerSnapshot.name} paid ${invoice.number}: ${formatMoney(invoice.amountPaid)}.`,
          );
        }
        lastStatus.current = invoice.status;
        setState({ status: "ready", invoice });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState((current) =>
            current.status === "ready"
              ? current
              : {
                  status: "error",
                  message: apiErrorMessage(error, "We couldn't load this."),
                },
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, invoiceId, version]);

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
      {state.status === "loading" && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {state.status === "error" && (
        <p className="text-sm text-danger" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "ready" && (
        <Loaded
          businessId={businessId}
          invoice={state.invoice}
          onChange={(invoice) => {
            lastStatus.current = invoice.status;
            setState({ status: "ready", invoice });
          }}
        />
      )}
    </main>
  );
}

function Loaded({
  businessId,
  invoice,
  onChange,
}: {
  businessId: string;
  invoice: InvoiceResource;
  onChange: (invoice: InvoiceResource) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {invoice.number}
            <InvoiceStatusBadge status={invoice.status} />
          </span>
        }
        description={`${invoice.customerSnapshot.name} · ${invoice.customerSnapshot.email}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/invoices">All invoices</Link>
          </Button>
        }
      />

      <div aria-live="polite">
        {invoice.status === "draft" ? (
          <SendCard
            businessId={businessId}
            invoice={invoice}
            onSent={onChange}
          />
        ) : (
          invoice.publicLinkId !== null &&
          invoice.status !== "void" && <PaymentLinkCard invoice={invoice} />
        )}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y text-sm">
            {invoice.lineItems.map((line) => (
              <li key={line.id} className="flex justify-between gap-4 py-2">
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
          <Amount label="Total" money={invoice.total} />
          <Amount label="Paid" money={invoice.amountPaid} />
          <div className="flex items-end justify-between border-t pt-4">
            <span className="text-sm font-medium">Amount due</span>
            <MoneyDisplay
              money={invoice.amountDue}
              className="text-xl font-semibold"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Issued {formatIsoDate(invoice.issueDate)} · Due{" "}
            {formatIsoDate(invoice.dueDate)}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function SendCard({
  businessId,
  invoice,
  onSent,
}: {
  businessId: string;
  invoice: InvoiceResource;
  onSent: (invoice: InvoiceResource) => void;
}) {
  const [state, setState] = useState<
    | { status: "idle" | "sending" | "settingUpWallet" }
    | { status: "error"; message: string; needsWallet: boolean }
  >({ status: "idle" });
  const sendKey = useRef(crypto.randomUUID());

  async function send() {
    setState({ status: "sending" });
    try {
      const sent = await sendInvoice(businessId, invoice.id, sendKey.current);
      toast.success(
        `${sent.number} is ready to share with ${sent.customerSnapshot.name}.`,
      );
      onSent(sent);
    } catch (error) {
      setState({
        status: "error",
        message: apiErrorMessage(
          error,
          "We couldn't send the invoice. Try again.",
        ),
        needsWallet:
          error instanceof ApiClientError && error.code === "WALLET_NOT_READY",
      });
    }
  }

  async function setUpWalletThenSend() {
    setState({ status: "settingUpWallet" });
    try {
      let walletId: string;
      try {
        walletId = (
          await createWallet(
            businessId,
            { label: "Main USDC wallet" },
            crypto.randomUUID(),
          )
        ).id;
      } catch (error) {
        if (
          !(error instanceof ApiClientError) ||
          error.code !== "WALLET_LIMIT_REACHED"
        ) {
          throw error;
        }
        const existing = (await listWallets(businessId)).data[0];
        if (existing === undefined) throw error;
        walletId = existing.id;
      }
      await refreshWallet(businessId, walletId);
      await send();
    } catch (error) {
      setState({
        status: "error",
        message: apiErrorMessage(
          error,
          "We couldn't finish setting up your wallet. Try again.",
        ),
        needsWallet: true,
      });
    }
  }

  const busy = state.status === "sending" || state.status === "settingUpWallet";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready to send?</CardTitle>
        <CardDescription>
          Sending creates a payment link for {invoice.customerSnapshot.name}
          {invoice.currency === "USDC" ? " to pay in USDC" : ""}. You share the
          link; email sending comes later.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {state.status === "error" && (
          <p className="text-sm text-danger" role="alert">
            {state.message}
          </p>
        )}
        {state.status === "error" && state.needsWallet ? (
          <Button
            type="button"
            size="lg"
            className="h-11 sm:self-start"
            disabled={busy}
            onClick={() => void setUpWalletThenSend()}
          >
            Set up my USDC wallet and send
          </Button>
        ) : (
          <Button
            type="button"
            size="lg"
            className="h-11 sm:self-start"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void send()}
          >
            {busy ? (
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            ) : (
              <SendIcon aria-hidden />
            )}
            {state.status === "settingUpWallet"
              ? "Setting up your wallet…"
              : state.status === "sending"
                ? "Sending…"
                : "Send invoice"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentLinkCard({ invoice }: { invoice: InvoiceResource }) {
  const [copied, setCopied] = useState(false);
  // Only rendered in the browser, after the invoice loads, so window is defined.
  const url = `${window.location.origin}/pay/${invoice.publicLinkId ?? ""}`;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  const paid = invoice.status === "paid";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{paid ? "Paid ✓" : "Payment link"}</CardTitle>
        <CardDescription>
          {paid
            ? `${invoice.customerSnapshot.name} paid ${formatMoney(invoice.amountPaid)}.`
            : `Send this link to ${invoice.customerSnapshot.name}. This page updates the moment they pay.`}
        </CardDescription>
      </CardHeader>
      {!paid && (
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <code className="min-w-0 flex-1 truncate rounded-md border bg-muted px-3 py-2 text-sm">
            {url}
          </code>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                void navigator.clipboard.writeText(url).then(() => {
                  setCopied(true);
                });
              }}
            >
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button asChild variant="outline" className="h-11">
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLinkIcon aria-hidden />
                Open
              </a>
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}

function Amount({
  label,
  money,
}: {
  label: string;
  money: InvoiceResource["total"];
}) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <MoneyDisplay money={money} />
    </div>
  );
}
