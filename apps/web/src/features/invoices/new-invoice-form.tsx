"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { CustomerResource, Money } from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import { Card, CardContent } from "@stellaros/ui/components/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import { MoneyDisplay } from "@stellaros/ui/components/money-display";
import { PageHeader } from "@stellaros/ui/components/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stellaros/ui/components/select";
import { calculateInvoiceTotals, parseMoney } from "@stellaros/utils";
import { Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { getCurrentBusiness } from "@/lib/api/businesses";
import { createCustomer, listCustomers } from "@/lib/api/customers";
import { apiErrorMessage } from "@/lib/api/error-message";
import { createInvoice, sendInvoice } from "@/lib/api/invoices";
import { useBusiness } from "@/lib/business/business-provider";
import { isoDateFromToday } from "./format";

const NEW_CUSTOMER = "__new__";
const CURRENCIES = ["USDC", "USD"] as const;

const lineSchema = z.object({
  description: z.string().trim().min(1, "Describe this line").max(500),
  quantity: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,3})?$/, "Use a number like 1 or 2.5")
    .refine((value) => /[1-9]/.test(value), "Must be more than 0"),
  unitPrice: z.string().trim().min(1, "Enter a price"),
});

const formSchema = z
  .object({
    customerId: z.string().min(1, "Choose a customer"),
    newCustomerName: z.string().trim().max(200),
    newCustomerEmail: z.string().trim(),
    currency: z.enum(CURRENCIES),
    dueDate: z.iso.date("Choose a due date"),
    lines: z.array(lineSchema).min(1).max(100),
  })
  .superRefine((values, ctx) => {
    if (values.customerId === NEW_CUSTOMER) {
      if (values.newCustomerName === "") {
        ctx.addIssue({
          code: "custom",
          path: ["newCustomerName"],
          message: "Enter the customer's name",
        });
      }
      if (!z.email().safeParse(values.newCustomerEmail).success) {
        ctx.addIssue({
          code: "custom",
          path: ["newCustomerEmail"],
          message: "Enter a valid email address",
        });
      }
    }
    values.lines.forEach((line, index) => {
      if (parseMoney(line.unitPrice, values.currency) === null) {
        ctx.addIssue({
          code: "custom",
          path: ["lines", index, "unitPrice"],
          message:
            values.currency === "USD"
              ? "Use a price like 1200 or 1200.50"
              : "Use a price like 1200 or 1200.50",
        });
      }
    });
    if (values.dueDate < isoDateFromToday()) {
      ctx.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "The due date can't be in the past",
      });
    }
  });
type FormValues = z.input<typeof formSchema>;

/** react-hook-form's path to one field of line `index`. */
function linePath<K extends "description" | "quantity" | "unitPrice">(
  index: number,
  key: K,
): `lines.${number}.${K}` {
  // eslint-disable-next-line @typescript-eslint/restrict-template-expressions -- field-array paths are numeric
  return `lines.${index}.${key}`;
}

/** For prices the schema has already checked parse. */
function requireMoney(money: Money | null): Money {
  if (money === null) throw new TypeError("Unparsed price");
  return money;
}

/** /invoices/new (docs/design/ux.md, flow 3.1 step 8). */
export function NewInvoiceForm() {
  const businessId = useBusiness().activeBusiness?.businessId ?? null;
  return businessId === null ? null : <Form businessId={businessId} />;
}

function Form({ businessId }: { businessId: string }) {
  const id = useId();
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerResource[] | null>(null);
  const [submitting, setSubmitting] = useState<"draft" | "send" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // One key per invoice attempt, reused on retry (docs/api/api-spec.md, Idempotency).
  const keys = useRef({
    create: crypto.randomUUID(),
    send: crypto.randomUUID(),
  });
  const created = useRef<{ customerId?: string; invoiceId?: string }>({});

  const form = useForm<FormValues, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      customerId: "",
      newCustomerName: "",
      newCustomerEmail: "",
      currency: "USDC",
      dueDate: isoDateFromToday(14),
      lines: [{ description: "", quantity: "1", unitPrice: "" }],
    },
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const values = useWatch({ control: form.control });

  useEffect(() => {
    let cancelled = false;
    Promise.all([listCustomers(businessId), getCurrentBusiness(businessId)])
      .then(([list, business]) => {
        if (cancelled) return;
        setCustomers(list.data);
        if (list.data.length === 0) {
          form.setValue("customerId", NEW_CUSTOMER);
        }
        if (business.defaultCurrency === "USD") {
          form.setValue("currency", "USD");
        }
      })
      .catch(() => {
        if (!cancelled) setCustomers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, form]);

  const currency = values.currency ?? "USDC";
  const total = useMemo((): Money | null => {
    const parsed = (values.lines ?? []).map((line) => ({
      quantity: line.quantity?.trim() ?? "",
      unitPrice: parseMoney(line.unitPrice ?? "", currency),
      taxRateBps: 0,
    }));
    if (
      parsed.some(
        (line) =>
          line.unitPrice === null || !/^\d+(?:\.\d{1,3})?$/.test(line.quantity),
      )
    ) {
      return null;
    }
    return calculateInvoiceTotals(
      currency,
      parsed.map((line) => ({
        ...line,
        unitPrice: requireMoney(line.unitPrice),
      })),
    ).total;
  }, [values.lines, currency]);

  async function onSubmit(
    data: z.output<typeof formSchema>,
    mode: "draft" | "send",
  ) {
    if (submitting !== null) return;
    setSubmitting(mode);
    setFormError(null);
    try {
      let customerId = data.customerId;
      if (customerId === NEW_CUSTOMER) {
        created.current.customerId ??= (
          await createCustomer(businessId, {
            name: data.newCustomerName,
            email: data.newCustomerEmail,
          })
        ).id;
        customerId = created.current.customerId;
      }
      created.current.invoiceId ??= (
        await createInvoice(
          businessId,
          {
            customerId,
            currency: data.currency,
            lineItems: data.lines.map((line) => ({
              description: line.description,
              quantity: line.quantity,
              unitPrice: requireMoney(
                parseMoney(line.unitPrice, data.currency),
              ),
              taxRateBps: 0,
            })),
            issueDate: isoDateFromToday(),
            dueDate: data.dueDate,
          },
          keys.current.create,
        )
      ).id;
      const invoiceId = created.current.invoiceId;
      if (mode === "send") {
        await sendInvoice(businessId, invoiceId, keys.current.send);
      }
      router.push(`/invoices/${invoiceId}`);
    } catch (error) {
      setFormError(
        apiErrorMessage(
          error,
          mode === "send"
            ? "We couldn't send the invoice. Try again."
            : "We couldn't save the invoice. Try again.",
        ),
      );
      setSubmitting(null);
    }
  }

  const isNewCustomer = values.customerId === NEW_CUSTOMER;

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
      <PageHeader
        title="New invoice"
        actions={
          <Button asChild variant="outline">
            <Link href="/invoices">Cancel</Link>
          </Button>
        }
      />
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Card>
          <CardContent>
            <FieldGroup>
              <Controller
                name="customerId"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={`${id}-customer`}>Customer</FieldLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={customers === null || submitting !== null}
                    >
                      <SelectTrigger
                        id={`${id}-customer`}
                        ref={field.ref}
                        className="h-11 w-full"
                        aria-invalid={fieldState.invalid}
                      >
                        <SelectValue
                          placeholder={
                            customers === null
                              ? "Loading…"
                              : "Choose a customer"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(customers ?? []).map((customer) => (
                          <SelectItem key={customer.id} value={customer.id}>
                            {customer.name}
                          </SelectItem>
                        ))}
                        <SelectItem value={NEW_CUSTOMER}>
                          + New customer
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              {isNewCustomer && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Controller
                    name="newCustomerName"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`${id}-cname`}>
                          Customer name
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`${id}-cname`}
                          className="h-11"
                          autoComplete="organization"
                          aria-invalid={fieldState.invalid}
                          disabled={submitting !== null}
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    name="newCustomerEmail"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`${id}-cemail`}>Email</FieldLabel>
                        <Input
                          {...field}
                          id={`${id}-cemail`}
                          type="email"
                          className="h-11"
                          autoComplete="email"
                          aria-invalid={fieldState.invalid}
                          disabled={submitting !== null}
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Controller
                  name="currency"
                  control={form.control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor={`${id}-currency`}>
                        Currency
                      </FieldLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={submitting !== null}
                      >
                        <SelectTrigger
                          id={`${id}-currency`}
                          ref={field.ref}
                          className="h-11 w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USDC">
                            USDC (paid online)
                          </SelectItem>
                          <SelectItem value="USD">US dollars</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />
                <Controller
                  name="dueDate"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`${id}-due`}>Due date</FieldLabel>
                      <Input
                        {...field}
                        id={`${id}-due`}
                        type="date"
                        className="h-11"
                        aria-invalid={fieldState.invalid}
                        disabled={submitting !== null}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </div>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">Items</h2>
            {lines.fields.map((line, index) => (
              <div
                key={line.id}
                className="grid grid-cols-[1fr_auto] gap-3 border-b pb-4 last:border-b-0 sm:grid-cols-[1fr_6rem_9rem_auto]"
              >
                <Controller
                  name={linePath(index, "description")}
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field
                      data-invalid={fieldState.invalid}
                      className="col-span-2 sm:col-span-1"
                    >
                      <FieldLabel htmlFor={`${id}-d${String(index)}`}>
                        Description
                      </FieldLabel>
                      <Input
                        {...field}
                        id={`${id}-d${String(index)}`}
                        className="h-11"
                        aria-invalid={fieldState.invalid}
                        disabled={submitting !== null}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  name={linePath(index, "quantity")}
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`${id}-q${String(index)}`}>
                        Qty
                      </FieldLabel>
                      <Input
                        {...field}
                        id={`${id}-q${String(index)}`}
                        inputMode="decimal"
                        className="h-11"
                        aria-invalid={fieldState.invalid}
                        disabled={submitting !== null}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  name={linePath(index, "unitPrice")}
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`${id}-p${String(index)}`}>
                        Price ({currency})
                      </FieldLabel>
                      <Input
                        {...field}
                        id={`${id}-p${String(index)}`}
                        inputMode="decimal"
                        placeholder="0.00"
                        className="h-11"
                        aria-invalid={fieldState.invalid}
                        disabled={submitting !== null}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`Remove item ${String(index + 1)}`}
                    disabled={lines.fields.length === 1 || submitting !== null}
                    onClick={() => {
                      lines.remove(index);
                    }}
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={submitting !== null}
              onClick={() => {
                lines.append({ description: "", quantity: "1", unitPrice: "" });
              }}
            >
              <PlusIcon aria-hidden />
              Add item
            </Button>
            <div className="flex items-end justify-between border-t pt-4">
              <span className="text-sm font-medium">Total</span>
              {total === null ? (
                <span className="text-sm text-muted-foreground">—</span>
              ) : (
                <MoneyDisplay money={total} className="text-xl font-semibold" />
              )}
            </div>
          </CardContent>
        </Card>

        {formError !== null && (
          <p className="text-sm text-danger" role="alert">
            {formError}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11"
            disabled={submitting !== null}
            onClick={() =>
              void form.handleSubmit((data) => onSubmit(data, "draft"))()
            }
          >
            {submitting === "draft" && (
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )}
            Save draft
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-11"
            disabled={submitting !== null}
            onClick={() =>
              void form.handleSubmit((data) => onSubmit(data, "send"))()
            }
          >
            {submitting === "send" && (
              <Loader2Icon
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )}
            Create and send
          </Button>
        </div>
      </form>
    </main>
  );
}
