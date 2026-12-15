"use client";

import { Button } from "@stellaros/ui/components/button";
import { FieldDescription, FieldError } from "@stellaros/ui/components/field";
import { LoadingState } from "@stellaros/ui/components/loading-state";
import { toast } from "@stellaros/ui/components/sonner";
import { Loader2Icon, MailIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getMe } from "@/lib/api/me";
import { useAuth } from "@/lib/auth/auth-provider";
import { sendVerificationEmail } from "@/lib/auth/sign-in";
import { auth } from "@/lib/firebase";
import { authErrorMessage } from "./auth-error-message";
import { VERIFY_EMAIL_PATH } from "./redirect";
import {
  lastVerificationSentAt,
  recordVerificationSent,
  resendCooldownLeft,
} from "./verification-cooldown";

/** How often to check whether the link was clicked (in another tab or on a phone). */
const CHECK_INTERVAL_MS = 5000;
const AFTER_VERIFICATION = "/onboarding";

/**
 * "Check your inbox" after an email sign-up. Watches for the address to be verified,
 * then makes sure users/{uid} exists (GET /v1/me) and continues to onboarding.
 */
export function VerifyEmail() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();
  // Set by the poll below: user.reload() updates the user object without a re-render.
  const [verified, setVerified] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const finishingRef = useRef(false);

  /** Moves on to onboarding. Resolves to an error message if that failed, else null. */
  const finish = useCallback(async (): Promise<string | null> => {
    if (finishingRef.current) return null;
    finishingRef.current = true;
    try {
      // The cached ID token still says email_verified: false; the API and Firestore
      // rules should see the new value.
      await auth.currentUser?.getIdToken(true);
      await getMe();
      router.replace(AFTER_VERIFICATION);
      return null;
    } catch {
      finishingRef.current = false;
      return "Your email is verified, but we couldn't finish setting up your account. Try again in a moment.";
    }
  }, [router]);

  // Signed out: sign in first, then come back here.
  useEffect(() => {
    if (!loading && user === null) {
      router.replace(
        `/login?returnTo=${encodeURIComponent(VERIFY_EMAIL_PATH)}`,
      );
    }
  }, [loading, user, router]);

  // Already verified (e.g. back from the link in this tab, or a Google account).
  useEffect(() => {
    if (user?.emailVerified) void finish().then(setFinishError);
  }, [user, finish]);

  // Poll while the tab is visible, and check as soon as the user comes back to it.
  useEffect(() => {
    if (user === null || user.emailVerified) return;
    const check = async () => {
      if (document.visibilityState !== "visible" || finishingRef.current) {
        return;
      }
      try {
        await user.reload();
        if (user.emailVerified) {
          setVerified(true);
          setFinishError(await finish());
        }
      } catch {
        // Offline or rate-limited: try again on the next tick.
      }
    };
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, finish]);

  if (loading || user === null) {
    return <LoadingState label="Checking your session…" className="py-24" />;
  }
  if ((verified || user.emailVerified) && finishError === null) {
    return (
      <LoadingState
        label="Email verified. Setting up your account…"
        className="py-24"
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex size-11 items-center justify-center rounded-full bg-primary-subtle text-primary-subtle-foreground">
        <MailIcon className="size-5" aria-hidden />
      </div>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Check your inbox
        </h1>
        <FieldDescription>
          We sent a verification link to{" "}
          <span className="font-medium text-foreground">{user.email}</span>.
          Open it to confirm your email. This page continues on its own once you
          have.
        </FieldDescription>
      </div>

      {finishError === null ? (
        <ResendButton uid={user.uid} />
      ) : (
        <div className="flex flex-col gap-3">
          <FieldError>{finishError}</FieldError>
          <Button
            type="button"
            size="lg"
            className="h-11 w-full"
            onClick={() => {
              setFinishError(null);
              void finish().then(setFinishError);
            }}
          >
            Try again
          </Button>
        </div>
      )}

      <FieldDescription>
        Wrong email address?{" "}
        <button
          type="button"
          className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() =>
            void signOut().then(() => {
              router.replace("/signup");
            })
          }
        >
          Sign out and start again
        </button>
      </FieldDescription>
    </div>
  );
}

function ResendButton({ uid }: { uid: string }) {
  const [sentAt, setSentAt] = useState(() => lastVerificationSentAt(uid));
  const [now, setNow] = useState(() => Date.now());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const secondsLeft = resendCooldownLeft(sentAt, now);

  // Tick once a second while the cooldown runs.
  useEffect(() => {
    if (secondsLeft === 0) return;
    const timer = window.setTimeout(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [secondsLeft, now]);

  async function resend() {
    const user = auth.currentUser;
    if (inFlight.current || user === null) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      await sendVerificationEmail(user);
      const at = Date.now();
      recordVerificationSent(uid, at);
      setSentAt(at);
      setNow(at);
      toast.success("Verification email sent", {
        description: `Check ${user.email ?? "your inbox"}.`,
      });
    } catch (caught) {
      setError(
        authErrorMessage(
          caught,
          "We couldn't send the email. Try again in a moment.",
        ),
      );
    } finally {
      setSending(false);
      inFlight.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <FieldError>{error}</FieldError>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full"
        disabled={sending || secondsLeft > 0}
        aria-busy={sending}
        onClick={() => void resend()}
      >
        {sending && (
          <Loader2Icon
            className="animate-spin motion-reduce:animate-none"
            aria-hidden
          />
        )}
        {sending
          ? "Sending…"
          : secondsLeft > 0
            ? `Resend email in ${String(secondsLeft)} s`
            : "Resend email"}
      </Button>
      <FieldDescription className="text-center">
        Didn&apos;t get it? Check your spam folder first.
      </FieldDescription>
    </div>
  );
}
