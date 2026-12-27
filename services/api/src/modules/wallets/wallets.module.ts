import { Module } from "@nestjs/common";
import { WalletKeyVault } from "./wallet-key-vault.service.js";
import { WalletsController } from "./wallets.controller.js";
import { WalletsService } from "./wallets.service.js";

@Module({
  controllers: [WalletsController],
  providers: [WalletsService, WalletKeyVault],
  exports: [WalletsService],
})
export class WalletsModule {}
