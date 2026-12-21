import { Body, Controller, Get, Ip, Put } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Any signed-in user can read policy values (e.g. the reopen window shown to customers). */
  @Get()
  get() {
    return this.settings.getAll();
  }

  @Put()
  @Roles(Role.ADMIN)
  update(@Body() dto: UpdateSettingsDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.settings.update(dto, user.id, ip);
  }
}
