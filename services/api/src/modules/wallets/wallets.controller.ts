import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  ConnectChallengeRequestSchema,
  type ConnectChallengeResponse,
  ConnectWalletRequestSchema,
  CreateWalletRequestSchema,
  type WalletList,
  type WalletResource,
} from "@stellaros/types";
import type { Request } from "express";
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
class ConnectChallengeDto extends zodDto(ConnectChallengeRequestSchema) {}
class ConnectWalletDto extends zodDto(ConnectWalletRequestSchema) {}

/** Owners only (ADR 0008). Responses carry public data only, never key material. */
@ApiTags("wallets")
@ApiBearerAuth()
@Controller("v1/wallets")
export class WalletsController {
  constructor(
    @Inject(WalletsService) private readonly wallets: WalletsService,
  ) {}

  @Get()
  @Roles("owner")
  list(@CurrentBusiness() business: BusinessContext): Promise<WalletList> {
    return this.wallets.list(business);
  }

  /** Managed (custodial) wallet, funded and trusting USDC on testnet. */
  @Post()
  @Roles("owner")
  @Sensitive()
  @HttpCode(201)
  create(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateWalletDto,
    @Req() request: Request,
  ): Promise<WalletResource> {
    return this.wallets.createManaged(
      business,
      user,
      body.label,
      requestIdOf(request),
    );
  }

  @Post("connect/challenge")
  @Roles("owner")
  @Sensitive()
  @HttpCode(201)
  challenge(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: ConnectChallengeDto,
  ): Promise<ConnectChallengeResponse> {
    return this.wallets.createChallenge(business, user, body);
  }

  /** A non-custodial wallet such as Freighter, once it has signed the challenge. */
  @Post("connect")
  @Roles("owner")
  @Sensitive()
  @HttpCode(201)
  connect(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: ConnectWalletDto,
    @Req() request: Request,
  ): Promise<WalletResource> {
    return this.wallets.connect(business, user, body, requestIdOf(request));
  }
}

function requestIdOf(request: Request): string | null {
  return typeof request.id === "string" ? request.id : null;
}
