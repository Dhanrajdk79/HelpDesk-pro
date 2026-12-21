import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { AssignmentsService } from './assignments.service';
import { AssignTicketDto } from './dto/assign.dto';

@Controller('tickets/:id')
@Roles(Role.SUPPORT_STAFF, Role.ADMIN)
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Post('assign')
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignTicketDto) {
    return this.assignments.assign(user, id, dto);
  }

  @Get('assignments')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.listHistory(user, id);
  }
}
