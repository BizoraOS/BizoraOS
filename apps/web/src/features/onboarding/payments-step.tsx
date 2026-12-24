"use client";

import type { BusinessResource } from "@stellaros/types";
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
import { createManagedWallet } from "@/lib/api/wallets";
import {
  connectFreighter,
  WalletConnectError,
} from "@/features/wallets/connect-freighter";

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

type Action = "managed" | "connect" | "skip";

/**
 * Step 3. Explains USDC without jargon (docs/design/ux.md, Crypto terms), then sets up
 * where USDC arrives: a wallet StellarOS manages, or the owner's own Freighter wallet
 * (ADR 0008). Either, or skipping, completes onboarding.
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
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const submitting = busy !== null;

  /** Runs `setUp` (if any), then finishes onboarding. */
  async function finish(action: Action, setUp?: () => Promise<unknown>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setError(null);
    try {
      await setUp?.();
      onFinished(await updateOnboarding(business.id, { step: "done" }));
    } catch (caught) {
      setError(
        caught instanceof WalletConnectError
          ? caught.message
          : apiErrorMessage(
              caught,
              action === "skip"
                ? "We couldn't save that. Try again."
                : "We couldn't set up the wallet. Try again.",
            ),
      );
      setBusy(null);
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
          <CardTitle>Your USDC wallet</CardTitle>
          <CardDescription>
            A wallet managed by StellarOS, ready to receive USDC on your
            invoices. We set it up and turn on USDC for you. This runs on the
            Stellar test network, so no real money moves.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button
            type="button"
            size="lg"
            className="h-11 w-full"
            disabled={submitting}
            aria-busy={busy === "managed"}
            onClick={() =>
              void finish("managed", () => createManagedWallet(business.id))
            }
          >
            {busy === "managed" && <Spinner />}
            {busy === "managed"
              ? "Setting up your wallet…"
              : "Create my wallet"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="h-11 w-full"
            disabled={submitting}
            aria-busy={busy === "connect"}
            onClick={() =>
              void finish("connect", () => connectFreighter(business.id))
            }
          >
            {busy === "connect" && <Spinner />}
            {busy === "connect"
              ? "Waiting for Freighter…"
              : "Use my own Freighter wallet instead"}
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
          aria-busy={busy === "skip"}
          onClick={() => void finish("skip")}
        >
          {busy === "skip" && <Spinner />}
          {busy === "skip" ? "Saving…" : "Skip for now"}
        </Button>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <Loader2Icon
      className="animate-spin motion-reduce:animate-none"
      aria-hidden
    />
  );
}
