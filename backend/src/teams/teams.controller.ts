import { Body, Controller, Delete, Get, Ip, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { AddMemberDto, CreateTeamDto, UpdateTeamDto } from './dto/teams.dto';
import { TeamsService } from './teams.service';

@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  /** Staff see active teams for filters; admins can include inactive ones. */
  @Get()
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  list(@CurrentUser() user: AuthUser, @Query('includeInactive') includeInactive?: string) {
    return this.teams.list(user.role === 'ADMIN' && includeInactive === 'true');
  }

  @Get(':id')
  @Roles(Role.ADMIN)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.teams.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateTeamDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.teams.create(dto, user, ip);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeamDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.teams.update(id, dto, user, ip);
  }

  @Post(':id/members')
  @Roles(Role.ADMIN)
  addMember(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddMemberDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.teams.addMember(id, dto, user, ip);
  }

  @Delete(':id/members/:userId')
  @Roles(Role.ADMIN)
  removeMember(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.teams.removeMember(id, userId, user, ip);
  }
}
