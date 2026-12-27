"use client";

import type { InvoiceResource } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import { EmptyState } from "@stellaros/ui/components/empty-state";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { PageHeader } from "@stellaros/ui/components/page-header";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@stellaros/ui/components/table";
import { FileTextIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiErrorMessage } from "@/lib/api/error-message";
import { listInvoices } from "@/lib/api/invoices";
import { useBusiness } from "@/lib/business/business-provider";
import { formatIsoDate } from "./format";
import { InvoiceStatusBadge } from "./invoice-status-badge";
import { useInvoicesVersion } from "./use-live";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; invoices: InvoiceResource[] };

/** /invoices: newest first, updating live as invoices are sent and paid. */
export function InvoiceList() {
  const businessId = useBusiness().activeBusiness?.businessId ?? null;
  return businessId === null ? null : <List businessId={businessId} />;
}

function List({ businessId }: { businessId: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const version = useInvoicesVersion(businessId);

  useEffect(() => {
    let cancelled = false;
    listInvoices(businessId)
      .then(({ data }) => {
        if (!cancelled) setState({ status: "ready", invoices: data });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState((current) =>
            // Keep showing the last list if a background reload fails.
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
  }, [businessId, version]);

  const newButton = (
    <Button asChild>
      <Link href="/invoices/new">
        <PlusIcon aria-hidden />
        New invoice
      </Link>
    </Button>
  );

  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
      <PageHeader
        title="Invoices"
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
            {newButton}
          </>
        }
      />
      {state.status === "loading" && (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-10 w-full" />
          ))}
        </div>
      )}
      {state.status === "error" && (
        <p className="text-sm text-danger" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "ready" && state.invoices.length === 0 && (
        <EmptyState
          icon={FileTextIcon}
          title="No invoices yet"
          description="Create an invoice, send your client the payment link, and see it marked paid the moment they pay."
          action={newButton}
        />
      )}
      {state.status === "ready" && state.invoices.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="hidden sm:table-cell">Due</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.invoices.map((invoice) => (
              <TableRow key={invoice.id}>
                <TableCell className="font-medium">
                  <Link
                    href={`/invoices/${invoice.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {invoice.number}
                  </Link>
                </TableCell>
                <TableCell>{invoice.customerSnapshot.name}</TableCell>
                <TableCell className="hidden sm:table-cell">
                  {formatIsoDate(invoice.dueDate)}
                </TableCell>
                <TableCell>
                  <InvoiceStatusBadge status={invoice.status} />
                </TableCell>
                <TableCell className="text-right">
                  <MoneyDisplay money={invoice.total} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
