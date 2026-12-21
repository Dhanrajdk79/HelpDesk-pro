import { Module } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

@Module({ imports: [TicketsModule], controllers: [AssignmentsController], providers: [AssignmentsService] })
export class AssignmentsModule {}
