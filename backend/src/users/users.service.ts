import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { hashPassword } from '../auth/password';
import { paginate } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminResetPasswordDto, CreateUserDto, StaffQueryDto, UpdateUserDto, UserQueryDto } from './dto/users.dto';
import { PUBLIC_USER_SELECT } from './user-select';

type Tx = Prisma.TransactionClient;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
    private readonly history: TicketHistoryService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(query: UserQueryDto) {
    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.teamId) where.memberships = { some: { teamId: query.teamId } };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: PUBLIC_USER_SELECT,
        orderBy: [{ role: 'desc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return paginate(data, total, query.page, query.pageSize);
  }

  /** Assignable people for dropdowns: active staff (and admins), with their teams. */
  staff(query: StaffQueryDto) {
    const roles: Role[] = query.includeAdmins === 'false' ? ['SUPPORT_STAFF'] : ['SUPPORT_STAFF', 'ADMIN'];
    return this.prisma.user.findMany({
      where: { role: { in: roles }, isActive: true, ...(query.teamId ? { memberships: { some: { teamId: query.teamId } } } : {}) },
      select: { id: true, name: true, email: true, role: true, memberships: { select: { isLead: true, team: { select: { id: true, name: true } } } } },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(dto: CreateUserDto, actor: AuthUser, ip?: string) {
    if (await this.prisma.user.findUnique({ where: { email: dto.email } })) {
      throw new ConflictException('An account with this email already exists');
    }
    if (dto.role === 'CUSTOMER' && (dto.teamIds?.length || dto.leadTeamIds?.length)) {
      throw new BadRequestException('Customers cannot be team members');
    }
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: dto.name, email: dto.email, phone: dto.phone || null, role: dto.role, passwordHash: await hashPassword(dto.password) },
      });
      await this.syncTeams(tx, user.id, dto.teamIds, dto.leadTeamIds);
      const result = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: PUBLIC_USER_SELECT });
      await this.audit.log({ actorId: actor.id, action: 'USER_CREATED', entityType: 'User', entityId: user.id, after: result, ipAddress: ip }, tx);
      return result;
    });
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser, ip?: string) {
    const before = await this.findOne(id);
    if (dto.role && dto.role !== before.role) {
      if (id === actor.id) throw new ForbiddenException('You cannot change your own role');
      if (before.role === 'ADMIN') await this.assertNotLastAdmin(id);
    }
    const nextRole = dto.role ?? before.role;
    if (nextRole === 'CUSTOMER' && (dto.teamIds?.length || dto.leadTeamIds?.length)) {
      throw new BadRequestException('Customers cannot be team members');
    }
    if (dto.email && dto.email !== before.email) {
      const taken = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (taken) throw new ConflictException('An account with this email already exists');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}),
          ...(dto.role !== undefined ? { role: dto.role } : {}),
        },
      });
      if (nextRole === 'CUSTOMER') await tx.teamMember.deleteMany({ where: { userId: id } });
      else if (dto.teamIds !== undefined || dto.leadTeamIds !== undefined) {
        const current = before.memberships;
        await this.syncTeams(
          tx,
          id,
          dto.teamIds ?? current.map((m) => m.team.id),
          dto.leadTeamIds ?? current.filter((m) => m.isLead).map((m) => m.team.id),
        );
      }
      const after = await tx.user.findUniqueOrThrow({ where: { id }, select: PUBLIC_USER_SELECT });
      await this.audit.log({ actorId: actor.id, action: dto.role && dto.role !== before.role ? 'USER_ROLE_CHANGED' : 'USER_UPDATED', entityType: 'User', entityId: id, before, after, ipAddress: ip }, tx);
      return after;
    });
  }

  /** Activate / deactivate. Deactivating staff returns their open tickets to the team queue (BR-16). */
  async setStatus(id: string, isActive: boolean, actor: AuthUser, ip?: string) {
    if (id === actor.id) throw new ForbiddenException('You cannot change your own account status');
    const user = await this.findOne(id);
    if (user.isActive === isActive) return user;
    if (!isActive && user.role === 'ADMIN') await this.assertNotLastAdmin(id);

    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { isActive } });
      if (!isActive && user.role !== 'CUSTOMER') {
        const open = await tx.ticket.findMany({
          where: { assignedToId: id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] } },
          select: { id: true, reference: true, status: true, teamId: true },
        });
        for (const t of open) {
          const toStatus = t.status === 'ASSIGNED' ? 'OPEN' : t.status;
          await tx.ticket.update({ where: { id: t.id }, data: { assignedToId: null, status: toStatus } });
          await tx.ticketAssignmentHistory.create({
            data: { ticketId: t.id, fromUserId: id, toUserId: null, fromTeamId: t.teamId, toTeamId: t.teamId, assignedById: actor.id, reason: 'Assignee account deactivated' },
          });
          if (toStatus !== t.status) await this.history.status(t.id, t.status, toStatus, actor.id, 'Assignee deactivated', tx);
          await this.history.event({ ticketId: t.id, actorId: actor.id, action: 'UNASSIGNED', oldValue: user.name, description: `Unassigned from ${user.name} because the account was deactivated` }, tx);
          const leads = await this.notifications.teamMemberIds(t.teamId, true, tx);
          await this.notifications.notify({ recipientIds: [...leads, ...(await this.notifications.adminIds(tx))], ticketId: t.id, type: 'TICKET_REASSIGNED', title: `${t.reference} needs a new assignee`, message: `${user.name} was deactivated; the ticket is back in the team queue.`, excludeUserId: actor.id }, tx);
        }
      }
      await this.audit.log({ actorId: actor.id, action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', entityType: 'User', entityId: id, before: { isActive: user.isActive }, after: { isActive }, ipAddress: ip }, tx);
      return tx.user.findUniqueOrThrow({ where: { id }, select: PUBLIC_USER_SELECT });
    });
  }

  async resetPassword(id: string, dto: AdminResetPasswordDto, actor: AuthUser, ip?: string) {
    await this.findOne(id);
    await this.prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(dto.password) } });
    await this.audit.log({ actorId: actor.id, action: 'USER_PASSWORD_RESET', entityType: 'User', entityId: id, ipAddress: ip });
    return { message: 'Password reset successfully' };
  }

  /** BR-28: there must always be at least one active administrator. */
  private async assertNotLastAdmin(userId: string) {
    const others = await this.prisma.user.count({ where: { role: 'ADMIN', isActive: true, id: { not: userId } } });
    if (others === 0) throw new BadRequestException('This is the last active administrator and cannot be deactivated or demoted');
  }

  private async syncTeams(tx: Tx, userId: string, teamIds: string[] = [], leadTeamIds: string[] = []) {
    const all = [...new Set([...teamIds, ...leadTeamIds])];
    if (all.length) {
      const found = await tx.team.count({ where: { id: { in: all } } });
      if (found !== all.length) throw new BadRequestException('One or more teams do not exist');
    }
    await tx.teamMember.deleteMany({ where: { userId, teamId: { notIn: all } } });
    for (const teamId of all) {
      const isLead = leadTeamIds.includes(teamId);
      await tx.teamMember.upsert({
        where: { teamId_userId: { teamId, userId } },
        create: { teamId, userId, isLead },
        update: { isLead },
      });
    }
  }
}
