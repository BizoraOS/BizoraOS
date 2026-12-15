"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@stellaros/ui/components/button";
import { Checkbox } from "@stellaros/ui/components/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import { LoadingState } from "@stellaros/ui/components/loading-state";
import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { getMe } from "@/lib/api/me";
import { signInWithGoogle, signUpWithEmail } from "@/lib/auth/sign-in";
import { authErrorMessage } from "./auth-error-message";
import { GoogleIcon } from "./google-icon";
import {
  MIN_PASSWORD_LENGTH,
  MIN_PASSWORD_STRENGTH,
  passwordStrength,
} from "./password-strength";
import { PasswordStrengthMeter } from "./password-strength-meter";
import {
  safeReturnTo,
  useRedirectWhenSignedIn,
  VERIFY_EMAIL_PATH,
} from "./redirect";
import { recordVerificationSent } from "./verification-cooldown";

const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter your full name.")
      .max(120, "Use 120 characters or fewer."),
    email: z
      .string()
      .trim()
      .min(1, "Enter your email address.")
      .pipe(z.email("Enter a valid email address.")),
    password: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `Use at least ${String(MIN_PASSWORD_LENGTH)} characters.`,
      )
      .refine(
        (password) => passwordStrength(password) >= MIN_PASSWORD_STRENGTH,
        "Make it stronger: make it longer, or mix in numbers and symbols.",
      ),
    confirmPassword: z.string().min(1, "Enter your password again."),
    acceptTerms: z.boolean().refine((accepted) => accepted, {
      error: "Accept the terms to create your account.",
    }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    error: "Passwords don't match.",
  });
type SignupValues = z.infer<typeof signupSchema>;

type Pending = "email" | "google" | null;

const linkClass =
  "rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export function SignupForm() {
  const router = useRouter();
  const next = safeReturnTo(useSearchParams().get("returnTo"));
  const id = useId();
  const [pending, setPending] = useState<Pending>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const inFlight = useRef(false);
  // While signing up, this page decides where to go once users/{uid} exists.
  const redirecting = useRedirectWhenSignedIn({ paused: pending !== null });

  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptTerms: false,
    },
  });
  const password = useWatch({ control: form.control, name: "password" });

  async function run(
    method: Exclude<Pending, null>,
    signUp: () => Promise<string>,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(method);
    setFormError(null);
    try {
      router.replace(await signUp());
      // Stay pending until the next page replaces this one.
    } catch (error) {
      setFormError(
        authErrorMessage(
          error,
          "We couldn't create your account. Try again in a moment.",
        ),
      );
      setPending(null);
      inFlight.current = false;
    }
  }

  /** Email sign-up: create the account, then wait for the address to be verified. */
  async function withEmail(values: SignupValues): Promise<string> {
    const { user } = await signUpWithEmail(
      values.name,
      values.email,
      values.password,
    );
    recordVerificationSent(user.uid);
    // Creates users/{uid}. If the API is unreachable, /verify-email tries again before
    // onboarding, so don't block on it here.
    await getMe().catch(() => undefined);
    return VERIFY_EMAIL_PATH;
  }

  /** Google sign-up: the address is verified already, so go straight on. */
  async function withGoogle(): Promise<string> {
    await signInWithGoogle();
    const me = await getMe();
    // Someone who already has an account and used this button just signs in.
    return me.memberships.length === 0 ? "/onboarding" : next;
  }

  if (redirecting && pending === null) {
    return <LoadingState label="Checking your session…" className="py-24" />;
  }

  const busy = pending !== null;
  const strength = passwordStrength(password);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Create your account
        </h1>
        <p className="text-sm text-muted-foreground">
          Start sending invoices and getting paid in minutes.
        </p>
      </div>

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full"
        disabled={busy}
        aria-busy={pending === "google"}
        onClick={() => void run("google", withGoogle)}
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
        aria-label="Create an account with email"
        onSubmit={(event) =>
          void form.handleSubmit((values) =>
            run("email", () => withEmail(values)),
          )(event)
        }
      >
        <FieldGroup>
          <Controller
            name="name"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-name`}>Full name</FieldLabel>
                <Input
                  {...field}
                  id={`${id}-name`}
                  autoComplete="name"
                  className="h-11"
                  disabled={busy}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.error ? `${id}-name-error` : undefined
                  }
                  placeholder="Adaeze Okafor"
                />
                <FieldError
                  id={`${id}-name-error`}
                  errors={[fieldState.error]}
                />
              </Field>
            )}
          />
          <Controller
            name="email"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-email`}>Work email</FieldLabel>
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
                <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
                <Input
                  {...field}
                  id={`${id}-password`}
                  type="password"
                  autoComplete="new-password"
                  className="h-11"
                  disabled={busy}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={`${id}-password-strength ${id}-password-hint${
                    fieldState.error ? ` ${id}-password-error` : ""
                  }`}
                />
                <PasswordStrengthMeter
                  id={`${id}-password-strength`}
                  strength={strength}
                />
                <FieldDescription id={`${id}-password-hint`}>
                  At least {MIN_PASSWORD_LENGTH} characters. Longer is stronger;
                  mixing in numbers and symbols helps.
                </FieldDescription>
                <FieldError
                  id={`${id}-password-error`}
                  errors={[fieldState.error]}
                />
              </Field>
            )}
          />
          <Controller
            name="confirmPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-confirm`}>
                  Confirm password
                </FieldLabel>
                <Input
                  {...field}
                  id={`${id}-confirm`}
                  type="password"
                  autoComplete="new-password"
                  className="h-11"
                  disabled={busy}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.error ? `${id}-confirm-error` : undefined
                  }
                />
                <FieldError
                  id={`${id}-confirm-error`}
                  errors={[fieldState.error]}
                />
              </Field>
            )}
          />
          <Controller
            name="acceptTerms"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <div className="flex items-start gap-3">
                  <Checkbox
                    id={`${id}-terms`}
                    ref={field.ref}
                    name={field.name}
                    checked={field.value}
                    onCheckedChange={(checked) => {
                      field.onChange(checked === true);
                    }}
                    onBlur={field.onBlur}
                    disabled={busy}
                    className="mt-0.5"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={
                      fieldState.error ? `${id}-terms-error` : undefined
                    }
                  />
                  <FieldLabel
                    htmlFor={`${id}-terms`}
                    className="inline font-normal text-muted-foreground"
                  >
                    I agree to the{" "}
                    <Link href="/legal/terms" className={linkClass}>
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link href="/legal/privacy" className={linkClass}>
                      Privacy Policy
                    </Link>
                    .
                  </FieldLabel>
                </div>
                <FieldError
                  id={`${id}-terms-error`}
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
            {pending === "email" ? "Creating account…" : "Create account"}
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className={linkClass}>
          Sign in
        </Link>
      </p>
    </div>
  );
}
