import {
  type CreateCustomerRequest,
  type CustomerList,
  CustomerListSchema,
  type CustomerResource,
  CustomerResourceSchema,
} from "@stellaros/types";
import { apiFetch } from "./client";

export function listCustomers(businessId: string): Promise<CustomerList> {
  return apiFetch("/v1/customers", { businessId, schema: CustomerListSchema });
}

export function createCustomer(
  businessId: string,
  input: CreateCustomerRequest,
): Promise<CustomerResource> {
  return apiFetch("/v1/customers", {
    method: "POST",
    businessId,
    body: input,
    schema: CustomerResourceSchema,
  });
}
