import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { BusinessProvider } from "@/lib/business/business-provider";
import { RequireBusiness } from "@/lib/business/require-business";
import { QueryProvider } from "@/lib/query/query-provider";

/** The signed-in app. Everything here needs a business; see RequireBusiness. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <BusinessProvider>
      <RequireBusiness>
        <QueryProvider>
          <AppShell>{children}</AppShell>
        </QueryProvider>
      </RequireBusiness>
    </BusinessProvider>
  );
}
