import {
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  buildSep7PayUri,
  fromStroops,
  getNetworkConfig,
  type NetworkConfig,
  USDC_CODE,
  USDC_ISSUERS,
} from "@stellaros/stellar";
import {
  BusinessSchema,
  type Invoice,
  type PublicInvoice,
  PublicInvoiceSchema,
  type PublicInvoiceStatus,
  paths,
  WalletSchema,
} from "@stellaros/types";
import type { Firestore } from "firebase-admin/firestore";
import { timestampsToDates } from "../../common/firestore/timestamps.js";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { parse as parseInvoice } from "../invoices/invoices.service.js";
import { PaymentsService } from "../payments/payments.service.js";

interface FoundInvoice {
  businessId: string;
  invoiceId: string;
  invoice: Invoice;
}

/**
 * The payer-facing view of an invoice, found by its unguessable publicLinkId. Returns
 * only what a payer needs: never the customer's email, notes or internal ids.
 */
@Injectable()
export class PublicPayService {
  private readonly network: NetworkConfig;

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
  ) {
    this.network = getNetworkConfig(config.STELLAR_NETWORK);
  }

  async get(publicLinkId: string): Promise<PublicInvoice> {
    const { businessId, invoice } = await this.find(publicLinkId);
    const business = BusinessSchema.parse(
      timestampsToDates(
        (await this.db.doc(paths.business(businessId)).get()).data(),
      ),
    );
    return PublicInvoiceSchema.parse({
      businessName: business.name,
      // Logos live in Cloud Storage, which isn't available yet.
      logoUrl: null,
      number: invoice.number,
      customerName:
        invoice.customerSnapshot.companyName ?? invoice.customerSnapshot.name,
      lineItems: invoice.lineItems.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
      subtotal: invoice.subtotal,
      discountTotal: invoice.discountTotal,
      taxTotal: invoice.taxTotal,
      total: invoice.total,
      amountPaid: invoice.amountPaid,
      amountDue: invoice.amountDue,
      currency: invoice.currency,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
      payment: await this.paymentDetails(businessId, invoice),
    });
  }

  async status(publicLinkId: string): Promise<PublicInvoiceStatus> {
    const { invoice } = await this.find(publicLinkId);
    return {
      status: invoice.status,
      amountPaid: invoice.amountPaid,
      amountDue: invoice.amountDue,
      paidAt: invoice.paidAt?.toISOString() ?? null,
    };
  }

  /** "I've paid": checks this invoice's wallet on Horizon now instead of waiting. */
  async check(publicLinkId: string): Promise<void> {
    const { invoice } = await this.find(publicLinkId);
    if (invoice.receivingWalletId !== null) {
      await this.payments.syncWallet(invoice.receivingWalletId);
    }
  }

  private async paymentDetails(
    businessId: string,
    invoice: Invoice,
  ): Promise<PublicInvoice["payment"]> {
    if (
      invoice.currency !== USDC_CODE ||
      invoice.paymentReference === null ||
      invoice.receivingWalletId === null
    ) {
      return null;
    }
    const walletSnap = await this.db
      .doc(
        `${paths.inBusiness(businessId, "wallets")}/${invoice.receivingWalletId}`,
      )
      .get();
    if (!walletSnap.exists) return null;
    const wallet = WalletSchema.parse(timestampsToDates(walletSnap.data()));
    const amount = fromStroops(invoice.amountDue.amount);
    const assetIssuer = USDC_ISSUERS[this.network.network];
    return {
      network: this.network.network,
      networkPassphrase: this.network.networkPassphrase,
      destination: wallet.publicKey,
      assetCode: USDC_CODE,
      assetIssuer,
      memo: invoice.paymentReference,
      amount,
      sep7Uri: buildSep7PayUri({
        destination: wallet.publicKey,
        amount,
        assetCode: USDC_CODE,
        assetIssuer,
        memo: invoice.paymentReference,
        networkPassphrase: this.network.networkPassphrase,
      }),
    };
  }

  /** The live, sent invoice with this link; 404 otherwise, 410 if voided. */
  private async find(publicLinkId: string): Promise<FoundInvoice> {
    const snapshot = await this.db
      .collectionGroup("invoices")
      .where("publicLinkId", "==", publicLinkId)
      .limit(1)
      .get();
    const doc = snapshot.docs[0];
    const businessId = doc?.ref.parent.parent?.id;
    const invoice = doc === undefined ? null : parseInvoice(doc.data());
    if (
      doc === undefined ||
      businessId === undefined ||
      invoice?.deletedAt !== null
    ) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "We couldn't find this invoice. Check the link you were sent.",
      });
    }
    if (invoice.status === "void") {
      throw new GoneException({
        code: "INVOICE_VOID",
        message: `${invoice.number} was cancelled and can't be paid.`,
      });
    }
    return { businessId, invoiceId: doc.id, invoice };
  }
}
