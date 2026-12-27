import type { Metadata } from "next";
import { InvoiceList } from "@/features/invoices/invoice-list";

export const metadata: Metadata = { title: "Invoices · StellarOS" };

export default function InvoicesPage() {
  return <InvoiceList />;
}
