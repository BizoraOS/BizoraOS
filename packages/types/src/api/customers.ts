import { z } from "zod";
import { CustomerSchema } from "../firestore/customers.js";
import { apiResource } from "./resource.js";

/** POST /v1/customers. Name and email are enough; the rest is optional. */
export const CreateCustomerRequestSchema = z.strictObject({
  name: CustomerSchema.shape.name,
  email: CustomerSchema.shape.email,
  companyName: CustomerSchema.shape.companyName.optional(),
  phone: CustomerSchema.shape.phone.optional(),
  address: CustomerSchema.shape.address.optional(),
  country: CustomerSchema.shape.country.optional(),
  taxId: CustomerSchema.shape.taxId.optional(),
  defaultCurrency: CustomerSchema.shape.defaultCurrency.optional(),
  notes: CustomerSchema.shape.notes.optional(),
});
export type CreateCustomerRequest = z.infer<typeof CreateCustomerRequestSchema>;

export const CustomerResourceSchema = apiResource(CustomerSchema);
export type CustomerResource = z.infer<typeof CustomerResourceSchema>;

/** GET /v1/customers */
export const CustomerListSchema = z.object({
  data: z.array(CustomerResourceSchema),
  nextCursor: z.string().nullable(),
});
export type CustomerList = z.infer<typeof CustomerListSchema>;
