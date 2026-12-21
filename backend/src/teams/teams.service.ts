import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { AddMemberDto, CreateTeamDto, UpdateTeamDto } from './dto/teams.dto';

const TEAM_INCLUDE = {
  members: {
    select: { id: true, isLead: true, createdAt: true, user: { select: { id: true, name: true, email: true, role: true, isActive: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
  _count: { select: { tickets: true } },
};

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  list(includeInactive: boolean) {
    return this.prisma.team.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: TEAM_INCLUDE,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const team = await this.prisma.team.findUnique({ where: { id }, include: TEAM_INCLUDE });
    if (!team) throw new NotFoundException('Team not found');
    return team;
  }

  async create(dto: CreateTeamDto, actor: AuthUser, ip?: string) {
    await this.assertNameFree(dto.name);
    return this.prisma.$transaction(async (tx) => {
      const team = await tx.team.create({ data: { name: dto.name, description: dto.description || null } });
      await this.audit.log({ actorId: actor.id, action: 'TEAM_CREATED', entityType: 'Team', entityId: team.id, after: team, ipAddress: ip }, tx);
      return tx.team.findUniqueOrThrow({ where: { id: team.id }, include: TEAM_INCLUDE });
    });
  }

  async update(id: string, dto: UpdateTeamDto, actor: AuthUser, ip?: string) {
    const before = await this.findOne(id);
    if (dto.name && dto.name.toLowerCase() !== before.name.toLowerCase()) await this.assertNameFree(dto.name);
    return this.prisma.$transaction(async (tx) => {
      const team = await tx.team.update({ where: { id }, data: dto });
      await this.audit.log({
        actorId: actor.id,
        action: dto.isActive === false ? 'TEAM_DEACTIVATED' : dto.isActive === true && !before.isActive ? 'TEAM_ACTIVATED' : 'TEAM_UPDATED',
        entityType: 'Team',
        entityId: id,
        before: { name: before.name, description: before.description, isActive: before.isActive },
        after: team,
        ipAddress: ip,
      }, tx);
      return tx.team.findUniqueOrThrow({ where: { id }, include: TEAM_INCLUDE });
    });
  }

  async addMember(teamId: string, dto: AddMemberDto, actor: AuthUser, ip?: string) {
    await this.findOne(teamId);
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'CUSTOMER') throw new BadRequestException('Only support staff and administrators can join a team');
    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.upsert({
        where: { teamId_userId: { teamId, userId: dto.userId } },
        create: { teamId, userId: dto.userId, isLead: dto.isLead ?? false },
        update: { isLead: dto.isLead ?? false },
      });
      await this.audit.log({ actorId: actor.id, action: 'TEAM_MEMBER_ADDED', entityType: 'Team', entityId: teamId, after: { userId: dto.userId, isLead: dto.isLead ?? false }, ipAddress: ip }, tx);
    });
    return this.findOne(teamId);
  }

  async removeMember(teamId: string, userId: string, actor: AuthUser, ip?: string) {
    const result = await this.prisma.teamMember.deleteMany({ where: { teamId, userId } });
    if (result.count === 0) throw new NotFoundException('This user is not a member of the team');
    await this.audit.log({ actorId: actor.id, action: 'TEAM_MEMBER_REMOVED', entityType: 'Team', entityId: teamId, before: { userId }, ipAddress: ip });
    return this.findOne(teamId);
  }

  private async assertNameFree(name: string) {
    const existing = await this.prisma.team.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (existing) throw new ConflictException('A team with this name already exists');
  }
}
