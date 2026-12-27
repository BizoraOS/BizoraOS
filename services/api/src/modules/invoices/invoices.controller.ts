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
  CreateInvoiceRequestSchema,
  type InvoiceList,
  type InvoiceResource,
  SendInvoiceRequestSchema,
} from "@stellaros/types";
import type { Request } from "express";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { IdParamsDto } from "../../common/pipes/id-params.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { InvoicesService } from "./invoices.service.js";

class CreateInvoiceDto extends zodDto(CreateInvoiceRequestSchema) {}
class SendInvoiceDto extends zodDto(SendInvoiceRequestSchema) {}

@ApiTags("invoices")
@ApiBearerAuth()
@Controller("v1/invoices")
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @Roles("member")
  list(@CurrentBusiness() business: BusinessContext): Promise<InvoiceList> {
    return this.invoices.list(business);
  }

  @Post()
  @Roles("member")
  @HttpCode(201)
  create(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateInvoiceDto,
  ): Promise<InvoiceResource> {
    return this.invoices.create(business, body, user.uid);
  }

  @Get(":id")
  @Roles("member")
  get(
    @CurrentBusiness() business: BusinessContext,
    @Param() { id }: IdParamsDto,
  ): Promise<InvoiceResource> {
    return this.invoices.get(business, id);
  }

  @Post(":id/send")
  @Roles("member")
  @HttpCode(200)
  send(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Param() { id }: IdParamsDto,
    // Validated; the message is for the email, which isn't sent yet.
    @Body() _body: SendInvoiceDto,
    @Req() request: Request,
  ): Promise<InvoiceResource> {
    return this.invoices.send(
      business,
      id,
      user.uid,
      typeof request.id === "string" ? request.id : null,
    );
  }
}
