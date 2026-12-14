"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@stellaros/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import { FirebaseError } from "firebase/app";
import { Loader2Icon, MailCheckIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { sendPasswordReset } from "@/lib/auth/sign-in";
import { authErrorMessage } from "./auth-error-message";

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .pipe(z.email("Enter a valid email address.")),
});
type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

const linkClass =
  "rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export function ForgotPasswordForm() {
  const id = useId();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // Our own flag, not formState.isSubmitting: react-hook-form clears that as soon as
  // any submit finishes, including a blocked double click. The ref also blocks clicks
  // that land before React re-renders with the disabled button.
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit({ email }: ForgotPasswordValues) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFormError(null);
    try {
      await sendPasswordReset(email);
      setSentTo(email);
    } catch (error) {
      // Never reveal whether an account exists: treat "no such user" as sent.
      if (
        error instanceof FirebaseError &&
        error.code === "auth/user-not-found"
      ) {
        setSentTo(email);
        return;
      }
      setFormError(
        authErrorMessage(
          error,
          "We couldn't send the email. Try again in a moment.",
        ),
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  if (sentTo !== null) {
    return (
      <SentConfirmation
        email={sentTo}
        onRetry={() => {
          setSentTo(null);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Reset your password
        </h1>
        <p className="text-sm text-muted-foreground">
          Enter the email you sign in with. We&apos;ll send you a link to choose
          a new password.
        </p>
      </div>

      <form
        noValidate
        aria-label="Reset password"
        onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      >
        <FieldGroup>
          <Controller
            name="email"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
                <Input
                  {...field}
                  id={`${id}-email`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-11"
                  disabled={sending}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.error ? `${id}-email-error` : undefined
                  }
                  placeholder="you@business.com"
                />
                <FieldError
                  id={`${id}-email-error`}
                  errors={[fieldState.error]}
                />
              </Field>
            )}
          />

          <FieldError>{formError}</FieldError>

          <Button
            type="submit"
            size="lg"
            className="h-11 w-full"
            disabled={sending}
            aria-busy={sending}
          >
            {sending && (
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )}
            {sending ? "Sending link…" : "Send reset link"}
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className={linkClass}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

function SentConfirmation({
  email,
  onRetry,
}: {
  email: string;
  onRetry: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Move focus to the new content so screen readers announce it.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex size-11 items-center justify-center rounded-full bg-success-subtle text-success-subtle-foreground">
        <MailCheckIcon className="size-5" aria-hidden />
      </div>
      <div className="flex flex-col gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none"
        >
          Check your email
        </h1>
        <FieldDescription>
          If an account uses{" "}
          <span className="font-medium text-foreground">{email}</span>,
          we&apos;ve sent it a link to reset your password. The link expires in
          1 hour. Check your spam folder if it doesn&apos;t arrive in a few
          minutes.
        </FieldDescription>
      </div>
      <div className="flex flex-col gap-3">
        <Button asChild size="lg" className="h-11 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11 w-full"
          onClick={onRetry}
        >
          Use a different email
        </Button>
      </div>
    </div>
  );
}
