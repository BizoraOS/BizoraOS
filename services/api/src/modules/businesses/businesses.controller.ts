import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type BusinessResource,
  CreateBusinessRequestSchema,
  UpdateOnboardingRequestSchema,
} from "@stellaros/types";
import type { Request } from "express";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { SignedIn } from "../../common/decorators/signed-in.decorator.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { BusinessesService } from "./businesses.service.js";

class CreateBusinessDto extends zodDto(CreateBusinessRequestSchema) {}
class UpdateOnboardingDto extends zodDto(UpdateOnboardingRequestSchema) {}

@ApiTags("businesses")
@ApiBearerAuth()
@Controller("v1/businesses")
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService) {}

  /** Any signed-in user; no X-Business-Id. The caller becomes the owner. */
  @Post()
  @SignedIn()
  @HttpCode(201)
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateBusinessDto,
    @Req() request: Request,
  ): Promise<BusinessResource> {
    return this.businesses.create(
      user,
      body,
      typeof request.id === "string" ? request.id : null,
    );
  }

  @Get("current")
  @Roles("member")
  getCurrent(
    @CurrentBusiness() business: BusinessContext,
  ): Promise<BusinessResource> {
    return this.businesses.getCurrent(business);
  }

  @Patch("current/onboarding")
  @Roles("owner")
  updateOnboarding(
    @CurrentBusiness() business: BusinessContext,
    @Body() body: UpdateOnboardingDto,
  ): Promise<BusinessResource> {
    return this.businesses.updateOnboarding(business, body);
  }
}
