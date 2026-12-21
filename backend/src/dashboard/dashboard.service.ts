import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { SlaService } from '../sla/sla.service';
import { ACTIVE_STATUSES } from '../sla/sla.utils';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { mapTicket, TICKET_INCLUDE } from '../tickets/ticket.mapper';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Role-specific dashboard cards. All numbers are live COUNT queries, never hardcoded. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TicketAccessService,
    private readonly sla: SlaService,
  ) {}

  async get(user: AuthUser) {
    if (user.role === 'CUSTOMER') return this.customer(user);
    await this.sla.maybeRunMaintenance();
    return user.role === 'ADMIN' ? this.admin(user) : this.staff(user);
  }

  private count(where: Prisma.TicketWhereInput) {
    return this.prisma.ticket.count({ where });
  }

  private async recent(user: AuthUser, where: Prisma.TicketWhereInput, orderBy: Prisma.TicketOrderByWithRelationInput = { updatedAt: 'desc' }) {
    const [rows, warning] = await Promise.all([
      this.prisma.ticket.findMany({ where: { AND: [this.access.scope(user), where] }, include: TICKET_INCLUDE, orderBy, take: 6 }),
      this.sla.warningPercentMap(),
    ]);
    return rows.map((t) => mapTicket(t, user.role, warning));
  }

  private async customer(user: AuthUser) {
    const mine = { customerId: user.id };
    const [total, open, inProgress, waiting, resolved, closed] = await Promise.all([
      this.count(mine),
      this.count({ ...mine, status: { in: ['OPEN', 'ASSIGNED'] } }),
      this.count({ ...mine, status: 'IN_PROGRESS' }),
      this.count({ ...mine, status: 'WAITING_FOR_CUSTOMER' }),
      this.count({ ...mine, status: 'RESOLVED' }),
      this.count({ ...mine, status: 'CLOSED' }),
    ]);
    return {
      role: user.role,
      cards: { total, open, inProgress, waitingForResponse: waiting, resolved, closed },
      recentTickets: await this.recent(user, {}),
    };
  }

  private async staff(user: AuthUser) {
    const scope = this.access.scope(user);
    const now = new Date();
    const inScope = (w: Prisma.TicketWhereInput) => ({ AND: [scope, w] });
    const [assignedToMe, unassigned, open, urgent, overdue, waiting, resolvedToday] = await Promise.all([
      this.count({ assignedToId: user.id, status: { in: ACTIVE_STATUSES } }),
      this.count(inScope({ assignedToId: null, status: { in: ACTIVE_STATUSES } })),
      this.count(inScope({ status: { in: ACTIVE_STATUSES } })),
      this.count(inScope({ priority: 'URGENT', status: { in: ACTIVE_STATUSES } })),
      this.count(inScope({ status: { in: ACTIVE_STATUSES }, dueAt: { lt: now } })),
      this.count(inScope({ status: 'WAITING_FOR_CUSTOMER' })),
      this.count(inScope({ resolvedAt: { gte: startOfToday() } })),
    ]);
    return {
      role: user.role,
      cards: { assignedToMe, unassigned, open, urgent, overdue, waitingForCustomer: waiting, resolvedToday },
      myTickets: await this.recent(user, { assignedToId: user.id, status: { in: ACTIVE_STATUSES } }, { dueAt: 'asc' }),
      unassignedTickets: await this.recent(user, { assignedToId: null, status: { in: ACTIVE_STATUSES } }, { createdAt: 'asc' }),
    };
  }

  private async admin(user: AuthUser) {
    const now = new Date();
    const active = { status: { in: ACTIVE_STATUSES } };
    const [total, open, unassigned, urgent, overdue, waiting, resolvedToday, byStatus, byPriority, activeStaff, customers] = await Promise.all([
      this.count({}),
      this.count(active),
      this.count({ ...active, assignedToId: null }),
      this.count({ ...active, priority: 'URGENT' }),
      this.count({ ...active, dueAt: { lt: now } }),
      this.count({ status: 'WAITING_FOR_CUSTOMER' }),
      this.count({ resolvedAt: { gte: startOfToday() } }),
      this.prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.ticket.groupBy({ by: ['priority'], where: active, _count: { _all: true } }),
      this.prisma.user.count({ where: { role: 'SUPPORT_STAFF', isActive: true } }),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
    ]);
    const workloadRows = await this.prisma.ticket.groupBy({ by: ['assignedToId'], where: { ...active, assignedToId: { not: null } }, _count: { _all: true } });
    const staff = await this.prisma.user.findMany({ where: { role: { in: ['SUPPORT_STAFF', 'ADMIN'] }, isActive: true }, select: { id: true, name: true, role: true } });
    const workload = staff
      .map((s) => ({ id: s.id, name: s.name, role: s.role, activeTickets: workloadRows.find((w) => w.assignedToId === s.id)?._count._all ?? 0 }))
      .sort((a, b) => b.activeTickets - a.activeTickets);

    return {
      role: user.role,
      cards: { total, open, unassigned, urgent, overdue, waitingForCustomer: waiting, resolvedToday, activeStaff, customers },
      byStatus: byStatus.map((r) => ({ status: r.status, count: r._count._all })),
      activeByPriority: byPriority.map((r) => ({ priority: r.priority, count: r._count._all })),
      workload,
      recentTickets: await this.recent(user, {}, { createdAt: 'desc' }),
      overdueTickets: await this.recent(user, { ...active, dueAt: { lt: now } }, { dueAt: 'asc' }),
    };
  }
}
