import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { BusinessProvider } from "@/lib/business/business-provider";
import { RequireBusiness } from "@/lib/business/require-business";

/** The signed-in app. Everything here needs a business; see RequireBusiness. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <BusinessProvider>
      <RequireBusiness>
        <AppShell>{children}</AppShell>
      </RequireBusiness>
    </BusinessProvider>
  );
}
