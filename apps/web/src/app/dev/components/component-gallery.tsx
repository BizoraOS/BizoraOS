"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { Money } from "@stellaros/types";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
} from "@stellaros/ui/components/avatar";
import { Badge } from "@stellaros/ui/components/badge";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@stellaros/ui/components/command";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@stellaros/ui/components/breadcrumb";
import { Button } from "@stellaros/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@stellaros/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@stellaros/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@stellaros/ui/components/dropdown-menu";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@stellaros/ui/components/field";
import { Input } from "@stellaros/ui/components/input";
import { Label } from "@stellaros/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stellaros/ui/components/select";
import { Separator } from "@stellaros/ui/components/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@stellaros/ui/components/sheet";
import { Skeleton } from "@stellaros/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@stellaros/ui/components/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@stellaros/ui/components/tabs";
import { toast } from "@stellaros/ui/components/sonner";
import { Textarea } from "@stellaros/ui/components/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@stellaros/ui/components/tooltip";
import { formatMoney } from "@stellaros/utils";
import {
  ArrowUpRightIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SendIcon,
} from "lucide-react";
import { type ReactNode, useId } from "react";
import { Controller, useForm } from "react-hook-form";

import { z } from "zod";
import { DesignSystemGallery } from "./design-system-gallery";

interface InvoiceRow {
  number: string;
  customer: string;
  status: "Paid" | "Due" | "Overdue";
  total: Money;
}

const INVOICES: InvoiceRow[] = [
  {
    number: "INV-1042",
    customer: "Acme Bakery",
    status: "Paid",
    total: { amount: "125000", currency: "USD" },
  },
  {
    number: "INV-1043",
    customer: "Lagos Prints",
    status: "Due",
    total: { amount: "4500000000", currency: "USDC" },
  },
  {
    number: "INV-1044",
    customer: "Northwind Cafe",
    status: "Overdue",
    total: { amount: "98050", currency: "USD" },
  },
];

const STATUS_VARIANT = {
  Paid: "secondary",
  Due: "outline",
  Overdue: "destructive",
} as const;

const customerSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters."),
  email: z.email("Enter a valid email address."),
  currency: z.enum(["USD", "USDC"], { error: "Choose a currency." }),
  notes: z.string().max(200, "Keep notes under 200 characters."),
});

type CustomerForm = z.infer<typeof customerSchema>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function CustomerFormDemo() {
  // The gallery renders once per theme panel, so element ids must be unique per instance.
  const idPrefix = useId();
  const form = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: "", email: "", currency: "USD", notes: "" },
  });

  function onSubmit(values: CustomerForm) {
    toast.success("Customer saved", {
      description: `${values.name} · ${values.currency}`,
    });
    form.reset();
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
    >
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${idPrefix}-${field.name}`}>
                Business name
              </FieldLabel>
              <Input
                {...field}
                id={`${idPrefix}-${field.name}`}
                aria-invalid={fieldState.invalid}
                placeholder="Acme Bakery"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${idPrefix}-${field.name}`}>
                Billing email
              </FieldLabel>
              <Input
                {...field}
                id={`${idPrefix}-${field.name}`}
                type="email"
                aria-invalid={fieldState.invalid}
                placeholder="billing@acme.com"
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          name="currency"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${idPrefix}-${field.name}`}>
                Invoice currency
              </FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id={`${idPrefix}-${field.name}`}
                  aria-invalid={fieldState.invalid}
                >
                  <SelectValue placeholder="Choose a currency" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">US Dollar (USD)</SelectItem>
                  <SelectItem value="USDC">
                    USD Coin on Stellar (USDC)
                  </SelectItem>
                </SelectContent>
              </Select>
              <FieldDescription>
                USDC invoices are paid on the Stellar network.
              </FieldDescription>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          name="notes"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${idPrefix}-${field.name}`}>
                Notes
              </FieldLabel>
              <Textarea
                {...field}
                id={`${idPrefix}-${field.name}`}
                aria-invalid={fieldState.invalid}
                placeholder="Net 30. Deliveries on Mondays."
              />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Field orientation="horizontal">
          <Button type="submit">Save customer</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              form.reset();
            }}
          >
            Reset
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}

/** Every @stellaros/ui component with realistic StellarOS content. Rendered once per theme. */
export function ComponentGallery() {
  const disabledInputId = useId();
  return (
    <div className="space-y-12">
      <DesignSystemGallery />
      <p className="border-t pt-8 text-xs font-medium tracking-wider text-muted-foreground uppercase">
        shadcn/ui primitives
      </p>
      <Section title="Button">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="link">Link</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">
            <PlusIcon data-icon="inline-start" />
            New invoice
          </Button>
          <Button size="icon" variant="outline" aria-label="More actions">
            <MoreHorizontalIcon />
          </Button>
          <Button disabled>Disabled</Button>
        </div>
      </Section>

      <Section title="Badge">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Default</Badge>
          <Badge variant="secondary">Paid</Badge>
          <Badge variant="outline">Due</Badge>
          <Badge variant="destructive">Overdue</Badge>
          <Badge variant="ghost">Draft</Badge>
        </div>
      </Section>

      <Section title="Card">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardDescription>Revenue this month</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {formatMoney({ amount: "4825031", currency: "USD" })}
              </CardTitle>
              <CardAction>
                <Badge variant="secondary">
                  <ArrowUpRightIcon />
                  12.4%
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Up from {formatMoney({ amount: "4292210", currency: "USD" })} in
              November.
            </CardContent>
          </Card>
          <Card size="sm">
            <CardHeader>
              <CardTitle>Stellar wallet</CardTitle>
              <CardDescription>Settled USDC balance</CardDescription>
            </CardHeader>
            <CardContent className="text-xl font-semibold tabular-nums">
              {formatMoney({ amount: "18250000000", currency: "USDC" })}
            </CardContent>
            <CardFooter className="justify-end">
              <Button size="sm" variant="outline">
                <SendIcon data-icon="inline-start" />
                Send
              </Button>
            </CardFooter>
          </Card>
        </div>
      </Section>

      <Section title="Table">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {INVOICES.map((invoice) => (
              <TableRow key={invoice.number}>
                <TableCell className="font-medium">{invoice.number}</TableCell>
                <TableCell>{invoice.customer}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[invoice.status]}>
                    {invoice.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(invoice.total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
          </TabsList>
          <TabsContent
            value="overview"
            className="pt-2 text-sm text-muted-foreground"
          >
            A summary of the business at a glance.
          </TabsContent>
          <TabsContent
            value="invoices"
            className="pt-2 text-sm text-muted-foreground"
          >
            3 open invoices.
          </TabsContent>
          <TabsContent
            value="payments"
            className="pt-2 text-sm text-muted-foreground"
          >
            2 payments awaiting approval.
          </TabsContent>
        </Tabs>
        <Tabs defaultValue="all">
          <TabsList variant="line">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="due">Due</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
          </TabsList>
        </Tabs>
      </Section>

      <Section title="Form · Field, Input, Label, Select, Textarea (react-hook-form + zod)">
        <div className="max-w-md">
          <CustomerFormDemo />
        </div>
        <div className="grid max-w-md gap-2">
          <Label htmlFor={disabledInputId}>Disabled input</Label>
          <Input id={disabledInputId} disabled value="Read only" />
        </div>
      </Section>

      <Section title="Avatar · Separator · Skeleton">
        <div className="flex items-center gap-6">
          <Avatar>
            <AvatarFallback>AB</AvatarFallback>
          </Avatar>
          <AvatarGroup>
            <Avatar>
              <AvatarFallback>LP</AvatarFallback>
            </Avatar>
            <Avatar>
              <AvatarFallback>NC</AvatarFallback>
            </Avatar>
            <Avatar>
              <AvatarFallback>MS</AvatarFallback>
            </Avatar>
          </AvatarGroup>
          <Separator orientation="vertical" className="h-8" />
          <span className="text-sm text-muted-foreground">3 team members</span>
        </div>
        <Separator />
        <div className="flex items-center gap-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
      </Section>

      <Section title="Breadcrumb · Sidebar (live in the app shell)">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#">Invoices</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>INV-0042</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </Section>

      <Section title="Command (the ⌘K palette, shown inline)">
        <Command className="max-w-sm rounded-lg border">
          <CommandInput placeholder="Search pages and actions…" />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup heading="Go to">
              <CommandItem>Dashboard</CommandItem>
              <CommandItem>Invoices</CommandItem>
            </CommandGroup>
            <CommandGroup heading="Create">
              <CommandItem>New invoice</CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </Section>

      <Section title="Overlays · Dialog, Sheet, DropdownMenu, Tooltip, Sonner">
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Approve payment</DialogTitle>
                <DialogDescription>
                  The invoice agent prepared a payment of{" "}
                  {formatMoney({ amount: "4500000000", currency: "USDC" })} to
                  Lagos Prints. Nothing is sent until you approve.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => toast.success("Payment approved")}>
                    Approve
                  </Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Open sheet</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>INV-1043</SheetTitle>
                <SheetDescription>
                  Lagos Prints · due in 7 days
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 text-sm text-muted-foreground">
                Invoice details slide in here.
              </div>
              <SheetFooter>
                <Button>Send reminder</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Open menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-48">
              <DropdownMenuLabel>Invoice</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem>
                Duplicate
                <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem>Download PDF</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Void</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline">Hover for tooltip</Button>
            </TooltipTrigger>
            <TooltipContent>
              Settles in about 5 seconds on Stellar
            </TooltipContent>
          </Tooltip>

          <Button
            variant="outline"
            onClick={() =>
              toast("Invoice INV-1044 sent", {
                description: "Northwind Cafe will get a reminder in 3 days.",
                action: { label: "Undo", onClick: () => undefined },
              })
            }
          >
            Show toast
          </Button>
          <Button
            variant="outline"
            onClick={() => toast.error("Payment failed: insufficient USDC")}
          >
            Error toast
          </Button>
        </div>
      </Section>
    </div>
  );
}
