import { Card, CardContent } from "@stellaros/ui/components/card";
import { Separator } from "@stellaros/ui/components/separator";
import { formatMoney } from "@stellaros/utils";

/** A sample amount, in minor units per currency (USDC has 7 decimals, USD 2). */
const SAMPLE_AMOUNT = { USD: "240000", USDC: "24000000000" } as const;

/** How invoices will look with the details entered so far (PRD F1.2). */
export function InvoicePreview({
  name,
  currency,
  logoUrl,
}: {
  name: string;
  currency: "USD" | "USDC";
  logoUrl: string | null;
}) {
  const businessName = name.trim() || "Your business";
  const total = formatMoney({ amount: SAMPLE_AMOUNT[currency], currency });
  return (
    <Card aria-label="Invoice preview">
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {logoUrl === null ? (
              <div
                aria-hidden
                className="flex size-10 items-center justify-center rounded-lg bg-primary-subtle text-sm font-semibold text-primary-subtle-foreground"
              >
                {businessName.charAt(0).toUpperCase()}
              </div>
            ) : (
              // A local blob: URL from the file picker, not a remote image.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt=""
                className="size-10 rounded-lg object-contain"
              />
            )}
            <div className="flex flex-col">
              <span className="font-medium">{businessName}</span>
              <span className="text-xs text-muted-foreground">
                Invoice INV-0001
              </span>
            </div>
          </div>
          <span className="text-xs text-muted-foreground">Due in 14 days</span>
        </div>
        <Separator />
        <div className="flex justify-between gap-4 text-sm">
          <span className="text-muted-foreground">Brand design, March</span>
          <span className="tabular-nums">{total}</span>
        </div>
        <Separator />
        <div className="flex justify-between gap-4 text-sm font-medium">
          <span>Total</span>
          <span className="tabular-nums">{total}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          {currency === "USDC"
            ? "Your client pays in USDC from anywhere, and it lands in seconds."
            : "Amounts are shown in US dollars."}
        </p>
      </CardContent>
    </Card>
  );
}
