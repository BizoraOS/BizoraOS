import { Module } from "@nestjs/common";
import { PaymentWatcher } from "./payment-watcher.service.js";
import { PaymentsService } from "./payments.service.js";

@Module({
  providers: [PaymentsService, PaymentWatcher],
  exports: [PaymentsService],
})
export class PaymentsModule {}
