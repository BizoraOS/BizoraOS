import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  type CreateCustomerRequest,
  type Customer,
  type CustomerList,
  type CustomerResource,
  CustomerResourceSchema,
  CustomerSchema,
  paths,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import type { Firestore } from "firebase-admin/firestore";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";

/** Customers listed at once; paging comes with search (nextCursor stays null). */
const LIST_LIMIT = 200;

@Injectable()
export class CustomersService {
  constructor(@Inject(FIRESTORE) private readonly db: Firestore) {}

  async create(
    context: BusinessContext,
    input: CreateCustomerRequest,
    actor: string,
  ): Promise<CustomerResource> {
    const id = createId();
    const now = new Date();
    const customer: Customer = CustomerSchema.parse({
      name: input.name,
      nameLower: input.name.toLowerCase(),
      companyName: input.companyName ?? null,
      email: input.email,
      phone: input.phone ?? null,
      address: input.address ?? null,
      country: input.country ?? null,
      taxId: input.taxId ?? null,
      defaultCurrency: input.defaultCurrency ?? null,
      notes: input.notes ?? null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      deletedAt: null,
      deletedBy: null,
    });
    await this.collection(context.id).doc(id).create(customer);
    return toResource(id, customer);
  }

  /** Live, unarchived customers by name. */
  async list(context: BusinessContext): Promise<CustomerList> {
    const snapshot = await this.collection(context.id)
      .where("deletedAt", "==", null)
      .orderBy("nameLower")
      .limit(LIST_LIMIT)
      .get();
    return {
      data: snapshot.docs
        .map((doc) => ({ id: doc.id, customer: parse(doc.data()) }))
        .filter(({ customer }) => customer.archivedAt === null)
        .map(({ id, customer }) => toResource(id, customer)),
      nextCursor: null,
    };
  }

  /** The live customer, or 404 CUSTOMER_NOT_FOUND. */
  async read(businessId: string, customerId: string): Promise<Customer> {
    const snapshot = await this.collection(businessId).doc(customerId).get();
    const customer = snapshot.exists ? parse(snapshot.data()) : null;
    if (customer?.deletedAt !== null) {
      throw new NotFoundException({
        code: "CUSTOMER_NOT_FOUND",
        message: "This customer doesn't exist",
      });
    }
    return customer;
  }

  async get(
    context: BusinessContext,
    customerId: string,
  ): Promise<CustomerResource> {
    return toResource(customerId, await this.read(context.id, customerId));
  }

  private collection(businessId: string) {
    return this.db.collection(paths.inBusiness(businessId, "customers"));
  }
}

function parse(data: unknown): Customer {
  return CustomerSchema.parse(timestampsToDates(data));
}

function toResource(id: string, customer: Customer): CustomerResource {
  return CustomerResourceSchema.parse({
    id,
    ...(datesToIsoStrings(customer) as object),
  });
}
