import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EscalationRule, Prisma, TicketPriority } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CreateEscalationRuleDto, UpdateEscalationRuleDto, UpdateSlaRulesDto } from './dto/sla.dto';
import { ACTIVE_STATUSES, DEFAULT_SLA, raisePriority, SlaTargets } from './sla.utils';

type Tx = Prisma.TransactionClient | PrismaService;

export interface MaintenanceResult {
  ranAt: string;
  autoClosed: number;
  warningsSent: number;
  overdueAlerts: number;
  escalations: number;
}

/**
 * SLA rules, escalation rules and "maintenance" (auto-close, deadline warnings, overdue alerts,
 * escalations). There is no background scheduler: maintenance runs when staff/admin dashboards
 * load (at most once a minute), from the admin "Run maintenance" button, or from an optional
 * external cron call. Overdue flags themselves are always computed at read time.
 */
@Injectable()
export class SlaService {
  private readonly logger = new Logger(SlaService.name);
  private lastAutoRun = 0;
  private running: Promise<MaintenanceResult> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
    private readonly history: TicketHistoryService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
  ) {}

  // ------------------------------------------------------------- SLA rules

  async getRules() {
    const rows = await this.prisma.slaRule.findMany();
    const order: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
    return order.map((priority) => {
      const row = rows.find((r) => r.priority === priority);
      return row ?? { id: null, priority, ...DEFAULT_SLA[priority], updatedAt: null };
    });
  }

  async targetsFor(priority: TicketPriority, tx: Tx = this.prisma): Promise<SlaTargets> {
    const row = await tx.slaRule.findUnique({ where: { priority } });
    return row
      ? { firstResponseMinutes: row.firstResponseMinutes, resolutionMinutes: row.resolutionMinutes, warningPercent: row.warningPercent }
      : DEFAULT_SLA[priority];
  }

  async warningPercentMap(): Promise<Record<TicketPriority, number>> {
    const rules = await this.getRules();
    return Object.fromEntries(rules.map((r) => [r.priority, r.warningPercent])) as Record<TicketPriority, number>;
  }

  async updateRules(dto: UpdateSlaRulesDto, actorId: string, ip?: string) {
    const before = await this.getRules();
    await this.prisma.$transaction(async (tx) => {
      for (const rule of dto.rules) {
        if (rule.resolutionMinutes < rule.firstResponseMinutes) {
          throw new BadRequestException(
            `${rule.priority}: resolution target must be at least the first response target`,
          );
        }
        await tx.slaRule.upsert({
          where: { priority: rule.priority },
          create: rule,
          update: rule,
        });
      }
      await this.audit.log({ actorId, action: 'SLA_RULES_UPDATED', entityType: 'SlaRule', before, after: dto.rules, ipAddress: ip }, tx);
    });
    return this.getRules();
  }

  // ------------------------------------------------------------- escalation rules

  listEscalationRules() {
    return this.prisma.escalationRule.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async createEscalationRule(dto: CreateEscalationRuleDto, actorId: string, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.escalationRule.create({ data: { ...dto, priority: dto.priority ?? null } });
      await this.audit.log({ actorId, action: 'ESCALATION_RULE_CREATED', entityType: 'EscalationRule', entityId: rule.id, after: rule, ipAddress: ip }, tx);
      return rule;
    });
  }

  async updateEscalationRule(id: string, dto: UpdateEscalationRuleDto, actorId: string, ip?: string) {
    const before = await this.prisma.escalationRule.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Escalation rule not found');
    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.escalationRule.update({ where: { id }, data: dto });
      await this.audit.log({ actorId, action: 'ESCALATION_RULE_UPDATED', entityType: 'EscalationRule', entityId: id, before, after: rule, ipAddress: ip }, tx);
      return rule;
    });
  }

  // ------------------------------------------------------------- maintenance

  /** Called on dashboard loads; runs at most once every 60 seconds per server process. */
  async maybeRunMaintenance(): Promise<void> {
    if (Date.now() - this.lastAutoRun < 60_000) return;
    this.lastAutoRun = Date.now();
    try {
      await this.runMaintenance();
    } catch (error) {
      this.logger.warn(`Maintenance failed: ${(error as Error).message}`);
    }
  }

  async runMaintenance(now: Date = new Date()): Promise<MaintenanceResult> {
    if (this.running) return this.running;
    this.running = this.doMaintenance(now).finally(() => (this.running = null));
    return this.running;
  }

  private async doMaintenance(now: Date): Promise<MaintenanceResult> {
    const result: MaintenanceResult = { ranAt: now.toISOString(), autoClosed: 0, warningsSent: 0, overdueAlerts: 0, escalations: 0 };
    const settings = await this.settings.getAll();

    // 1. Auto-close resolved tickets after the configured number of days.
    if (settings.autoCloseDays > 0) {
      const cutoff = new Date(now.getTime() - settings.autoCloseDays * 86_400_000);
      const toClose = await this.prisma.ticket.findMany({
        where: { status: 'RESOLVED', resolvedAt: { lte: cutoff } },
        select: { id: true, reference: true, customerId: true },
        take: 500,
      });
      for (const t of toClose) {
        await this.prisma.$transaction(async (tx) => {
          const updated = await tx.ticket.updateMany({ where: { id: t.id, status: 'RESOLVED' }, data: { status: 'CLOSED', closedAt: now } });
          if (updated.count === 0) return;
          await this.history.status(t.id, 'RESOLVED', 'CLOSED', null, `Auto-closed after ${settings.autoCloseDays} days`, tx);
          await this.history.event({ ticketId: t.id, action: 'CLOSED', oldValue: 'RESOLVED', newValue: 'CLOSED', description: `Ticket closed automatically ${settings.autoCloseDays} days after resolution` }, tx);
          await this.notifications.notify({ recipientIds: [t.customerId], ticketId: t.id, type: 'STATUS_CHANGED', title: `${t.reference} closed`, message: 'Your resolved ticket was closed automatically.' }, tx);
          result.autoClosed++;
        });
      }
    }

    const warning = await this.warningPercentMap();
    const active = await this.prisma.ticket.findMany({
      where: { status: { in: ACTIVE_STATUSES }, dueAt: { not: null } },
      select: { id: true, reference: true, priority: true, createdAt: true, updatedAt: true, dueAt: true, assignedToId: true, teamId: true, slaWarningSentAt: true, overdueNotifiedAt: true },
      take: 2000,
    });

    for (const t of active) {
      const due = t.dueAt as Date;
      // 2. Overdue alert, once per ticket.
      if (due <= now && !t.overdueNotifiedAt) {
        const leads = await this.notifications.teamMemberIds(t.teamId, true);
        const recipients = t.assignedToId ? [t.assignedToId, ...leads] : [...(await this.notifications.teamMemberIds(t.teamId)), ...(await this.notifications.adminIds())];
        await this.prisma.$transaction(async (tx) => {
          await tx.ticket.update({ where: { id: t.id }, data: { overdueNotifiedAt: now, updatedAt: t.updatedAt } }); // bookkeeping only: keep 'last updated'
          await this.notifications.notify({ recipientIds: recipients, ticketId: t.id, type: 'TICKET_OVERDUE', title: `${t.reference} is overdue`, message: `The resolution target passed at ${due.toISOString()}.` }, tx);
        });
        result.overdueAlerts++;
        continue;
      }
      // 3. Approaching-deadline warning, once per ticket.
      if (due > now && !t.slaWarningSentAt) {
        const total = due.getTime() - t.createdAt.getTime();
        const used = now.getTime() - t.createdAt.getTime();
        if (total > 0 && used >= (total * warning[t.priority]) / 100) {
          const recipients = t.assignedToId ? [t.assignedToId] : await this.notifications.teamMemberIds(t.teamId);
          await this.prisma.$transaction(async (tx) => {
            await tx.ticket.update({ where: { id: t.id }, data: { slaWarningSentAt: now, updatedAt: t.updatedAt } });
            await this.notifications.notify({ recipientIds: recipients, ticketId: t.id, type: 'SLA_WARNING', title: `${t.reference} is approaching its deadline`, message: `Resolution target: ${due.toISOString()}.` }, tx);
          });
          result.warningsSent++;
        }
      }
    }

    // 4. Escalation rules, each fires at most once per ticket.
    const rules = await this.prisma.escalationRule.findMany({ where: { isActive: true } });
    for (const rule of rules) result.escalations += await this.applyRule(rule, now);

    return result;
  }

  private async applyRule(rule: EscalationRule, now: Date): Promise<number> {
    const threshold = new Date(now.getTime() - rule.thresholdMinutes * 60_000);
    const where: Prisma.TicketWhereInput = {
      status: { in: ACTIVE_STATUSES },
      escalations: { none: { ruleId: rule.id } },
      ...(rule.priority ? { priority: rule.priority } : {}),
    };
    if (rule.condition === 'UNASSIGNED_FOR') Object.assign(where, { assignedToId: null, createdAt: { lte: threshold } });
    if (rule.condition === 'NO_FIRST_RESPONSE') Object.assign(where, { firstResponseAt: null, createdAt: { lte: threshold } });
    if (rule.condition === 'OVERDUE_BY') Object.assign(where, { dueAt: { lte: threshold } });

    const tickets = await this.prisma.ticket.findMany({ where, select: { id: true, reference: true, priority: true, teamId: true }, take: 500 });
    let count = 0;
    for (const t of tickets) {
      await this.prisma.$transaction(async (tx) => {
        await tx.ticketEscalation.create({ data: { ticketId: t.id, ruleId: rule.id } });
        let recipients: string[] = [];
        let detail = '';
        if (rule.action === 'NOTIFY_ADMINS') recipients = await this.notifications.adminIds(tx);
        if (rule.action === 'NOTIFY_TEAM_LEADS') {
          recipients = await this.notifications.teamMemberIds(t.teamId, true, tx);
          if (recipients.length === 0) recipients = await this.notifications.adminIds(tx);
        }
        if (rule.action === 'RAISE_PRIORITY' && t.priority !== 'URGENT') {
          const next = raisePriority(t.priority);
          await tx.ticket.update({ where: { id: t.id }, data: { priority: next } });
          await this.history.event({ ticketId: t.id, action: 'PRIORITY_CHANGED', oldValue: t.priority, newValue: next, description: `Priority raised from ${t.priority} to ${next} by escalation rule "${rule.name}"` }, tx);
          detail = ` Priority raised to ${next}.`;
          recipients = await this.notifications.teamMemberIds(t.teamId, true, tx);
        }
        await this.history.event({ ticketId: t.id, action: 'ESCALATED', newValue: rule.name, description: `Escalation rule "${rule.name}" triggered.${detail}` }, tx);
        await this.notifications.notify({ recipientIds: recipients, ticketId: t.id, type: 'ESCALATION', title: `Escalation: ${t.reference}`, message: `Rule "${rule.name}" triggered.${detail}` }, tx);
      });
      count++;
    }
    return count;
  }
}
