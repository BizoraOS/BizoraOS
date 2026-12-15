import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { Me } from "@stellaros/types";
import type { AuthUser } from "../../common/auth/auth-context.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { SignedIn } from "../../common/decorators/signed-in.decorator.js";
import { MeService } from "./me.service.js";

@ApiTags("me")
@ApiBearerAuth()
@Controller("v1/me")
export class MeController {
  constructor(private readonly me: MeService) {}

  /** Any signed-in user; no X-Business-Id. */
  @Get()
  @SignedIn()
  @ApiOkResponse({ description: "The user profile and their businesses." })
  get(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.me.getMe(user);
  }
}
