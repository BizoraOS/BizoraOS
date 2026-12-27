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
import {
  CheckIcon,
  GlobeIcon,
  Loader2Icon,
  ShieldCheckIcon,
  ZapIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { updateOnboarding } from "@/lib/api/businesses";
import { ApiClientError } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/error-message";
import { createWallet, listWallets, refreshWallet } from "@/lib/api/wallets";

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
 * Step 3. Explains USDC without jargon (docs/design/ux.md, Crypto terms) and sets up the
 * business's USDC wallet. Setup can fail or be skipped; either way the owner can go on,
 * and finishing this step completes onboarding.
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
  const [wallet, setWallet] = useState<WalletState>({ status: "idle" });
  const walletId = useRef<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  async function setUpWallet() {
    if (wallet.status === "working" || wallet.status === "ready") return;
    setWallet({ status: "working" });
    try {
      if (walletId.current === null) {
        idempotencyKey.current ??= crypto.randomUUID();
        walletId.current = await createOrFindWallet(
          business.id,
          idempotencyKey.current,
        );
      }
      const result = await refreshWallet(business.id, walletId.current);
      setWallet(
        result.status === "active"
          ? { status: "ready" }
          : { status: "failed", message: SETUP_FAILED },
      );
    } catch (caught) {
      setWallet({
        status: "failed",
        message: apiErrorMessage(caught, SETUP_FAILED),
      });
    }
  }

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
            {wallet.status === "ready" && (
              <Badge variant="secondary">
                <CheckIcon aria-hidden />
                Ready
              </Badge>
            )}
          </div>
          <CardDescription>
            A wallet managed by StellarOS, ready to receive USDC on your
            invoices. Only owners can send money out, and only after confirming.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p role="status" aria-live="polite" className="text-sm">
            {wallet.status === "working" &&
              "We're setting up your USDC wallet so clients can pay you. This usually takes under 10 seconds."}
            {wallet.status === "ready" && "Ready to receive USDC ✓"}
          </p>
          {wallet.status === "failed" && (
            <FieldError>{wallet.message}</FieldError>
          )}
          {wallet.status !== "ready" && (
            <Button
              type="button"
              size="lg"
              className="h-11 w-full"
              disabled={wallet.status === "working" || submitting}
              aria-busy={wallet.status === "working"}
              onClick={() => void setUpWallet()}
            >
              {wallet.status === "working" && (
                <Loader2Icon
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
              )}
              {wallet.status === "working"
                ? "Setting up your wallet…"
                : wallet.status === "failed"
                  ? "Try again"
                  : "Create my wallet"}
            </Button>
          )}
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
          variant={wallet.status === "ready" ? "default" : "outline"}
          size="lg"
          className="h-11 sm:min-w-40"
          disabled={submitting || wallet.status === "working"}
          aria-busy={submitting}
          onClick={() => void skip()}
        >
          {submitting && (
            <Loader2Icon
              className="animate-spin motion-reduce:animate-none"
              aria-hidden
            />
          )}
          {submitting
            ? "Saving…"
            : wallet.status === "ready"
              ? "Continue"
              : "Skip for now"}
        </Button>
      </div>
    </div>
  );
}

type WalletState =
  | { status: "idle" | "working" | "ready" }
  | { status: "failed"; message: string };

const SETUP_FAILED =
  "We couldn't finish setting up your wallet. Try again, or continue and create invoices meanwhile.";

/** The new wallet's id, or the existing one's if this business already has a wallet. */
async function createOrFindWallet(
  businessId: string,
  idempotencyKey: string,
): Promise<string> {
  try {
    const wallet = await createWallet(
      businessId,
      { label: "Main USDC wallet" },
      idempotencyKey,
    );
    return wallet.id;
  } catch (error) {
    if (
      !(error instanceof ApiClientError) ||
      error.code !== "WALLET_LIMIT_REACHED"
    ) {
      throw error;
    }
    const existing = (await listWallets(businessId)).data[0];
    if (existing === undefined) throw error;
    return existing.id;
  }
}
