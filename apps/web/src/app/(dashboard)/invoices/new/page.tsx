import type { Metadata } from "next";
import { NewInvoiceForm } from "@/features/invoices/new-invoice-form";

export const metadata: Metadata = { title: "New invoice · StellarOS" };

export default function NewInvoicePage() {
  return <NewInvoiceForm />;
}
