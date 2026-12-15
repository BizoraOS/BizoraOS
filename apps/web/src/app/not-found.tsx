import { CompassIcon } from "lucide-react";
import type { Metadata } from "next";
import { ErrorPage } from "@/components/error-page";

export const metadata: Metadata = { title: "Page not found · StellarOS" };

/** 404 for any URL without a route. */
export default function NotFound() {
  return (
    <ErrorPage
      code={404}
      icon={CompassIcon}
      title="We couldn't find that page"
      description="The link may be broken, or the page may have moved. Check the address, or head back to your dashboard."
    />
  );
}
