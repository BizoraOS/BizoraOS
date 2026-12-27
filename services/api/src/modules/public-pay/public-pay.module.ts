import { Module } from "@nestjs/common";
import { PaymentsModule } from "../payments/payments.module.js";
import { PublicPayController } from "./public-pay.controller.js";
import { PublicPayService } from "./public-pay.service.js";

@Module({
  imports: [PaymentsModule],
  controllers: [PublicPayController],
  providers: [PublicPayService],
})
export class PublicPayModule {}
