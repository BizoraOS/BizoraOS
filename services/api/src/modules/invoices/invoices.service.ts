import { randomBytes, randomInt } from "node:crypto";
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  type AuditLog,
  BusinessSchema,
  CounterSchema,
  type CreateInvoiceRequest,
  type Invoice,
  type InvoiceList,
  type InvoiceResource,
  InvoiceResourceSchema,
  InvoiceSchema,
  type PaymentCursor,
  type PaymentRef,
  paths,
  WalletSchema,
} from "@stellaros/types";
import { calculateInvoiceTotals, createId } from "@stellaros/utils";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import {
  datesToIsoStrings,
  timestampsToDates,
} from "../../common/firestore/timestamps.js";
import { CustomersService } from "../customers/customers.service.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";

const LIST_LIMIT = 100;
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

@Injectable()
export class InvoicesService {
  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(CustomersService) private readonly customers: CustomersService,
  ) {}

  /** A draft with server-computed totals and the next invoice number. */
  async create(
    context: BusinessContext,
    input: CreateInvoiceRequest,
    actor: string,
  ): Promise<InvoiceResource> {
    const customer = await this.customers.read(context.id, input.customerId);
    const totals = totalsOrThrow(input);
    const now = new Date();
    const id = createId();
    const counterRef = this.db.doc(
      `${paths.inBusiness(context.id, "counters")}/invoiceNumber`,
    );
    const businessRef = this.db.doc(paths.business(context.id));

    const invoice = await this.db.runTransaction(async (transaction) => {
      const [businessSnap, counterSnap] = await Promise.all([
        transaction.get(businessRef),
        transaction.get(counterRef),
      ]);
      const business = BusinessSchema.parse(
        timestampsToDates(businessSnap.data()),
      );
      const counter = counterSnap.exists
        ? CounterSchema.parse(timestampsToDates(counterSnap.data()))
        : { value: 0, createdAt: now, createdBy: actor };
      const next = counter.value + 1;
      const invoice: Invoice = InvoiceSchema.parse({
        number: `${business.invoiceSettings.numberPrefix}-${String(next).padStart(4, "0")}`,
        status: "draft",
        customerId: input.customerId,
        customerSnapshot: {
          name: customer.name,
          companyName: customer.companyName,
          email: customer.email,
          address: customer.address,
        },
        currency: input.currency,
        lineItems: input.lineItems.map((line, index) => ({
          id: createId(8),
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxRateBps: line.taxRateBps,
          productId: null,
          lineTotal: totals.lineTotals[index],
        })),
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        amountPaid: { amount: "0", currency: input.currency },
        amountDue: totals.total,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        paymentReference: null,
        receivingWalletId: null,
        publicLinkId: null,
        pdfPath: null,
        source: "manual",
        agentRunId: null,
        sentAt: null,
        paidAt: null,
        voidedAt: null,
        voidReason: null,
        createdAt: now,
        updatedAt: now,
        createdBy: actor,
        deletedAt: null,
        deletedBy: null,
      });
      transaction.set(counterRef, {
        value: next,
        createdAt: counter.createdAt,
        updatedAt: now,
        createdBy: counter.createdBy,
      });
      transaction.create(this.invoiceRef(context.id, id), invoice);
      return invoice;
    });
    return toResource(id, invoice);
  }

  /** Newest first. Paging is not built yet (nextCursor stays null). */
  async list(context: BusinessContext): Promise<InvoiceList> {
    const snapshot = await this.db
      .collection(paths.inBusiness(context.id, "invoices"))
      .where("deletedAt", "==", null)
      .orderBy("createdAt", "desc")
      .limit(LIST_LIMIT)
      .get();
    return {
      data: snapshot.docs.map((doc) => toResource(doc.id, parse(doc.data()))),
      nextCursor: null,
    };
  }

  async get(
    context: BusinessContext,
    invoiceId: string,
  ): Promise<InvoiceResource> {
    const snapshot = await this.invoiceRef(context.id, invoiceId).get();
    return toResource(invoiceId, liveOrThrow(snapshot.data()));
  }

  /**
   * Marks a draft as sent. A USDC invoice gets a payment reference (its Stellar memo,
   * registered in payment_refs) and the business's receiving wallet, which the payment
   * watcher then follows. Every invoice gets a public payment link id. Email is not sent
   * (out of scope for the hackathon): the owner shares the link.
   */
  async send(
    context: BusinessContext,
    invoiceId: string,
    actor: string,
    requestId: string | null,
  ): Promise<InvoiceResource> {
    const ref = this.invoiceRef(context.id, invoiceId);
    const updated = await this.db.runTransaction(async (transaction) => {
      const invoice = liveOrThrow((await transaction.get(ref)).data());
      if (invoice.status !== "draft") {
        throw new ConflictException({
          code: "INVOICE_NOT_DRAFT",
          message: `${invoice.number} has already been sent.`,
        });
      }
      const now = new Date();
      const audit = { createdAt: now, updatedAt: now, createdBy: actor };
      let paymentReference: string | null = null;
      let receivingWalletId: string | null = null;

      if (invoice.currency === "USDC") {
        const wallet = await this.receivingWallet(transaction, context.id);
        receivingWalletId = wallet.id;
        paymentReference = await this.newPaymentReference(transaction);
        const paymentRef: PaymentRef = {
          businessId: context.id,
          invoiceId,
          walletId: wallet.id,
          ...audit,
        };
        const cursorRef = this.db.doc(paths.paymentCursor(wallet.id));
        const cursorSnap = await transaction.get(cursorRef);
        transaction.create(
          this.db.doc(paths.paymentRef(paymentReference)),
          paymentRef,
        );
        if (!cursorSnap.exists) {
          const cursor: PaymentCursor = {
            businessId: context.id,
            walletId: wallet.id,
            publicKey: wallet.publicKey,
            pagingToken: null,
            ...audit,
          };
          transaction.create(cursorRef, cursor);
        }
      }

      const changes = {
        status: "sent" as const,
        paymentReference,
        receivingWalletId,
        publicLinkId: `pl_${randomBytes(16).toString("base64url")}`,
        sentAt: now,
        updatedAt: now,
      };
      const auditLog: AuditLog = {
        action: "invoice.sent",
        actor,
        actorRole: context.role,
        target: { type: "invoice", id: invoiceId },
        requestId,
        changes: { number: invoice.number, paymentReference },
        ...audit,
      };
      transaction.update(ref, changes);
      transaction.create(
        this.db
          .collection(paths.inBusiness(context.id, "auditLogs"))
          .doc(createId()),
        auditLog,
      );
      return { ...invoice, ...changes };
    });
    return toResource(invoiceId, updated);
  }

  /** The business's active default receiving wallet, or 409 WALLET_NOT_READY. */
  private async receivingWallet(
    transaction: Transaction,
    businessId: string,
  ): Promise<{ id: string; publicKey: string }> {
    const snapshot = await transaction.get(
      this.db
        .collection(paths.inBusiness(businessId, "wallets"))
        .where("isDefaultReceiving", "==", true),
    );
    for (const doc of snapshot.docs) {
      const wallet = WalletSchema.parse(timestampsToDates(doc.data()));
      if (wallet.status === "active" && wallet.deletedAt === null) {
        return { id: doc.id, publicKey: wallet.publicKey };
      }
    }
    throw new ConflictException({
      code: "WALLET_NOT_READY",
      message:
        "Set up your USDC wallet before sending a USDC invoice, so your client has somewhere to pay.",
    });
  }

  /** "SOS-" + 8 characters, unused in payment_refs. */
  private async newPaymentReference(transaction: Transaction): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      let code = "";
      for (let i = 0; i < 8; i++) {
        code += REFERENCE_ALPHABET.charAt(randomInt(REFERENCE_ALPHABET.length));
      }
      const reference = `SOS-${code}`;
      const existing = await transaction.get(
        this.db.doc(paths.paymentRef(reference)),
      );
      if (!existing.exists) return reference;
    }
    throw new Error("Could not find an unused payment reference");
  }

  private invoiceRef(businessId: string, invoiceId: string) {
    return this.db.doc(
      `${paths.inBusiness(businessId, "invoices")}/${invoiceId}`,
    );
  }
}

function totalsOrThrow(input: CreateInvoiceRequest) {
  const mismatch =
    input.lineItems.some(
      (line) => line.unitPrice.currency !== input.currency,
    ) ||
    (input.discount !== undefined &&
      input.discount.currency !== input.currency);
  if (mismatch) {
    throw new UnprocessableEntityException({
      code: "CURRENCY_MISMATCH",
      message: `Every amount must be in ${input.currency}.`,
    });
  }
  try {
    return calculateInvoiceTotals(
      input.currency,
      input.lineItems,
      input.discount,
    );
  } catch (error) {
    if (error instanceof RangeError) {
      throw new HttpException(
        { code: "VALIDATION_FAILED", message: error.message },
        HttpStatus.BAD_REQUEST,
      );
    }
    throw error;
  }
}

export function parse(data: unknown): Invoice {
  return InvoiceSchema.parse(timestampsToDates(data));
}

function liveOrThrow(data: unknown): Invoice {
  const invoice = data === undefined ? null : parse(data);
  if (invoice?.deletedAt !== null) {
    throw new NotFoundException({
      code: "NOT_FOUND",
      message: "This invoice doesn't exist",
    });
  }
  return invoice;
}

export function toResource(id: string, invoice: Invoice): InvoiceResource {
  return InvoiceResourceSchema.parse({
    id,
    ...(datesToIsoStrings(invoice) as object),
  });
}
