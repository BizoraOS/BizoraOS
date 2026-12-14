import { Module } from "@nestjs/common";
import { MeModule } from "../me/me.module.js";
import { BusinessesController } from "./businesses.controller.js";
import { BusinessesService } from "./businesses.service.js";
import { SettingsController } from "./settings.controller.js";
import { SettingsService } from "./settings.service.js";

@Module({
  imports: [MeModule],
  controllers: [BusinessesController, SettingsController],
  providers: [BusinessesService, SettingsService],
})
export class BusinessesModule {}
