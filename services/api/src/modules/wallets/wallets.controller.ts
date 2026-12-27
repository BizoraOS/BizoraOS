import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  CreateWalletRequestSchema,
  type WalletList,
  type WalletResource,
} from "@stellaros/types";
import type { Request } from "express";
import { z } from "zod";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { Sensitive } from "../../common/decorators/sensitive.decorator.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { WalletsService } from "./wallets.service.js";

class CreateWalletDto extends zodDto(CreateWalletRequestSchema) {}
class WalletParamsDto extends zodDto(
  z.strictObject({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/, "Invalid id"),
  }),
) {}

@ApiTags("wallets")
@ApiBearerAuth()
@Controller("v1/wallets")
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  /** 202: the wallet is set up on Stellar in the background (status "provisioning"). */
  @Post()
  @Roles("owner")
  @Sensitive()
  @HttpCode(202)
  create(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateWalletDto,
    @Req() request: Request,
  ): Promise<WalletResource> {
    return this.wallets.create(
      business,
      body,
      user.uid,
      typeof request.id === "string" ? request.id : null,
    );
  }

  @Get()
  @Roles("admin")
  list(@CurrentBusiness() business: BusinessContext): Promise<WalletList> {
    return this.wallets.list(business);
  }

  @Get(":id")
  @Roles("admin")
  get(
    @CurrentBusiness() business: BusinessContext,
    @Param() { id }: WalletParamsDto,
  ): Promise<WalletResource> {
    return this.wallets.get(business, id);
  }

  @Post(":id/refresh")
  @Roles("admin")
  @HttpCode(200)
  refresh(
    @CurrentBusiness() business: BusinessContext,
    @Param() { id }: WalletParamsDto,
  ): Promise<WalletResource> {
    return this.wallets.refresh(business, id);
  }
}
