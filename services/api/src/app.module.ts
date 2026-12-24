import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { BusinessGuard } from "./common/guards/business.guard.js";
import { FirebaseAuthGuard } from "./common/guards/firebase-auth.guard.js";
import { RolesGuard } from "./common/guards/roles.guard.js";
import { ZodValidationPipe } from "./common/pipes/zod-validation.pipe.js";
import { AppConfigModule } from "./config/config.module.js";
import { APP_CONFIG, type AppConfig } from "./config/env.js";
import { loggerOptions } from "./config/logger.config.js";
import { AuditModule } from "./modules/audit/audit.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { BusinessesModule } from "./modules/businesses/businesses.module.js";
import { FirebaseModule } from "./modules/firebase/firebase.module.js";
import { GcpModule } from "./modules/gcp/gcp.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { MeModule } from "./modules/me/me.module.js";
import { WalletsModule } from "./modules/wallets/wallets.module.js";

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: loggerOptions,
    }),
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        throttlers: [
          { ttl: config.THROTTLE_TTL_MS, limit: config.THROTTLE_LIMIT },
        ],
      }),
    }),
    FirebaseModule,
    GcpModule,
    AuthModule,
    AuditModule,
    HealthModule,
    MeModule,
    BusinessesModule,
    WalletsModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Global guards run in this order. Routes are authenticated by default (@Public()
    // opts out); @Roles() makes a route business-scoped (docs/api/api-spec.md).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
    { provide: APP_GUARD, useClass: BusinessGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
