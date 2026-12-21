import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { TicketStatus } from '@prisma/client';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { TicketsService } from '../tickets/tickets.service';
import { AssignTicketDto } from './dto/assign.dto';

/**
 * Assignment rules:
 *  - ADMIN: assign, reassign, unassign and move teams freely.
 *  - SUPPORT_STAFF with team-lead flag: the same, inside the teams they lead.
 *  - Any SUPPORT_STAFF: claim an unassigned ticket of their own team (assign to self).
 * The assignee must be active staff/admin, and staff must belong to the ticket's (new) team.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TicketAccessService,
    private readonly history: TicketHistoryService,
    private readonly notifications: NotificationsService,
    private readonly tickets: TicketsService,
  ) {}

  async assign(user: AuthUser, ticketId: string, dto: AssignTicketDto) {
    if (user.role === 'CUSTOMER') throw new ForbiddenException('Customers cannot assign tickets');
    const ticket = await this.access.getAccessibleTicket(user, ticketId);
    if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') {
      throw new BadRequestException('Resolved or closed tickets cannot be reassigned. Reopen the ticket first.');
    }

    const assigneeId = dto.assigneeId;
    const isClaim = assigneeId === user.id && ticket.assignedToId === null && !dto.teamId;

    let assignee: { id: string; name: string; role: string; isActive: boolean; memberships: { teamId: string }[] } | null = null;
    if (assigneeId) {
      assignee = await this.prisma.user.findUnique({
        where: { id: assigneeId },
        select: { id: true, name: true, role: true, isActive: true, memberships: { where: { team: { isActive: true } }, select: { teamId: true } } },
      });
      if (!assignee || !assignee.isActive || assignee.role === 'CUSTOMER') {
        throw new BadRequestException('Tickets can only be assigned to active support staff or administrators');
      }
    }

    // Work out the team the ticket will belong to.
    let targetTeamId = dto.teamId ?? ticket.teamId;
    if (assignee && assignee.role === 'SUPPORT_STAFF') {
      const teams = assignee.memberships.map((m) => m.teamId);
      if (!dto.teamId && (!targetTeamId || !teams.includes(targetTeamId))) targetTeamId = teams[0] ?? null;
      if (!targetTeamId || !teams.includes(targetTeamId)) {
        throw new BadRequestException(`${assignee.name} is not a member of the selected team`);
      }
    }
    if (dto.teamId) {
      const team = await this.prisma.team.findUnique({ where: { id: dto.teamId } });
      if (!team || !team.isActive) throw new BadRequestException('Choose an active team');
    }

    // Permission check (backend-enforced).
    if (user.role === 'SUPPORT_STAFF') {
      const claimAllowed = isClaim && (ticket.teamId === null || user.teamIds.includes(ticket.teamId)) && (!targetTeamId || user.teamIds.includes(targetTeamId));
      if (!claimAllowed && !this.access.canAssignOthers(user, ticket.teamId, targetTeamId)) {
        throw new ForbiddenException('Only administrators and team leads can assign tickets to other people. You can claim unassigned tickets in your own team.');
      }
    }

    const changedAssignee = (assigneeId ?? null) !== ticket.assignedToId;
    const changedTeam = (targetTeamId ?? null) !== ticket.teamId;
    if (!changedAssignee && !changedTeam) throw new BadRequestException('Nothing to change: the ticket already has this assignment');
    if (changedAssignee && ticket.assignedToId && assigneeId && !dto.reason) {
      throw new BadRequestException('Give a reason when reassigning a ticket');
    }

    let toStatus: TicketStatus = ticket.status;
    if (assigneeId && ticket.status === 'OPEN') toStatus = 'ASSIGNED';
    if (!assigneeId && ticket.status !== 'OPEN') toStatus = 'OPEN';

    const previousAssignee = ticket.assignedToId
      ? await this.prisma.user.findUnique({ where: { id: ticket.assignedToId }, select: { id: true, name: true } })
      : null;
    const [fromTeam, toTeam] = await Promise.all([
      ticket.teamId ? this.prisma.team.findUnique({ where: { id: ticket.teamId }, select: { name: true } }) : null,
      targetTeamId ? this.prisma.team.findUnique({ where: { id: targetTeamId }, select: { name: true } }) : null,
    ]);

    await this.prisma.$transaction(async (tx) => {
      // Optimistic check: only succeeds if nobody else changed the assignment meanwhile.
      const result = await tx.ticket.updateMany({
        where: { id: ticketId, assignedToId: ticket.assignedToId, teamId: ticket.teamId, status: ticket.status },
        data: { assignedToId: assigneeId ?? null, teamId: targetTeamId ?? null, status: toStatus },
      });
      if (result.count === 0) throw new ConflictException('This ticket was assigned by someone else just now. Reload and try again.');

      await tx.ticketAssignmentHistory.create({
        data: {
          ticketId,
          fromUserId: ticket.assignedToId,
          toUserId: assigneeId ?? null,
          fromTeamId: ticket.teamId,
          toTeamId: targetTeamId ?? null,
          assignedById: user.id,
          reason: dto.reason || (isClaim ? 'Claimed from queue' : null),
        },
      });
      if (toStatus !== ticket.status) await this.history.status(ticketId, ticket.status, toStatus, user.id, null, tx);

      if (changedAssignee) {
        const action = !assigneeId ? 'UNASSIGNED' : ticket.assignedToId ? 'REASSIGNED' : 'ASSIGNED';
        const description = !assigneeId
          ? `Unassigned from ${previousAssignee?.name} by ${user.name}`
          : ticket.assignedToId
            ? `Reassigned from ${previousAssignee?.name} to ${assignee?.name} by ${user.name}`
            : isClaim
              ? `${user.name} claimed the ticket`
              : `Assigned to ${assignee?.name} by ${user.name}`;
        await this.history.event({ ticketId, actorId: user.id, action, oldValue: previousAssignee?.name, newValue: assignee?.name, description }, tx);
      }
      if (changedTeam) {
        await this.history.event({ ticketId, actorId: user.id, action: 'TEAM_CHANGED', oldValue: fromTeam?.name, newValue: toTeam?.name, description: `Team changed from ${fromTeam?.name ?? 'none'} to ${toTeam?.name ?? 'none'}` }, tx);
      }
      if (toStatus !== ticket.status) {
        // Customer-visible status event, without staff names.
        await this.history.event({ ticketId, actorId: null, action: 'STATUS_CHANGED', oldValue: ticket.status, newValue: toStatus, description: toStatus === 'ASSIGNED' ? 'Ticket assigned to a support agent' : 'Ticket returned to the support queue', isInternal: false }, tx);
      }

      if (assigneeId && changedAssignee) {
        await this.notifications.notify(
          { recipientIds: [assigneeId], ticketId, type: ticket.assignedToId ? 'TICKET_REASSIGNED' : 'TICKET_ASSIGNED', title: `${ticket.reference} assigned to you`, message: `${ticket.priority} · ${ticket.subject}`, excludeUserId: user.id },
          tx,
        );
      }
      if (ticket.assignedToId && changedAssignee) {
        await this.notifications.notify(
          { recipientIds: [ticket.assignedToId], ticketId, type: 'TICKET_REASSIGNED', title: `${ticket.reference} reassigned`, message: assignee ? `Now handled by ${assignee.name}.` : 'Returned to the team queue.', excludeUserId: user.id },
          tx,
        );
      }
      if (toStatus === 'ASSIGNED') {
        await this.notifications.notify(
          { recipientIds: [ticket.customerId], ticketId, type: 'TICKET_ASSIGNED', title: `${ticket.reference} is being handled`, message: 'A support agent has been assigned to your ticket.' },
          tx,
        );
      }
      if (!assigneeId && targetTeamId) {
        await this.notifications.notify(
          { recipientIds: await this.notifications.teamMemberIds(targetTeamId, false, tx), ticketId, type: 'TICKET_REASSIGNED', title: `${ticket.reference} is unassigned`, message: `The ticket is waiting in the ${toTeam?.name} queue.`, excludeUserId: user.id },
          tx,
        );
      }
    });

    return this.tickets.findOne(user, ticketId);
  }

  async listHistory(user: AuthUser, ticketId: string) {
    if (user.role === 'CUSTOMER') throw new ForbiddenException('Assignment history is only available to support staff');
    await this.access.getAccessibleTicket(user, ticketId);
    return this.prisma.ticketAssignmentHistory.findMany({
      where: { ticketId },
      orderBy: { createdAt: 'asc' },
      include: {
        fromUser: { select: { id: true, name: true } },
        toUser: { select: { id: true, name: true } },
        fromTeam: { select: { id: true, name: true } },
        toTeam: { select: { id: true, name: true } },
        assignedBy: { select: { id: true, name: true, role: true } },
      },
    });
  }
}
