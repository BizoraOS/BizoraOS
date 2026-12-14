import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { Public } from "../../common/decorators/public.decorator.js";
import { APP_VERSION } from "../../config/app-info.js";

export interface HealthResponse {
  status: "ok";
  version: string;
  /** Process uptime in seconds. */
  uptime: number;
}

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  @Get()
  @ApiOkResponse({ description: "The service is up." })
  check(): HealthResponse {
    return {
      status: "ok",
      version: APP_VERSION,
      uptime: Math.floor(process.uptime()),
    };
  }
}
