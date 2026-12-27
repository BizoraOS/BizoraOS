import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";
import { PaymentsService } from "./payments.service.js";

/**
 * Polls Horizon for every watched wallet every PAYMENT_WATCHER_INTERVAL_MS (0 turns it
 * off). It runs inside the API process, not as a separate job, so it needs no Cloud Run
 * or scheduler. Each wallet resumes from its stored paging token, so a restart or a
 * sleeping host misses nothing: the first tick after waking catches up.
 */
@Injectable()
export class PaymentWatcher
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PaymentWatcher.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.PAYMENT_WATCHER_INTERVAL_MS;
    if (interval === 0) return;
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref();
    this.logger.log({ intervalMs: interval }, "Payment watcher started");
  }

  onApplicationShutdown(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  /** One pass over every watched wallet. Skipped while the previous pass runs. */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const wallets = await this.payments.watchedWallets();
      await Promise.all(
        wallets.map((wallet) =>
          this.payments.syncWallet(wallet.walletId).catch((error: unknown) => {
            this.logger.warn(
              { err: error, walletId: wallet.walletId },
              "Payment sync failed; retrying next tick",
            );
          }),
        ),
      );
    } catch (error) {
      this.logger.warn({ err: error }, "Payment watcher tick failed");
    } finally {
      this.ticking = false;
    }
  }
}
