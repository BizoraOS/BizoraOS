import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { type ActivityPage, ListActivityQuerySchema } from "@stellaros/types";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { zodDto } from "../../common/pipes/zod-dto.js";
import { AuditService } from "./audit.service.js";

class ListActivityQueryDto extends zodDto(ListActivityQuerySchema) {}

@ApiTags("activity")
@ApiBearerAuth()
@Controller("v1/activity")
export class ActivityController {
  constructor(private readonly audit: AuditService) {}

  /** Owners and admins, like the audit_logs Firestore rule. */
  @Get()
  @Roles("admin")
  list(
    @CurrentBusiness() business: BusinessContext,
    @Query() query: ListActivityQueryDto,
  ): Promise<ActivityPage> {
    return this.audit.list(business.id, query);
  }
}
