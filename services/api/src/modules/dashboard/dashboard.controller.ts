import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { DashboardSummary } from "@stellaros/types";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { CurrentBusiness } from "../../common/decorators/current-business.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { DashboardService } from "./dashboard.service.js";

@ApiTags("dashboard")
@ApiBearerAuth()
@Controller("v1/dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Every member; money widgets are omitted below admin. */
  @Get("summary")
  @Roles("member")
  summary(
    @CurrentBusiness() business: BusinessContext,
  ): Promise<DashboardSummary> {
    return this.dashboard.summary(business);
  }
}
