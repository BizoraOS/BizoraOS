"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type BusinessGoal,
  BusinessGoalSchema,
  type BusinessResource,
  TeamSizeSchema,
} from "@stellaros/types";
import { Button } from "@stellaros/ui/components/button";
import { Checkbox } from "@stellaros/ui/components/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@stellaros/ui/components/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stellaros/ui/components/select";
import { Loader2Icon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { updateOnboarding } from "@/lib/api/businesses";
import { apiErrorMessage } from "@/lib/api/error-message";
import { GOALS, TEAM_SIZES } from "./options";

const teamSchema = z.object({
  teamSize: z
    .string()
    .min(1, "Choose how many people work in the business.")
    .pipe(TeamSizeSchema),
  goals: z
    .array(BusinessGoalSchema)
    .min(1, "Pick at least one. You can do the rest later."),
});
type TeamValues = z.input<typeof teamSchema>;

/** Step 2. Saves team size and goals, which order the dashboard's next steps. */
export function TeamStep({
  business,
  onSaved,
}: {
  business: BusinessResource;
  onSaved: (business: BusinessResource) => void;
}) {
  const id = useId();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const form = useForm<TeamValues, unknown, z.output<typeof teamSchema>>({
    resolver: zodResolver(teamSchema),
    defaultValues: {
      teamSize: business.teamSize ?? "",
      goals: business.goals.length > 0 ? business.goals : ["invoicing"],
    },
  });

  async function submit(values: z.output<typeof teamSchema>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      onSaved(
        await updateOnboarding(business.id, {
          step: "payments",
          teamSize: values.teamSize,
          goals: values.goals,
        }),
      );
    } catch (error) {
      setFormError(
        apiErrorMessage(error, "We couldn't save your answers. Try again."),
      );
      setSubmitting(false);
      inFlight.current = false;
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          How will you use StellarOS?
        </h1>
        <p className="text-sm text-muted-foreground">
          We&apos;ll set up your dashboard around what matters to you first.
        </p>
      </div>

      <form
        noValidate
        aria-label="Team and goals"
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
      >
        <FieldGroup>
          <Controller
            name="teamSize"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-size`}>
                  How many people work in {business.name}?
                </FieldLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={submitting}
                >
                  <SelectTrigger
                    id={`${id}-size`}
                    ref={field.ref}
                    className="h-11 w-full"
                    aria-invalid={fieldState.invalid}
                  >
                    <SelectValue placeholder="Choose one" />
                  </SelectTrigger>
                  <SelectContent>
                    {TEAM_SIZES.map((size) => (
                      <SelectItem key={size.value} value={size.value}>
                        {size.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            name="goals"
            control={form.control}
            render={({ field, fieldState }) => (
              <FieldSet data-invalid={fieldState.invalid}>
                <FieldLegend variant="label">
                  What do you want to do first?
                </FieldLegend>
                <FieldDescription>Pick as many as you like.</FieldDescription>
                {GOALS.map((goal) => {
                  const checked = field.value.includes(goal.value);
                  const toggle = (on: boolean) => {
                    const next: BusinessGoal[] = on
                      ? [...field.value, goal.value]
                      : field.value.filter((value) => value !== goal.value);
                    field.onChange(next);
                  };
                  return (
                    <Field key={goal.value} orientation="horizontal">
                      <Checkbox
                        id={`${id}-${goal.value}`}
                        checked={checked}
                        disabled={submitting}
                        onCheckedChange={(state) => {
                          toggle(state === true);
                        }}
                        aria-invalid={fieldState.invalid}
                      />
                      <div className="flex flex-col gap-0.5">
                        <FieldLabel htmlFor={`${id}-${goal.value}`}>
                          {goal.label}
                        </FieldLabel>
                        <FieldDescription>{goal.description}</FieldDescription>
                      </div>
                    </Field>
                  );
                })}
                <FieldError errors={[fieldState.error]} />
              </FieldSet>
            )}
          />

          <FieldError>{formError}</FieldError>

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
        </FieldGroup>
      </form>
    </div>
  );
}
