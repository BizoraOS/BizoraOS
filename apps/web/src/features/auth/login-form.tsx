"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@stellaros/ui/components/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import { LoadingState } from "@stellaros/ui/components/loading-state";
import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { signInWithEmail, signInWithGoogle } from "@/lib/auth/sign-in";
import { authErrorMessage } from "./auth-error-message";
import { GoogleIcon } from "./google-icon";
import { useRedirectWhenSignedIn } from "./redirect";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password."),
});
type LoginValues = z.infer<typeof loginSchema>;

type Pending = "email" | "google" | null;

export function LoginForm() {
  const redirecting = useRedirectWhenSignedIn();
  const id = useId();
  // One flag for both buttons, so neither can start while the other is running. The ref
  // blocks clicks that land before React re-renders with the disabled buttons.
  const [pending, setPending] = useState<Pending>(null);
  const inFlight = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function run(
    method: Exclude<Pending, null>,
    signIn: () => Promise<unknown>,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(method);
    setFormError(null);
    try {
      await signIn();
      // Stay pending: useRedirectWhenSignedIn navigates once AuthProvider has the user.
    } catch (error) {
      setFormError(authErrorMessage(error));
      setPending(null);
      inFlight.current = false;
    }
  }

  if (redirecting && pending === null) {
    return <LoadingState label="Checking your session…" className="py-24" />;
  }

  const busy = pending !== null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Sign in to StellarOS
        </h1>
        <p className="text-sm text-muted-foreground">
          Welcome back. Use your email or your Google account.
        </p>
      </div>

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full"
        disabled={busy}
        aria-busy={pending === "google"}
        onClick={() => void run("google", signInWithGoogle)}
      >
        {pending === "google" ? (
          <Loader2Icon
            className="animate-spin motion-reduce:animate-none"
            aria-hidden
          />
        ) : (
          <GoogleIcon />
        )}
        {pending === "google" ? "Opening Google…" : "Continue with Google"}
      </Button>

      <FieldSeparator>or</FieldSeparator>

      <form
        noValidate
        aria-label="Sign in with email"
        onSubmit={(event) =>
          void form.handleSubmit((values) =>
            run("email", () => signInWithEmail(values.email, values.password)),
          )(event)
        }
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
                  disabled={busy}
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
          <Controller
            name="password"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
                  <Link
                    href="/forgot-password"
                    className="rounded-sm text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  {...field}
                  id={`${id}-password`}
                  type="password"
                  autoComplete="current-password"
                  className="h-11"
                  disabled={busy}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.error ? `${id}-password-error` : undefined
                  }
                />
                <FieldError
                  id={`${id}-password-error`}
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
            disabled={busy}
            aria-busy={pending === "email"}
          >
            {pending === "email" && (
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )}
            {pending === "email" ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        New to StellarOS?{" "}
        <Link
          href="/sign-up"
          className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
