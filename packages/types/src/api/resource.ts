import { z } from "zod";

/** A document field as the API sends it: dates become ISO 8601 strings. */
type ApiField<T> = T extends z.ZodDate
  ? z.ZodISODateTime
  : T extends z.ZodNullable<z.ZodDate>
    ? z.ZodNullable<z.ZodISODateTime>
    : T;

export type ApiResourceShape<S extends z.ZodRawShape> = {
  id: z.ZodString;
} & { [K in keyof S]: ApiField<S[K]> };

/**
 * A Firestore document schema as an API response (docs/api/api-spec.md, Responses):
 * adds `id` and swaps every `z.date()` (also nullable) for `z.iso.datetime()`.
 *   const InvoiceResource = apiResource(InvoiceSchema);
 */
export function apiResource<S extends z.ZodRawShape>(
  schema: z.ZodObject<S>,
): z.ZodObject<ApiResourceShape<S>> {
  const shape: Record<string, z.ZodType> = { id: z.string() };
  for (const [key, field] of Object.entries(schema.shape)) {
    if (field instanceof z.ZodDate) {
      shape[key] = z.iso.datetime();
    } else if (
      field instanceof z.ZodNullable &&
      field.unwrap() instanceof z.ZodDate
    ) {
      shape[key] = z.iso.datetime().nullable();
    } else {
      shape[key] = field as z.ZodType;
    }
  }
  // ZodRawShape holds core types; every schema in this repo is a classic z.ZodType.
  // The loop builds exactly the mapped type above.
  return z.object(shape) as unknown as z.ZodObject<ApiResourceShape<S>>;
}
