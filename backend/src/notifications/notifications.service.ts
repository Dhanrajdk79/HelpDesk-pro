import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { paginate } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationQueryDto } from './dto/notification-query.dto';

type Tx = Prisma.TransactionClient | PrismaService;

export interface NotifyInput {
  recipientIds: (string | null | undefined)[];
  ticketId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  /** The user who caused the event never notifies themselves. */
  excludeUserId?: string;
}

/**
 * In-app notifications. Callers must only pass text that is safe for every recipient;
 * internal-note text is never put in a notification (see MessagesService).
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notify(input: NotifyInput, tx: Tx = this.prisma): Promise<number> {
    const ids = [...new Set(input.recipientIds.filter((id): id is string => !!id && id !== input.excludeUserId))];
    if (ids.length === 0) return 0;
    const result = await tx.notification.createMany({
      data: ids.map((recipientId) => ({
        recipientId,
        ticketId: input.ticketId ?? null,
        type: input.type,
        title: input.title.slice(0, 150),
        message: input.message.slice(0, 500),
      })),
    });
    return result.count;
  }

  /** Active admins, used for escalation and creation alerts. */
  async adminIds(tx: Tx = this.prisma): Promise<string[]> {
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } });
    return admins.map((a) => a.id);
  }

  /** Active staff members of a team (optionally only team leads). */
  async teamMemberIds(teamId: string | null | undefined, leadsOnly = false, tx: Tx = this.prisma): Promise<string[]> {
    if (!teamId) return [];
    const members = await tx.teamMember.findMany({
      where: { teamId, ...(leadsOnly ? { isLead: true } : {}), user: { isActive: true } },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  async list(userId: string, query: NotificationQueryDto) {
    const where: Prisma.NotificationWhereInput = { recipientId: userId };
    if (query.unread) where.isRead = false;
    const [total, data] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { ticket: { select: { id: true, reference: true } } },
      }),
    ]);
    return paginate(data, total, query.page, query.pageSize);
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.notification.count({ where: { recipientId: userId, isRead: false } });
    return { count };
  }

  async markRead(userId: string, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, recipientId: userId },
      data: { isRead: true, readAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundException('Notification not found');
    return { success: true };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }
}
