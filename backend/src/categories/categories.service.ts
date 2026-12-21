import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/categories.dto';

const INCLUDE = { defaultTeam: { select: { id: true, name: true } }, _count: { select: { tickets: true } } };

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  list(includeInactive: boolean) {
    return this.prisma.ticketCategory.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: INCLUDE,
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateCategoryDto, actor: AuthUser, ip?: string) {
    await this.assertNameFree(dto.name);
    await this.assertTeam(dto.defaultTeamId);
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.ticketCategory.create({
        data: { name: dto.name, description: dto.description || null, defaultTeamId: dto.defaultTeamId ?? null },
        include: INCLUDE,
      });
      await this.audit.log({ actorId: actor.id, action: 'CATEGORY_CREATED', entityType: 'TicketCategory', entityId: category.id, after: category, ipAddress: ip }, tx);
      return category;
    });
  }

  async update(id: string, dto: UpdateCategoryDto, actor: AuthUser, ip?: string) {
    const before = await this.prisma.ticketCategory.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Category not found');
    if (dto.name && dto.name.toLowerCase() !== before.name.toLowerCase()) await this.assertNameFree(dto.name);
    await this.assertTeam(dto.defaultTeamId);
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.ticketCategory.update({ where: { id }, data: dto, include: INCLUDE });
      await this.audit.log({
        actorId: actor.id,
        action: dto.isActive === false ? 'CATEGORY_DEACTIVATED' : 'CATEGORY_UPDATED',
        entityType: 'TicketCategory',
        entityId: id,
        before,
        after: category,
        ipAddress: ip,
      }, tx);
      return category;
    });
  }

  private async assertNameFree(name: string) {
    const existing = await this.prisma.ticketCategory.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (existing) throw new ConflictException('A category with this name already exists');
  }

  private async assertTeam(teamId?: string | null) {
    if (!teamId) return;
    const team = await this.prisma.team.findUnique({ where: { id: teamId } });
    if (!team || !team.isActive) throw new BadRequestException('Default team must be an active team');
  }
}
