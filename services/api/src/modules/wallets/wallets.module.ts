import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { SigningService } from "./signing.service.js";
import { StellarNetworkService } from "./stellar-network.service.js";
import { WalletsController } from "./wallets.controller.js";
import { WalletsService } from "./wallets.service.js";

/** SigningService is not exported: nothing outside this module decrypts a key. */
@Module({
  imports: [AuditModule],
  controllers: [WalletsController],
  providers: [WalletsService, SigningService, StellarNetworkService],
})
export class WalletsModule {}
