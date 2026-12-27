import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  createHorizonServer,
  getNetworkConfig,
  type IncomingPayment,
  listPayments,
  type NetworkConfig,
  USDC_CODE,
  USDC_ISSUERS,
} from "@stellaros/stellar";
import {
  type Invoice,
  InvoiceSchema,
  type Money,
  type Payment,
  type PaymentCursor,
  PaymentCursorSchema,
  PaymentRefSchema,
  paths,
  StellarPublicKeySchema,
  type Transaction as LedgerTransaction,
} from "@stellaros/types";
import { addMoney, compareMoney, subtractMoney } from "@stellaros/utils";
import type { Firestore } from "firebase-admin/firestore";
import { timestampsToDates } from "../../common/firestore/timestamps.js";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";

/** Invoice statuses that can still receive a payment. */
const PAYABLE = new Set<Invoice["status"]>([
  "sent",
  "partially_paid",
  "overdue",
]);

/**
 * Applies incoming USDC payments to invoices (docs/architecture/system-architecture.md
 * §6). Every path (the polling watcher, the payment page's "check now") goes through
 * syncWallet, which reads Horizon from the wallet's stored paging token.
 *
 * Idempotent: a payment's documents are keyed by the Horizon operation id and written
 * in one transaction only if its transactions/{id} document doesn't exist yet, so
 * replays and overlapping syncs never record a payment twice.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly network: NetworkConfig;
  /** Syncs in progress per wallet in this process, so they don't overlap. */
  private readonly syncing = new Map<string, Promise<number>>();

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.network = getNetworkConfig(config.STELLAR_NETWORK);
  }

  /** Every wallet the watcher follows (those that have sent a USDC invoice). */
  async watchedWallets(): Promise<PaymentCursor[]> {
    const snapshot = await this.db.collection("payment_cursors").get();
    return snapshot.docs.map((doc) =>
      PaymentCursorSchema.parse(timestampsToDates(doc.data())),
    );
  }

  /** Applies everything new on this wallet; returns how many payments were recorded. */
  syncWallet(walletId: string): Promise<number> {
    const running = this.syncing.get(walletId);
    if (running !== undefined) return running;
    const task = this.runSync(walletId).finally(() => {
      this.syncing.delete(walletId);
    });
    this.syncing.set(walletId, task);
    return task;
  }

  private async runSync(walletId: string): Promise<number> {
    const cursorRef = this.db.doc(paths.paymentCursor(walletId));
    const snapshot = await cursorRef.get();
    if (!snapshot.exists) return 0;
    const cursor = PaymentCursorSchema.parse(
      timestampsToDates(snapshot.data()),
    );
    const horizon = createHorizonServer(this.network);

    let pagingToken = cursor.pagingToken;
    let recorded = 0;
    for (;;) {
      const page = await listPayments(horizon, cursor.publicKey, pagingToken);
      for (const payment of page.payments) {
        if (await this.apply(cursor, payment)) recorded++;
      }
      if (page.nextCursor === pagingToken) break;
      pagingToken = page.nextCursor;
      await cursorRef.update({ pagingToken, updatedAt: new Date() });
    }
    return recorded;
  }

  /** Records one payment. False if it isn't USDC into this wallet, or was recorded before. */
  private async apply(
    cursor: PaymentCursor,
    incoming: IncomingPayment,
  ): Promise<boolean> {
    if (
      !incoming.isIncoming ||
      incoming.amount === null ||
      incoming.assetCode !== USDC_CODE ||
      incoming.assetIssuer !== USDC_ISSUERS[this.network.network]
    ) {
      return false; // Dust, spam assets, XLM, outgoing operations.
    }
    const amount: Money = { amount: incoming.amount, currency: USDC_CODE };
    const { businessId, walletId } = cursor;
    const id = incoming.operationId;
    const paymentRef = this.db.doc(
      `${paths.inBusiness(businessId, "payments")}/${id}`,
    );
    // Always written for an applied payment, so its existence means "done".
    const ledgerRef = this.db.doc(
      `${paths.inBusiness(businessId, "transactions")}/${id}`,
    );

    const result = await this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(ledgerRef)).exists) return null;

      // Match by memo: payment_refs/{memo} -> invoice, only within this wallet's business.
      let invoiceId: string | null = null;
      let invoice: Invoice | null = null;
      if (incoming.memo !== null && /^SOS-[A-Z0-9]{8}$/.test(incoming.memo)) {
        const refSnap = await transaction.get(
          this.db.doc(paths.paymentRef(incoming.memo)),
        );
        const ref = refSnap.exists
          ? PaymentRefSchema.parse(timestampsToDates(refSnap.data()))
          : null;
        if (ref?.businessId === businessId && ref.walletId === walletId) {
          const invoiceSnap = await transaction.get(this.invoiceRef(ref));
          if (invoiceSnap.exists) {
            invoiceId = ref.invoiceId;
            invoice = InvoiceSchema.parse(
              timestampsToDates(invoiceSnap.data()),
            );
          }
        }
      }

      const now = new Date();
      const audit = {
        createdAt: now,
        updatedAt: now,
        createdBy: "system:payments-watcher",
      };
      let matchStatus: Payment["matchStatus"] = "unmatched";
      if (
        invoice !== null &&
        invoiceId !== null &&
        invoice.currency === USDC_CODE &&
        (PAYABLE.has(invoice.status) || invoice.status === "paid")
      ) {
        const amountPaid = addMoney(invoice.amountPaid, amount);
        const overpaid = compareMoney(amountPaid, invoice.total) > 0;
        const fullyPaid = compareMoney(amountPaid, invoice.total) >= 0;
        matchStatus = overpaid ? "overpaid" : "matched";
        transaction.update(this.invoiceRef({ businessId, invoiceId }), {
          amountPaid,
          amountDue: fullyPaid
            ? { amount: "0", currency: USDC_CODE }
            : subtractMoney(invoice.total, amountPaid),
          status: fullyPaid ? "paid" : "partially_paid",
          paidAt: fullyPaid ? (invoice.paidAt ?? incoming.createdAt) : null,
          updatedAt: now,
        });
      } else {
        invoiceId = null; // Unknown or unpayable invoice: the Unmatched queue.
      }

      const from = StellarPublicKeySchema.safeParse(incoming.from);
      const ledgerTransaction: LedgerTransaction = {
        walletId,
        direction: "incoming",
        kind: "payment_received",
        status: "confirmed",
        amount,
        fee: null,
        counterparty: from.success ? from.data : null,
        memo: incoming.memo,
        unsignedXdr: null,
        proposalHash: null,
        proposedBy: null,
        approvedBy: null,
        approvedAt: null,
        txHash: incoming.txHash,
        ledger: null,
        submittedAt: null,
        confirmedAt: incoming.createdAt,
        failureReason: null,
        ...audit,
      };
      transaction.create(ledgerRef, ledgerTransaction);
      // A sender that isn't a plain G… account (e.g. muxed M…) can't be stored on a
      // payment; the transaction above still records the money.
      if (!from.success)
        return { matchStatus, invoiceId, skippedPayment: true };

      const payment: Payment = {
        invoiceId,
        customerId: invoice?.customerId ?? null,
        walletId,
        transactionId: id,
        amount,
        matchStatus,
        stellarOperationId: id,
        txHash: incoming.txHash,
        fromAccount: from.data,
        memo: incoming.memo,
        receivedAt: incoming.createdAt,
        assignedBy: null,
        assignedAt: null,
        ...audit,
      };
      transaction.create(paymentRef, payment);
      return { matchStatus, invoiceId, skippedPayment: false };
    });

    if (result === null) return false;
    this.logger.log(
      { businessId, walletId, operationId: id, ...result },
      "Payment recorded",
    );
    return true;
  }

  private invoiceRef(ref: { businessId: string; invoiceId: string }) {
    return this.db.doc(
      `${paths.inBusiness(ref.businessId, "invoices")}/${ref.invoiceId}`,
    );
  }
}
