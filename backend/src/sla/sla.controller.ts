import { Body, Controller, Get, Headers, Ip, Param, ParseUUIDPipe, Patch, Post, Put, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { timingSafeEqual } from 'crypto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { CreateEscalationRuleDto, UpdateEscalationRuleDto, UpdateSlaRulesDto } from './dto/sla.dto';
import { SlaService } from './sla.service';

@Controller()
export class SlaController {
  constructor(
    private readonly sla: SlaService,
    private readonly config: ConfigService,
  ) {}

  @Get('sla-rules')
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  getRules() {
    return this.sla.getRules();
  }

  @Put('sla-rules')
  @Roles(Role.ADMIN)
  updateRules(@Body() dto: UpdateSlaRulesDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.sla.updateRules(dto, user.id, ip);
  }

  @Get('escalation-rules')
  @Roles(Role.ADMIN)
  listEscalation() {
    return this.sla.listEscalationRules();
  }

  @Post('escalation-rules')
  @Roles(Role.ADMIN)
  createEscalation(@Body() dto: CreateEscalationRuleDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.sla.createEscalationRule(dto, user.id, ip);
  }

  @Patch('escalation-rules/:id')
  @Roles(Role.ADMIN)
  updateEscalation(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEscalationRuleDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.sla.updateEscalationRule(id, dto, user.id, ip);
  }

  /** Admin "Run maintenance" button. */
  @Post('sla/maintenance')
  @Roles(Role.ADMIN)
  runMaintenance() {
    return this.sla.runMaintenance();
  }

  /**
   * Optional endpoint for a free external scheduler (e.g. GitHub Actions cron).
   * Disabled unless MAINTENANCE_TOKEN is set; the caller sends it in X-Maintenance-Token.
   */
  @Public()
  @Post('sla/maintenance/cron')
  cron(@Headers('x-maintenance-token') token?: string) {
    const expected = this.config.get<string>('MAINTENANCE_TOKEN') ?? '';
    const ok =
      expected.length >= 16 &&
      typeof token === 'string' &&
      token.length === expected.length &&
      timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    if (!ok) throw new UnauthorizedException('Invalid maintenance token');
    return this.sla.runMaintenance();
  }
}
