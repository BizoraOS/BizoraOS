import { Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { PublicInvoice, PublicInvoiceStatus } from "@stellaros/types";
import { z } from "zod";
import { Public } from "../../common/decorators/public.decorator.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { PublicPayService } from "./public-pay.service.js";

class PublicLinkParamsDto extends zodDto(
  z.strictObject({
    publicLinkId: z
      .string()
      .regex(/^pl_[A-Za-z0-9_-]{10,60}$/, "Invalid payment link"),
  }),
) {}

/** The payment page's API: no account, tighter per-IP limits (docs/api/api-spec.md). */
@ApiTags("public")
@Controller("v1/public/pay")
@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
export class PublicPayController {
  constructor(private readonly pay: PublicPayService) {}

  @Get(":publicLinkId")
  get(@Param() { publicLinkId }: PublicLinkParamsDto): Promise<PublicInvoice> {
    return this.pay.get(publicLinkId);
  }

  @Get(":publicLinkId/status")
  // The page polls this while the payer pays.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  status(
    @Param() { publicLinkId }: PublicLinkParamsDto,
  ): Promise<PublicInvoiceStatus> {
    return this.pay.status(publicLinkId);
  }

  @Post(":publicLinkId/check")
  @HttpCode(202)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  async check(@Param() { publicLinkId }: PublicLinkParamsDto): Promise<void> {
    await this.pay.check(publicLinkId);
  }
}
