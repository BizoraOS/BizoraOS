import type { Metadata } from "next";
import { DashboardPlaceholder } from "@/features/dashboard/dashboard-placeholder";

export const metadata: Metadata = { title: "Dashboard · StellarOS" };

export default function DashboardPage() {
  return <DashboardPlaceholder />;
}
