"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type BusinessResource,
  BusinessTypeSchema,
  InvoiceCurrencySchema,
  LogoContentTypeSchema,
  MAX_LOGO_BYTES,
} from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stellaros/ui/components/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@stellaros/ui/components/sheet";
import { toast } from "@stellaros/ui/components/sonner";
import { Loader2Icon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { createBusiness, uploadLogo } from "@/lib/api/businesses";
import { apiErrorMessage } from "@/lib/api/error-message";
import { InvoicePreview } from "./invoice-preview";
import {
  BUSINESS_TYPES,
  COUNTRY_CODES,
  countryName,
  guessCountry,
  guessTimezone,
} from "./options";

const businessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your business name.")
    .max(120, "Use 120 characters or fewer."),
  type: z
    .string()
    .min(1, "Choose what kind of business this is.")
    .pipe(BusinessTypeSchema),
  country: z.string().regex(/^[A-Z]{2}$/, "Choose a country."),
  defaultCurrency: InvoiceCurrencySchema,
});
type BusinessValues = z.input<typeof businessSchema>;
type Draft = Partial<BusinessValues>;

/** What's kept between visits: raw form input, each field checked on its own. */
const DraftSchema = z
  .object({
    name: z.string().max(120).optional().catch(undefined),
    type: z.string().optional().catch(undefined),
    country: z.string().optional().catch(undefined),
    defaultCurrency: InvoiceCurrencySchema.optional().catch(undefined),
  })
  .catch({});

const draftKey = (uid: string) => `stellaros:onboarding-draft:${uid}`;

function readDraft(uid: string): Draft {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(draftKey(uid)) ?? "{}",
    );
    return DraftSchema.parse(parsed);
  } catch {
    return {};
  }
}

function writeDraft(uid: string, draft: Draft | null): void {
  try {
    if (draft === null) window.localStorage.removeItem(draftKey(uid));
    else window.localStorage.setItem(draftKey(uid), JSON.stringify(draft));
  } catch {
    // Storage blocked: the draft just isn't kept across visits.
  }
}

/**
 * Step 1. Creates the business (POST /v1/businesses), then uploads the logo if one was
 * picked. Until then the answers are kept as a draft in this browser, so leaving and
 * coming back keeps them.
 */
export function BusinessStep({
  uid,
  onCreated,
}: {
  uid: string;
  onCreated: (business: BusinessResource) => Promise<void>;
}) {
  const id = useId();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const timezone = useMemo(() => guessTimezone(), []);

  const form = useForm<
    BusinessValues,
    unknown,
    z.output<typeof businessSchema>
  >({
    resolver: zodResolver(businessSchema),
    defaultValues: {
      name: "",
      type: "",
      country: guessCountry(),
      defaultCurrency: "USDC",
      ...readDraft(uid),
    },
  });
  const values = useWatch({ control: form.control });

  // Keep the draft as the user types.
  useEffect(() => {
    writeDraft(uid, values);
  }, [uid, values]);

  const logoUrl = useMemo(
    () => (logo === null ? null : URL.createObjectURL(logo)),
    [logo],
  );
  useEffect(
    () => () => {
      if (logoUrl !== null) URL.revokeObjectURL(logoUrl);
    },
    [logoUrl],
  );

  function pickLogo(file: File | undefined) {
    setLogoError(null);
    if (file === undefined) {
      setLogo(null);
      return;
    }
    if (!LogoContentTypeSchema.safeParse(file.type).success) {
      setLogoError("Use a PNG, JPEG or SVG image.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError("Use an image of 1 MB or less.");
      return;
    }
    setLogo(file);
  }

  async function submit(values: z.output<typeof businessSchema>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      const business = await createBusiness({ ...values, timezone });
      writeDraft(uid, null);
      if (logo !== null) {
        // The business exists now; a failed upload shouldn't block onboarding.
        await uploadLogo(business.id, logo).catch(() => {
          toast.error("We couldn't upload your logo", {
            description: "You can add it later in Settings.",
          });
        });
      }
      await onCreated(business);
    } catch (error) {
      setFormError(
        apiErrorMessage(
          error,
          "We couldn't save your business. Your details are kept; try again.",
        ),
      );
      setSubmitting(false);
      inFlight.current = false;
    }
  }

  const preview = (
    <InvoicePreview
      name={values.name ?? ""}
      currency={values.defaultCurrency ?? "USDC"}
      logoUrl={logoUrl}
    />
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Tell us about your business
          </h1>
          <p className="text-sm text-muted-foreground">
            This is how clients will see you on invoices. You can change it
            later.
          </p>
        </div>

        <form
          noValidate
          aria-label="Business details"
          onSubmit={(event) => void form.handleSubmit(submit)(event)}
        >
          <FieldGroup>
            <Controller
              name="name"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${id}-name`}>Business name</FieldLabel>
                  <Input
                    {...field}
                    id={`${id}-name`}
                    autoComplete="organization"
                    className="h-11"
                    disabled={submitting}
                    aria-invalid={fieldState.invalid}
                    placeholder="Adaeze Studio"
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              name="type"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${id}-type`}>
                    Type of business
                  </FieldLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={submitting}
                  >
                    <SelectTrigger
                      id={`${id}-type`}
                      ref={field.ref}
                      className="h-11 w-full"
                      aria-invalid={fieldState.invalid}
                    >
                      <SelectValue placeholder="Choose one" />
                    </SelectTrigger>
                    <SelectContent>
                      {BUSINESS_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              name="country"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${id}-country`}>Country</FieldLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={submitting}
                  >
                    <SelectTrigger
                      id={`${id}-country`}
                      ref={field.ref}
                      className="h-11 w-full"
                      aria-invalid={fieldState.invalid}
                    >
                      <SelectValue placeholder="Choose a country" />
                    </SelectTrigger>
                    <SelectContent>
                      {COUNTRY_CODES.map((code) => (
                        <SelectItem key={code} value={code}>
                          {countryName(code)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Due dates and reminders use your time zone, {timezone}.
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              name="defaultCurrency"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${id}-currency`}>
                    Currency you invoice in
                  </FieldLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={submitting}
                  >
                    <SelectTrigger
                      id={`${id}-currency`}
                      ref={field.ref}
                      className="h-11 w-full"
                      aria-invalid={fieldState.invalid}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USDC">
                        USDC, a digital US dollar
                      </SelectItem>
                      <SelectItem value="USD">US dollar (USD)</SelectItem>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    1 USDC is designed to always equal 1 US dollar. Clients pay
                    in seconds, from anywhere.
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Field data-invalid={logoError !== null}>
              <FieldLabel htmlFor={`${id}-logo`}>Logo (optional)</FieldLabel>
              <Input
                id={`${id}-logo`}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="h-11"
                disabled={submitting}
                aria-invalid={logoError !== null}
                onChange={(event) => {
                  pickLogo(event.target.files?.[0]);
                }}
              />
              <FieldDescription>PNG, JPEG or SVG, up to 1 MB.</FieldDescription>
              <FieldError>{logoError}</FieldError>
            </Field>

            <FieldError>{formError}</FieldError>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className="h-11 lg:hidden"
                  >
                    Preview invoice
                  </Button>
                </SheetTrigger>
                <SheetContent side="bottom" className="px-4 pb-6">
                  <SheetHeader className="px-0">
                    <SheetTitle>Invoice preview</SheetTitle>
                  </SheetHeader>
                  {preview}
                </SheetContent>
              </Sheet>
              <Button
                type="submit"
                size="lg"
                className="h-11 sm:ml-auto sm:min-w-40"
                disabled={submitting}
                aria-busy={submitting}
              >
                {submitting && (
                  <Loader2Icon
                    className="animate-spin motion-reduce:animate-none"
                    aria-hidden
                  />
                )}
                {submitting ? "Saving…" : "Continue"}
              </Button>
            </div>
          </FieldGroup>
        </form>
      </div>

      <aside aria-label="Invoice preview" className="hidden lg:block">
        <p className="mb-3 text-xs font-medium text-muted-foreground">
          Preview
        </p>
        {preview}
      </aside>
    </div>
  );
}
