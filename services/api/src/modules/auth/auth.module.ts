import { Global, Module } from "@nestjs/common";
import { CustomClaimsService } from "./custom-claims.service.js";

/**
 * Auth helpers for feature modules. The guards themselves (FirebaseAuthGuard,
 * BusinessGuard, RolesGuard) are global and registered in AppModule.
 */
@Global()
@Module({
  providers: [CustomClaimsService],
  exports: [CustomClaimsService],
})
export class AuthModule {}
