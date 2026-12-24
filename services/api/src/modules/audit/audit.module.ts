import { Module } from "@nestjs/common";
import { ActivityController } from "./activity.controller.js";
import { AuditService } from "./audit.service.js";

/** Import it in any module that changes audited records, and inject AuditService. */
@Module({
  controllers: [ActivityController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
