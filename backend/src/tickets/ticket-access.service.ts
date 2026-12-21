import { Global, Injectable, Module, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The single place that decides which tickets a user may see.
 *  - CUSTOMER: only tickets where customerId = their id.
 *  - SUPPORT_STAFF: tickets assigned to them, tickets of their teams, and tickets with no team yet.
 *  - ADMIN: everything.
 * The scope is added to the database WHERE clause, so out-of-scope rows are never loaded.
 * Out-of-scope tickets answer 404 (not 403) so ticket ids cannot be probed.
 */
@Injectable()
export class TicketAccessService {
  constructor(private readonly prisma: PrismaService) {}

  scope(user: AuthUser): Prisma.TicketWhereInput {
    if (user.role === 'ADMIN') return {};
    if (user.role === 'CUSTOMER') return { customerId: user.id };
    return {
      OR: [{ assignedToId: user.id }, { teamId: { in: user.teamIds } }, { teamId: null }],
    };
  }

  async getAccessibleTicket(user: AuthUser, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({ where: { AND: [{ id: ticketId }, this.scope(user)] } });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  isStaff(user: AuthUser): boolean {
    return user.role === 'SUPPORT_STAFF' || user.role === 'ADMIN';
  }

  /** Admins, or staff with the team-lead flag on the ticket's team. */
  canAssignOthers(user: AuthUser, ticketTeamId: string | null, targetTeamId?: string | null): boolean {
    if (user.role === 'ADMIN') return true;
    if (user.role !== 'SUPPORT_STAFF') return false;
    const sourceOk = ticketTeamId === null || user.leadTeamIds.includes(ticketTeamId);
    const targetOk = !targetTeamId || user.leadTeamIds.includes(targetTeamId);
    return sourceOk && targetOk;
  }
}

@Global()
@Module({ providers: [TicketAccessService], exports: [TicketAccessService] })
export class TicketAccessModule {}
