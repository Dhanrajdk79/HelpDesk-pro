import { Global, Module } from '@nestjs/common';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import { TicketHistoryService } from './ticket-history.service';

@Global()
@Module({
  controllers: [AuditLogsController],
  providers: [AuditLogsService, TicketHistoryService],
  exports: [AuditLogsService, TicketHistoryService],
})
export class AuditLogsModule {}
