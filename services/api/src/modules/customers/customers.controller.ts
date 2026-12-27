import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  CreateCustomerRequestSchema,
  type CustomerList,
  type CustomerResource,
} from "@stellaros/types";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { IdParamsDto } from "../../common/pipes/id-params.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { CustomersService } from "./customers.service.js";

class CreateCustomerDto extends zodDto(CreateCustomerRequestSchema) {}

@ApiTags("customers")
@ApiBearerAuth()
@Controller("v1/customers")
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @Roles("member")
  list(@CurrentBusiness() business: BusinessContext): Promise<CustomerList> {
    return this.customers.list(business);
  }

  @Post()
  @Roles("member")
  @HttpCode(201)
  create(
    @CurrentBusiness() business: BusinessContext,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateCustomerDto,
  ): Promise<CustomerResource> {
    return this.customers.create(business, body, user.uid);
  }

  @Get(":id")
  @Roles("member")
  get(
    @CurrentBusiness() business: BusinessContext,
    @Param() { id }: IdParamsDto,
  ): Promise<CustomerResource> {
    return this.customers.get(business, id);
  }
}
