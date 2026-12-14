"use client";

import type { BusinessResource } from "@stellaros/types";
import { Badge } from "@stellaros/ui/components/badge";
import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import { FieldError } from "@stellaros/ui/components/field";
import { GlobeIcon, Loader2Icon, ShieldCheckIcon, ZapIcon } from "lucide-react";
import { useRef, useState } from "react";
import { updateOnboarding } from "@/lib/api/businesses";
import { apiErrorMessage } from "@/lib/api/error-message";

const POINTS = [
  {
    Icon: GlobeIcon,
    title: "A digital US dollar",
    body: "USDC is a digital dollar. 1 USDC is designed to always equal 1 US dollar, so your earnings keep their value.",
  },
  {
    Icon: ZapIcon,
    title: "Paid in seconds, for almost nothing",
    body: "Clients anywhere pay from their own wallet or exchange. The money moves on Stellar, a payment network built for this, and arrives in seconds.",
  },
  {
    Icon: ShieldCheckIcon,
    title: "You stay in control",
    body: "We keep your wallet secure. Only owners can send money out, and only after confirming exactly what will happen.",
  },
] as const;

/**
 * Step 3. Explains USDC without jargon (docs/design/ux.md, Crypto terms). Creating the
 * wallet ships in Phase 4, so for now the only way on is to skip; finishing this step
 * completes onboarding.
 */
export function PaymentsStep({
  business,
  onBack,
  onFinished,
}: {
  business: BusinessResource;
  onBack: () => void;
  onFinished: (business: BusinessResource) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function skip() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      onFinished(await updateOnboarding(business.id, { step: "done" }));
    } catch (caught) {
      setError(apiErrorMessage(caught, "We couldn't save that. Try again."));
      setSubmitting(false);
      inFlight.current = false;
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Get paid in USDC
        </h1>
        <p className="text-sm text-muted-foreground">
          The fastest way for clients abroad to pay {business.name}.
        </p>
      </div>

      <ul className="flex flex-col gap-5">
        {POINTS.map(({ Icon, title, body }) => (
          <li key={title} className="flex gap-4">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background text-primary">
              <Icon className="size-4" aria-hidden />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Your USDC wallet</CardTitle>
            <Badge variant="secondary">Coming next</Badge>
          </div>
          <CardDescription>
            A wallet managed by StellarOS, ready to receive USDC on your
            invoices. We&apos;re finishing it now; you&apos;ll be able to set it
            up from your dashboard. Until then, you can send invoices in US
            dollars.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button type="button" size="lg" className="h-11 w-full" disabled>
            Create my wallet
          </Button>
        </CardContent>
      </Card>

      <FieldError>{error}</FieldError>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11"
          disabled={submitting}
          onClick={onBack}
        >
          Back
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 sm:min-w-40"
          disabled={submitting}
          aria-busy={submitting}
          onClick={() => void skip()}
        >
          {submitting && (
            <Loader2Icon
              className="animate-spin motion-reduce:animate-none"
              aria-hidden
            />
          )}
          {submitting ? "Saving…" : "Skip for now"}
        </Button>
      </div>
    </div>
  );
}
