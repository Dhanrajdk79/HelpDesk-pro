import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Ticket, TicketStatus } from '@prisma/client';
import { AttachmentsService } from '../attachments/attachments.service';
import { UploadedFileLike } from '../attachments/file-validation';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { endOfDay } from '../audit-logs/audit-logs.service';
import { paginate } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { SlaService } from '../sla/sla.service';
import { ACTIVE_STATUSES, addMinutes, computeDueDates } from '../sla/sla.utils';
import { ChangeStatusDto, CreateTicketDto, ReopenTicketDto, TicketQueryDto, UpdateTicketDto } from './dto/tickets.dto';
import { TicketAccessService } from './ticket-access.service';
import { mapTicket, TICKET_INCLUDE } from './ticket.mapper';
import { canTransition, formatReference, STATUS_ENDPOINT_TARGETS, STATUS_LABEL, TRANSITIONS } from './ticket.rules';

type Tx = Prisma.TransactionClient;

/** BR-05: identical subject + description from the same customer within this window is a duplicate. */
const DUPLICATE_WINDOW_MS = 60_000;

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TicketAccessService,
    private readonly history: TicketHistoryService,
    private readonly notifications: NotificationsService,
    private readonly attachments: AttachmentsService,
    private readonly sla: SlaService,
    private readonly settings: SettingsService,
  ) {}

  // ------------------------------------------------------------------ reference generator

  /**
   * Atomically takes the next number for the year. INSERT ... ON CONFLICT DO UPDATE locks the
   * counter row until the surrounding transaction commits, so concurrent requests can never
   * receive the same number. A rollback also rolls the counter back, so no gaps appear.
   * The UNIQUE index on Ticket.reference is the final safety net.
   */
  async nextReference(tx: Tx, now = new Date()): Promise<string> {
    const year = now.getUTCFullYear();
    const rows = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "TicketCounter" ("year", "lastValue") VALUES (${year}, 1)
      ON CONFLICT ("year") DO UPDATE SET "lastValue" = "TicketCounter"."lastValue" + 1
      RETURNING "lastValue"`;
    return formatReference(year, Number(rows[0].lastValue));
  }

  // ------------------------------------------------------------------ create

  async create(user: AuthUser, dto: CreateTicketDto, files?: UploadedFileLike[]) {
    if (user.role === 'SUPPORT_STAFF') throw new ForbiddenException('Support staff cannot create tickets');

    let customerId = user.id;
    if (user.role === 'ADMIN') {
      if (!dto.customerId) throw new BadRequestException('Choose the customer this ticket is for');
      const customer = await this.prisma.user.findUnique({ where: { id: dto.customerId } });
      if (!customer || customer.role !== 'CUSTOMER' || !customer.isActive) throw new BadRequestException('Customer must be an active customer account');
      customerId = customer.id;
    } else if (dto.customerId && dto.customerId !== user.id) {
      throw new ForbiddenException('Customers can only create tickets for themselves');
    }

    const category = await this.prisma.ticketCategory.findUnique({ where: { id: dto.categoryId }, include: { defaultTeam: true } });
    if (!category || !category.isActive) throw new BadRequestException('Choose an active category');

    const duplicate = await this.prisma.ticket.findFirst({
      where: { customerId, subject: dto.subject, description: dto.description, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
      select: { id: true, reference: true },
    });
    if (duplicate) {
      throw new ConflictException({ message: `This ticket was already submitted as ${duplicate.reference}`, ticketId: duplicate.id, reference: duplicate.reference });
    }

    const prepared = await this.attachments.prepare(files);
    try {
      const ticket = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const reference = await this.nextReference(tx, now);
        const targets = await this.sla.targetsFor(dto.priority, tx);
        const due = computeDueDates(now, targets);
        const teamId = category.defaultTeam?.isActive ? category.defaultTeamId : null;

        const created = await tx.ticket.create({
          data: {
            reference,
            subject: dto.subject,
            description: dto.description,
            priority: dto.priority,
            status: 'OPEN',
            customerId,
            createdById: user.id,
            categoryId: category.id,
            teamId,
            dueAt: due.dueAt,
            firstResponseDueAt: due.firstResponseDueAt,
            createdAt: now,
          },
        });
        await this.attachments.record(tx, prepared, { ticketId: created.id, uploadedById: user.id, isInternal: false });
        await this.history.status(created.id, null, 'OPEN', user.id, null, tx);
        await this.history.event(
          {
            ticketId: created.id,
            actorId: user.id,
            action: 'CREATED',
            newValue: reference,
            description: user.role === 'ADMIN' ? `Ticket created by ${user.name} on behalf of the customer` : `Ticket created by ${user.name}`,
          },
          tx,
        );
        const staffRecipients = teamId ? await this.notifications.teamMemberIds(teamId, false, tx) : await this.notifications.adminIds(tx);
        await this.notifications.notify(
          { recipientIds: staffRecipients, ticketId: created.id, type: 'TICKET_CREATED', title: `New ticket ${reference}`, message: `${dto.priority} · ${category.name}: ${dto.subject}`, excludeUserId: user.id },
          tx,
        );
        if (user.role === 'ADMIN') {
          await this.notifications.notify(
            { recipientIds: [customerId], ticketId: created.id, type: 'TICKET_CREATED', title: `Ticket ${reference} created for you`, message: `Our team opened this ticket on your behalf: ${dto.subject}` },
            tx,
          );
        }
        return created;
      });
      return this.findOne(user, ticket.id);
    } catch (error) {
      await this.attachments.cleanup(prepared);
      throw error;
    }
  }

  // ------------------------------------------------------------------ read

  buildWhere(user: AuthUser, q: TicketQueryDto, now = new Date()): Prisma.TicketWhereInput {
    const and: Prisma.TicketWhereInput[] = [this.access.scope(user)];
    if (q.search) {
      and.push({
        OR: [
          { reference: { contains: q.search, mode: 'insensitive' } },
          { subject: { contains: q.search, mode: 'insensitive' } },
          ...(user.role !== 'CUSTOMER' ? [{ customer: { name: { contains: q.search, mode: 'insensitive' as const } } }] : []),
        ],
      });
    }
    if (q.status?.length) and.push({ status: { in: q.status } });
    if (q.priority?.length) and.push({ priority: { in: q.priority } });
    if (q.categoryId) and.push({ categoryId: q.categoryId });
    if (q.createdFrom) and.push({ createdAt: { gte: new Date(q.createdFrom) } });
    if (q.createdTo) and.push({ createdAt: { lte: endOfDay(q.createdTo) } });

    // Staff/admin-only filters. Customers' scope already limits them to their own tickets.
    if (user.role !== 'CUSTOMER') {
      if (q.teamId) and.push({ teamId: q.teamId });
      if (q.assignedTo === 'me') and.push({ assignedToId: user.id });
      else if (q.assignedTo === 'unassigned') and.push({ assignedToId: null });
      else if (q.assignedTo) and.push({ assignedToId: q.assignedTo });
      if (q.customerId) and.push({ customerId: q.customerId });
      if (q.overdue === 'true') and.push({ status: { in: ACTIVE_STATUSES }, dueAt: { lt: now } });
      if (q.overdue === 'false') and.push({ OR: [{ status: { notIn: ACTIVE_STATUSES } }, { dueAt: { gte: now } }, { dueAt: null }] });
      if (q.dueFrom) and.push({ dueAt: { gte: new Date(q.dueFrom) } });
      if (q.dueTo) and.push({ dueAt: { lte: endOfDay(q.dueTo) } });
    }
    return { AND: and };
  }

  async list(user: AuthUser, q: TicketQueryDto) {
    const where = this.buildWhere(user, q);
    const orderBy: Prisma.TicketOrderByWithRelationInput[] = [
      { [q.sortBy ?? 'createdAt']: q.sortOrder ?? 'desc' } as Prisma.TicketOrderByWithRelationInput,
      { reference: 'desc' },
    ];
    const [total, rows, warning] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.findMany({ where, include: TICKET_INCLUDE, orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.sla.warningPercentMap(),
    ]);
    return paginate(
      rows.map((t) => mapTicket(t, user.role, warning)),
      total,
      q.page,
      q.pageSize,
    );
  }

  async findOne(user: AuthUser, id: string) {
    const ticket = await this.prisma.ticket.findFirst({ where: { AND: [{ id }, this.access.scope(user)] }, include: TICKET_INCLUDE });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return mapTicket(ticket, user.role, await this.sla.warningPercentMap());
  }

  /** Chronological ticket timeline; customers receive only customer-visible events. */
  async timeline(user: AuthUser, id: string) {
    await this.access.getAccessibleTicket(user, id);
    return this.history.timeline(id, user.role);
  }

  async statusHistory(user: AuthUser, id: string) {
    await this.access.getAccessibleTicket(user, id);
    return this.prisma.ticketStatusHistory.findMany({
      where: { ticketId: id },
      orderBy: { createdAt: 'asc' },
      include: { changedBy: { select: { id: true, name: true, role: true } } },
    });
  }

  // ------------------------------------------------------------------ update fields

  async update(user: AuthUser, id: string, dto: UpdateTicketDto) {
    const ticket = await this.access.getAccessibleTicket(user, id);
    this.assertFresh(ticket, dto.expectedUpdatedAt);
    if (ticket.status === 'CLOSED') throw new BadRequestException('Closed tickets cannot be edited');

    const wantsStaffFields = dto.categoryId !== undefined || dto.priority !== undefined || dto.dueAt !== undefined;
    const wantsText = dto.subject !== undefined || dto.description !== undefined;

    if (user.role === 'CUSTOMER') {
      if (wantsStaffFields) throw new ForbiddenException('Customers can only edit the subject and description');
      const settings = await this.settings.getAll();
      if (!settings.customerCanEditOpenTicket || ticket.status !== 'OPEN' || ticket.firstResponseAt) {
        throw new ForbiddenException('You can only edit a ticket while it is open and before support has replied');
      }
    }
    if (user.role === 'SUPPORT_STAFF' && wantsText) {
      throw new ForbiddenException("Support staff cannot change the customer's subject or description");
    }

    const data: Prisma.TicketUncheckedUpdateInput = {};
    const events: Parameters<TicketHistoryService['event']>[0][] = [];
    const notify: { priority?: string } = {};

    if (dto.subject !== undefined && dto.subject !== ticket.subject) {
      data.subject = dto.subject;
      events.push({ ticketId: id, actorId: user.id, action: 'UPDATED', oldValue: ticket.subject, newValue: dto.subject, description: 'Subject updated' });
    }
    if (dto.description !== undefined && dto.description !== ticket.description) {
      data.description = dto.description;
      events.push({ ticketId: id, actorId: user.id, action: 'UPDATED', description: 'Description updated' });
    }
    if (dto.categoryId !== undefined && dto.categoryId !== ticket.categoryId) {
      const [from, to] = await Promise.all([
        this.prisma.ticketCategory.findUnique({ where: { id: ticket.categoryId } }),
        this.prisma.ticketCategory.findUnique({ where: { id: dto.categoryId } }),
      ]);
      if (!to || !to.isActive) throw new BadRequestException('Choose an active category');
      data.categoryId = to.id;
      events.push({ ticketId: id, actorId: user.id, action: 'CATEGORY_CHANGED', oldValue: from?.name, newValue: to.name, description: `Category changed from ${from?.name} to ${to.name}` });
    }
    let recalc = false;
    if (dto.priority !== undefined && dto.priority !== ticket.priority) {
      data.priority = dto.priority;
      notify.priority = dto.priority;
      recalc = !ticket.manualDueDate;
      events.push({ ticketId: id, actorId: user.id, action: 'PRIORITY_CHANGED', oldValue: ticket.priority, newValue: dto.priority, description: `Priority changed from ${ticket.priority} to ${dto.priority}` });
    }
    if (dto.dueAt !== undefined) {
      if (dto.dueAt === null) {
        data.manualDueDate = false;
        recalc = true;
        events.push({ ticketId: id, actorId: user.id, action: 'DUE_DATE_CHANGED', oldValue: ticket.dueAt?.toISOString(), newValue: 'SLA default', description: 'Due date reset to the SLA target' });
      } else {
        const dueAt = new Date(dto.dueAt);
        if (dueAt.getTime() <= ticket.createdAt.getTime()) throw new BadRequestException('Due date must be after the ticket was created');
        data.dueAt = dueAt;
        data.manualDueDate = true;
        data.slaWarningSentAt = null;
        data.overdueNotifiedAt = null;
        events.push({ ticketId: id, actorId: user.id, action: 'DUE_DATE_CHANGED', oldValue: ticket.dueAt?.toISOString(), newValue: dueAt.toISOString(), description: `Due date set to ${dueAt.toISOString()}` });
      }
    }
    if (recalc) {
      // BR-23: recalculate from creation (or from the latest reopen for the resolution target).
      const targets = await this.sla.targetsFor((data.priority as typeof ticket.priority) ?? ticket.priority);
      const lastReopen = ticket.reopenCount > 0
        ? await this.prisma.ticketEvent.findFirst({ where: { ticketId: id, action: 'REOPENED' }, orderBy: { createdAt: 'desc' } })
        : null;
      data.firstResponseDueAt = addMinutes(ticket.createdAt, targets.firstResponseMinutes);
      data.dueAt = addMinutes(lastReopen?.createdAt ?? ticket.createdAt, targets.resolutionMinutes);
      data.slaWarningSentAt = null;
      data.overdueNotifiedAt = null;
    }

    if (Object.keys(data).length === 0) return this.findOne(user, id);

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.ticket.updateMany({ where: { id, updatedAt: ticket.updatedAt }, data: data as Prisma.TicketUncheckedUpdateManyInput });
      if (result.count === 0) throw new ConflictException('This ticket was changed by someone else. Reload and try again.');
      for (const e of events) await this.history.event(e, tx);
      if (notify.priority) {
        await this.notifications.notify(
          { recipientIds: [ticket.customerId, ticket.assignedToId], ticketId: id, type: 'PRIORITY_CHANGED', title: `${ticket.reference} priority changed`, message: `Priority is now ${notify.priority}.`, excludeUserId: user.id },
          tx,
        );
      }
    });
    return this.findOne(user, id);
  }

  // ------------------------------------------------------------------ status changes

  async changeStatus(user: AuthUser, id: string, dto: ChangeStatusDto) {
    if (user.role === 'CUSTOMER') throw new ForbiddenException('Customers cannot change ticket status directly');
    const ticket = await this.access.getAccessibleTicket(user, id);
    this.assertFresh(ticket, dto.expectedUpdatedAt);
    const to = dto.status;

    if (!STATUS_ENDPOINT_TARGETS.includes(to)) {
      throw new BadRequestException(to === 'ASSIGNED' || to === 'OPEN' ? 'Use the assignment action to assign or unassign a ticket' : 'Invalid status');
    }
    if (ticket.status === 'RESOLVED' && to === 'IN_PROGRESS') {
      return this.reopen(user, id, { reason: dto.note || 'Reopened by support' });
    }
    if (!canTransition(ticket.status, to)) {
      throw new BadRequestException({
        message: `Cannot change status from ${ticket.status} to ${to}`,
        allowed: TRANSITIONS[ticket.status],
      });
    }
    if (to === 'IN_PROGRESS' && !ticket.assignedToId) throw new BadRequestException('Assign the ticket before starting work');
    if (to === 'CLOSED' && ticket.status !== 'RESOLVED') {
      if (user.role !== 'ADMIN') throw new ForbiddenException('Only administrators can close a ticket that is not resolved');
      if (!dto.note || dto.note.length < 5) throw new BadRequestException('Give a reason for closing an unresolved ticket (e.g. duplicate or spam)');
    }
    if (to === 'RESOLVED' && !dto.resolutionSummary) throw new BadRequestException('A resolution summary is required to resolve a ticket');

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const data: Prisma.TicketUncheckedUpdateManyInput = { status: to };
      if (to === 'RESOLVED') {
        data.resolvedAt = now;
        data.resolutionSummary = dto.resolutionSummary;
        if (!ticket.firstResponseAt) data.firstResponseAt = now;
      }
      if (to === 'CLOSED') data.closedAt = now;

      const updated = await tx.ticket.updateMany({ where: { id, status: ticket.status }, data });
      if (updated.count === 0) throw new ConflictException('The ticket status changed meanwhile. Reload and try again.');

      if (to === 'RESOLVED') {
        await tx.ticketMessage.create({
          data: { ticketId: id, senderId: user.id, type: 'PUBLIC_REPLY', body: `Resolution: ${dto.resolutionSummary}`, createdAt: now },
        });
      }
      await this.history.status(id, ticket.status, to, user.id, dto.note ?? null, tx);
      await this.history.event(
        {
          ticketId: id,
          actorId: user.id,
          action: to === 'RESOLVED' ? 'RESOLVED' : to === 'CLOSED' ? 'CLOSED' : 'STATUS_CHANGED',
          oldValue: ticket.status,
          newValue: to,
          description: `Status changed from ${STATUS_LABEL[ticket.status]} to ${STATUS_LABEL[to]}`,
        },
        tx,
      );
      await this.notifications.notify(
        {
          recipientIds: [ticket.customerId],
          ticketId: id,
          type: to === 'RESOLVED' ? 'TICKET_RESOLVED' : 'STATUS_CHANGED',
          title: to === 'RESOLVED' ? `${ticket.reference} has been resolved` : `${ticket.reference} is now ${STATUS_LABEL[to]}`,
          message: to === 'RESOLVED' ? 'Please review the resolution. You can reopen the ticket if the problem continues.' : `Status changed to ${STATUS_LABEL[to]}.`,
        },
        tx,
      );
      if (ticket.assignedToId && ticket.assignedToId !== user.id) {
        await this.notifications.notify(
          { recipientIds: [ticket.assignedToId], ticketId: id, type: to === 'RESOLVED' ? 'TICKET_RESOLVED' : 'STATUS_CHANGED', title: `${ticket.reference} is now ${STATUS_LABEL[to]}`, message: `Changed by ${user.name}.` },
          tx,
        );
      }
    });
    return this.findOne(user, id);
  }

  /** Customer (by policy), staff in scope, or admin. RESOLVED -> IN_PROGRESS (or OPEN if nobody is assigned). */
  async reopen(user: AuthUser, id: string, dto: ReopenTicketDto) {
    const ticket = await this.access.getAccessibleTicket(user, id);
    if (ticket.status !== 'RESOLVED') {
      throw new BadRequestException(ticket.status === 'CLOSED' ? 'Closed tickets cannot be reopened. Please create a new ticket.' : 'Only resolved tickets can be reopened');
    }
    const settings = await this.settings.getAll();
    if (user.role === 'CUSTOMER') {
      if (!settings.customerReopenAllowed) throw new ForbiddenException('Reopening is disabled. Please create a new ticket.');
      const windowEnd = (ticket.resolvedAt?.getTime() ?? 0) + settings.reopenWindowDays * 86_400_000;
      if (Date.now() > windowEnd) throw new BadRequestException(`The ${settings.reopenWindowDays}-day reopen window has passed. Please create a new ticket.`);
      if (ticket.reopenCount >= settings.maxReopens) throw new BadRequestException(`This ticket has been reopened the maximum of ${settings.maxReopens} times. Please create a new ticket.`);
    }

    const assignee = ticket.assignedToId ? await this.prisma.user.findUnique({ where: { id: ticket.assignedToId } }) : null;
    const to: TicketStatus = assignee?.isActive ? 'IN_PROGRESS' : 'OPEN';

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const targets = await this.sla.targetsFor(ticket.priority, tx);
      const updated = await tx.ticket.updateMany({
        where: { id, status: 'RESOLVED' },
        data: {
          status: to,
          assignedToId: to === 'OPEN' ? null : ticket.assignedToId,
          resolvedAt: null,
          resolutionSummary: null,
          reopenCount: { increment: 1 },
          ...(ticket.manualDueDate ? {} : { dueAt: addMinutes(now, targets.resolutionMinutes) }),
          slaWarningSentAt: null,
          overdueNotifiedAt: null,
        },
      });
      if (updated.count === 0) throw new ConflictException('The ticket status changed meanwhile. Reload and try again.');
      await tx.ticketMessage.create({ data: { ticketId: id, senderId: user.id, type: 'PUBLIC_REPLY', body: `Reopened: ${dto.reason}`, createdAt: now } });
      await this.history.status(id, 'RESOLVED', to, user.id, dto.reason, tx);
      await this.history.event({ ticketId: id, actorId: user.id, action: 'REOPENED', oldValue: 'RESOLVED', newValue: to, description: `Ticket reopened by ${user.name}` }, tx);
      const staff = ticket.assignedToId && to === 'IN_PROGRESS' ? [ticket.assignedToId] : await this.notifications.teamMemberIds(ticket.teamId, false, tx);
      await this.notifications.notify(
        { recipientIds: [...staff, ticket.customerId], ticketId: id, type: 'TICKET_REOPENED', title: `${ticket.reference} was reopened`, message: `Reopened by ${user.name}.`, excludeUserId: user.id },
        tx,
      );
    });
    return this.findOne(user, id);
  }

  /** Customer confirms a resolved ticket is fixed (RESOLVED -> CLOSED). */
  async close(user: AuthUser, id: string) {
    const ticket = await this.access.getAccessibleTicket(user, id);
    if (ticket.status !== 'RESOLVED') throw new BadRequestException('Only resolved tickets can be closed here');
    if (user.role !== 'CUSTOMER') return this.changeStatus(user, id, { status: 'CLOSED' });
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.updateMany({ where: { id, status: 'RESOLVED' }, data: { status: 'CLOSED', closedAt: new Date() } });
      if (updated.count === 0) throw new ConflictException('The ticket status changed meanwhile. Reload and try again.');
      await this.history.status(id, 'RESOLVED', 'CLOSED', user.id, 'Confirmed by customer', tx);
      await this.history.event({ ticketId: id, actorId: user.id, action: 'CLOSED', oldValue: 'RESOLVED', newValue: 'CLOSED', description: 'Customer confirmed the resolution and closed the ticket' }, tx);
      await this.notifications.notify({ recipientIds: [ticket.assignedToId], ticketId: id, type: 'STATUS_CHANGED', title: `${ticket.reference} closed by customer`, message: 'The customer confirmed the resolution.' }, tx);
    });
    return this.findOne(user, id);
  }

  private assertFresh(ticket: Ticket, expected?: string) {
    if (expected && new Date(expected).getTime() !== ticket.updatedAt.getTime()) {
      throw new ConflictException('This ticket was changed by someone else. Reload and try again.');
    }
  }
}
