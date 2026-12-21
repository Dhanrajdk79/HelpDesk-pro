import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { AdminResetPasswordDto, CreateUserDto, StaffQueryDto, UpdateUserDto, UpdateUserStatusDto, UserQueryDto } from './dto/users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Staff need the assignable-people list for assignment dropdowns and filters. */
  @Get('staff')
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  staff(@Query() query: StaffQueryDto) {
    return this.users.staff(query);
  }

  @Get()
  @Roles(Role.ADMIN)
  list(@Query() query: UserQueryDto) {
    return this.users.list(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser, @Ip() ip: string) {
    return this.users.create(dto, actor, ip);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser, @Ip() ip: string) {
    return this.users.update(id, dto, actor, ip);
  }

  @Patch(':id/status')
  @Roles(Role.ADMIN)
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserStatusDto, @CurrentUser() actor: AuthUser, @Ip() ip: string) {
    return this.users.setStatus(id, dto.isActive, actor, ip);
  }

  @Patch(':id/password')
  @Roles(Role.ADMIN)
  resetPassword(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminResetPasswordDto, @CurrentUser() actor: AuthUser, @Ip() ip: string) {
    return this.users.resetPassword(id, dto, actor, ip);
  }
}
