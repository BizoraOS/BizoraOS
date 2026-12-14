import { Body, Controller, HttpCode, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type BusinessResource,
  LogoUploadRequestSchema,
  type LogoUploadResponse,
  SetLogoRequestSchema,
} from "@stellaros/types";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { SettingsService } from "./settings.service.js";

class LogoUploadDto extends zodDto(LogoUploadRequestSchema) {}
class SetLogoDto extends zodDto(SetLogoRequestSchema) {}

@ApiTags("settings")
@ApiBearerAuth()
@Controller("v1/settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Post("logo-upload")
  @HttpCode(200)
  @Roles("admin")
  createLogoUpload(
    @CurrentBusiness() business: BusinessContext,
    @Body() body: LogoUploadDto,
  ): Promise<LogoUploadResponse> {
    return this.settings.createLogoUpload(business, body);
  }

  @Put("logo")
  @Roles("admin")
  setLogo(
    @CurrentBusiness() business: BusinessContext,
    @Body() body: SetLogoDto,
  ): Promise<BusinessResource> {
    return this.settings.setLogo(business, body.path);
  }
}
