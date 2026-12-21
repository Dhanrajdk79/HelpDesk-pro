import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { endOfDay } from '../audit-logs/audit-logs.service';
import { paginate } from '../common/dto/pagination.dto';
import { toCsv } from '../common/utils/csv';
import { PrismaService } from '../prisma/prisma.service';
import { ACTIVE_STATUSES } from '../sla/sla.utils';
import { ActivityQueryDto, EXPORT_TYPES, ReportQueryDto } from './dto/report-query.dto';

interface AvgRow {
  avg: number | null;
  n: bigint | number;
}

const num = (v: bigint | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

/**
 * Reports built from live PostgreSQL data. Formulas are documented in docs/API_DOCUMENTATION.md
 * ("Report formulas"). Averages always come with their sample size n; when n = 0 the average is
 * null and the UI shows "Not enough data" instead of a misleading 0.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Same filters as a Prisma where-clause ... */
  private where(q: ReportQueryDto): Prisma.TicketWhereInput {
    const where: Prisma.TicketWhereInput = {};
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: endOfDay(q.to) } : {}) };
    if (q.teamId) where.teamId = q.teamId;
    if (q.staffId) where.assignedToId = q.staffId;
    if (q.categoryId) where.categoryId = q.categoryId;
    if (q.status?.length) where.status = { in: q.status };
    if (q.priority?.length) where.priority = { in: q.priority };
    return where;
  }

  /** ... and as a parameterised SQL fragment (never string-concatenated user input). */
  private sqlWhere(q: ReportQueryDto): Prisma.Sql {
    const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (q.from) parts.push(Prisma.sql`t."createdAt" >= ${new Date(q.from)}`);
    if (q.to) parts.push(Prisma.sql`t."createdAt" <= ${endOfDay(q.to)}`);
    if (q.teamId) parts.push(Prisma.sql`t."teamId" = ${q.teamId}`);
    if (q.staffId) parts.push(Prisma.sql`t."assignedToId" = ${q.staffId}`);
    if (q.categoryId) parts.push(Prisma.sql`t."categoryId" = ${q.categoryId}`);
    if (q.status?.length) parts.push(Prisma.sql`t."status"::text IN (${Prisma.join(q.status)})`);
    if (q.priority?.length) parts.push(Prisma.sql`t."priority"::text IN (${Prisma.join(q.priority)})`);
    return Prisma.join(parts, ' AND ');
  }

  private async averages(w: Prisma.Sql) {
    const [first] = await this.prisma.$queryRaw<AvgRow[]>`
      SELECT AVG(EXTRACT(EPOCH FROM (t."firstResponseAt" - t."createdAt")) / 60)::float AS avg, COUNT(*) AS n
      FROM "Ticket" t WHERE ${w} AND t."firstResponseAt" IS NOT NULL`;
    const [resolution] = await this.prisma.$queryRaw<AvgRow[]>`
      SELECT AVG(EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60)::float AS avg, COUNT(*) AS n
      FROM "Ticket" t WHERE ${w} AND t."resolvedAt" IS NOT NULL`;
    return {
      avgFirstResponseMinutes: { value: num(first.n) ? round1(first.avg) : null, sampleSize: num(first.n) },
      avgResolutionMinutes: { value: num(resolution.n) ? round1(resolution.avg) : null, sampleSize: num(resolution.n) },
    };
  }

  async overview(q: ReportQueryDto) {
    const where = this.where(q);
    const w = this.sqlWhere(q);
    const now = new Date();
    const active = Prisma.join(ACTIVE_STATUSES);

    const [total, byStatus, byPriority, byCategoryRaw, byTeamRaw, avgs] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.ticket.groupBy({ by: ['priority'], where, _count: { _all: true } }),
      this.prisma.ticket.groupBy({ by: ['categoryId'], where, _count: { _all: true } }),
      this.prisma.ticket.groupBy({ by: ['teamId'], where, _count: { _all: true } }),
      this.averages(w),
    ]);

    const [sla] = await this.prisma.$queryRaw<
      { overdue: bigint; breached: bigint; frBreached: bigint; resolvedWithDue: bigint; metOnTime: bigint }[]
    >`
      SELECT
        COUNT(*) FILTER (WHERE t."status"::text IN (${active}) AND t."dueAt" < ${now}) AS overdue,
        COUNT(*) FILTER (WHERE (t."resolvedAt" IS NOT NULL AND t."resolvedAt" > t."dueAt")
                            OR (t."status"::text IN (${active}) AND t."dueAt" < ${now})) AS breached,
        COUNT(*) FILTER (WHERE (t."firstResponseAt" IS NOT NULL AND t."firstResponseAt" > t."firstResponseDueAt")
                            OR (t."firstResponseAt" IS NULL AND t."status"::text IN (${active}) AND t."firstResponseDueAt" < ${now})) AS "frBreached",
        COUNT(*) FILTER (WHERE t."resolvedAt" IS NOT NULL AND t."dueAt" IS NOT NULL) AS "resolvedWithDue",
        COUNT(*) FILTER (WHERE t."resolvedAt" IS NOT NULL AND t."dueAt" IS NOT NULL AND t."resolvedAt" <= t."dueAt") AS "metOnTime"
      FROM "Ticket" t WHERE ${w}`;

    const [categories, teams] = await Promise.all([
      this.prisma.ticketCategory.findMany({ select: { id: true, name: true } }),
      this.prisma.team.findMany({ select: { id: true, name: true } }),
    ]);

    const monthly = await this.prisma.$queryRaw<{ month: string; created: bigint; resolved: bigint }[]>`
      WITH filtered AS (SELECT t.* FROM "Ticket" t WHERE ${w}),
      created AS (SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month, COUNT(*) AS c FROM filtered GROUP BY 1),
      resolved AS (SELECT to_char(date_trunc('month', "resolvedAt"), 'YYYY-MM') AS month, COUNT(*) AS r FROM filtered WHERE "resolvedAt" IS NOT NULL GROUP BY 1)
      SELECT COALESCE(c.month, r.month) AS month, COALESCE(c.c, 0) AS created, COALESCE(r.r, 0) AS resolved
      FROM created c FULL OUTER JOIN resolved r ON c.month = r.month
      ORDER BY 1`;

    const resolvedWithDue = num(sla.resolvedWithDue);
    return {
      generatedAt: now.toISOString(),
      filters: q,
      summary: {
        totalTickets: total,
        openTickets: byStatus.filter((s) => ACTIVE_STATUSES.includes(s.status)).reduce((a, s) => a + s._count._all, 0),
        resolvedTickets: byStatus.filter((s) => s.status === 'RESOLVED' || s.status === 'CLOSED').reduce((a, s) => a + s._count._all, 0),
        overdueTickets: num(sla.overdue),
        slaBreachedTickets: num(sla.breached),
        firstResponseBreachedTickets: num(sla.frBreached),
        slaCompliancePercent: {
          value: resolvedWithDue ? Math.round((num(sla.metOnTime) / resolvedWithDue) * 1000) / 10 : null,
          sampleSize: resolvedWithDue,
        },
        ...avgs,
      },
      byStatus: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED'].map((status) => ({
        status,
        count: byStatus.find((r) => r.status === status)?._count._all ?? 0,
      })),
      byPriority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((priority) => ({
        priority,
        count: byPriority.find((r) => r.priority === priority)?._count._all ?? 0,
      })),
      byCategory: byCategoryRaw
        .map((r) => ({ categoryId: r.categoryId, name: categories.find((c) => c.id === r.categoryId)?.name ?? 'Unknown', count: r._count._all }))
        .sort((a, b) => b.count - a.count),
      byTeam: byTeamRaw
        .map((r) => ({ teamId: r.teamId, name: r.teamId ? (teams.find((t) => t.id === r.teamId)?.name ?? 'Unknown') : 'No team', count: r._count._all }))
        .sort((a, b) => b.count - a.count),
      staff: await this.staffTable(q),
      monthly: fillMonths(monthly.map((m) => ({ month: m.month, created: num(m.created), resolved: num(m.resolved) }))),
    };
  }

  /** Per staff member: tickets assigned (currently), resolved, and their average times. */
  async staffTable(q: ReportQueryDto) {
    const w = this.sqlWhere({ ...q, staffId: undefined } as ReportQueryDto);
    const rows = await this.prisma.$queryRaw<
      { id: string; name: string; role: string; isActive: boolean; assigned: bigint; resolved: bigint; avgFirst: number | null; nFirst: bigint; avgRes: number | null; met: bigint }[]
    >`
      SELECT u.id, u.name, u.role::text AS role, u."isActive",
        COUNT(t.id) AS assigned,
        COUNT(t.id) FILTER (WHERE t."resolvedAt" IS NOT NULL) AS resolved,
        AVG(EXTRACT(EPOCH FROM (t."firstResponseAt" - t."createdAt")) / 60) FILTER (WHERE t."firstResponseAt" IS NOT NULL)::float AS "avgFirst",
        COUNT(t.id) FILTER (WHERE t."firstResponseAt" IS NOT NULL) AS "nFirst",
        AVG(EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60) FILTER (WHERE t."resolvedAt" IS NOT NULL)::float AS "avgRes",
        COUNT(t.id) FILTER (WHERE t."resolvedAt" IS NOT NULL AND t."resolvedAt" <= t."dueAt") AS met
      FROM "User" u
      LEFT JOIN "Ticket" t ON t."assignedToId" = u.id AND ${w}
      WHERE u.role IN ('SUPPORT_STAFF', 'ADMIN') ${q.staffId ? Prisma.sql`AND u.id = ${q.staffId}` : Prisma.empty}
      GROUP BY u.id
      ORDER BY assigned DESC, u.name ASC`;
    return rows.map((r) => ({
      staffId: r.id,
      name: r.name,
      role: r.role,
      isActive: r.isActive,
      assignedTickets: num(r.assigned),
      resolvedTickets: num(r.resolved),
      avgFirstResponseMinutes: num(r.nFirst) ? round1(r.avgFirst) : null,
      avgResolutionMinutes: num(r.resolved) ? round1(r.avgRes) : null,
      slaMetPercent: num(r.resolved) ? Math.round((num(r.met) / num(r.resolved)) * 1000) / 10 : null,
    }));
  }

  /** "My performance" for a staff member. */
  async myPerformance(userId: string) {
    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * 86_400_000);
    const mine = Prisma.sql`t."assignedToId" = ${userId}`;
    const [activeAssigned, resolvedTotal, resolved30, overdue, replies, notes, avgs, [met]] = await Promise.all([
      this.prisma.ticket.count({ where: { assignedToId: userId, status: { in: ACTIVE_STATUSES } } }),
      this.prisma.ticket.count({ where: { assignedToId: userId, resolvedAt: { not: null } } }),
      this.prisma.ticket.count({ where: { assignedToId: userId, resolvedAt: { gte: since30 } } }),
      this.prisma.ticket.count({ where: { assignedToId: userId, status: { in: ACTIVE_STATUSES }, dueAt: { lt: now } } }),
      this.prisma.ticketMessage.count({ where: { senderId: userId, type: 'PUBLIC_REPLY' } }),
      this.prisma.ticketMessage.count({ where: { senderId: userId, type: 'INTERNAL_NOTE' } }),
      this.averages(mine),
      this.prisma.$queryRaw<{ n: bigint; met: bigint }[]>`
        SELECT COUNT(*) FILTER (WHERE t."resolvedAt" IS NOT NULL AND t."dueAt" IS NOT NULL) AS n,
               COUNT(*) FILTER (WHERE t."resolvedAt" IS NOT NULL AND t."resolvedAt" <= t."dueAt") AS met
        FROM "Ticket" t WHERE ${mine}`,
    ]);
    const monthly = await this.prisma.$queryRaw<{ month: string; resolved: bigint }[]>`
      SELECT to_char(date_trunc('month', t."resolvedAt"), 'YYYY-MM') AS month, COUNT(*) AS resolved
      FROM "Ticket" t WHERE ${mine} AND t."resolvedAt" >= ${new Date(now.getTime() - 180 * 86_400_000)}
      GROUP BY 1 ORDER BY 1`;
    return {
      activeAssigned,
      resolvedTotal,
      resolvedLast30Days: resolved30,
      overdueAssigned: overdue,
      publicReplies: replies,
      internalNotes: notes,
      ...avgs,
      slaMetPercent: { value: num(met.n) ? Math.round((num(met.met) / num(met.n)) * 1000) / 10 : null, sampleSize: num(met.n) },
      monthlyResolved: monthly.map((m) => ({ month: m.month, resolved: num(m.resolved) })),
    };
  }

  /** Staff activity feed: ticket events performed by staff and admins. */
  async staffActivity(q: ActivityQueryDto) {
    const where: Prisma.TicketEventWhereInput = { actor: { role: { in: ['SUPPORT_STAFF', 'ADMIN'] } } };
    if (q.staffId) where.actorId = q.staffId;
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: endOfDay(q.to) } : {}) };
    const [total, data] = await this.prisma.$transaction([
      this.prisma.ticketEvent.count({ where }),
      this.prisma.ticketEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: {
          id: true,
          action: true,
          description: true,
          createdAt: true,
          actor: { select: { id: true, name: true, role: true } },
          ticket: { select: { id: true, reference: true, subject: true } },
        },
      }),
    ]);
    return paginate(data, total, q.page, q.pageSize);
  }

  // ------------------------------------------------------------------ CSV export

  async exportCsv(type: string, q: ReportQueryDto): Promise<{ filename: string; csv: string }> {
    if (!EXPORT_TYPES.includes(type as (typeof EXPORT_TYPES)[number])) throw new BadRequestException(`Unknown report type. Use one of: ${EXPORT_TYPES.join(', ')}`);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `helpdesk-${type}-report-${stamp}.csv`;

    if (type === 'tickets') {
      const rows = await this.prisma.ticket.findMany({
        where: this.where(q),
        orderBy: { createdAt: 'desc' },
        take: 5000,
        include: { customer: { select: { name: true } }, category: { select: { name: true } }, team: { select: { name: true } }, assignedTo: { select: { name: true } } },
      });
      const iso = (d: Date | null) => (d ? d.toISOString() : '');
      return {
        filename,
        csv: toCsv(
          ['Reference', 'Subject', 'Customer', 'Category', 'Team', 'Assigned to', 'Priority', 'Status', 'Created', 'Due', 'First response', 'Resolved', 'Closed', 'Reopen count'],
          rows.map((t) => [t.reference, t.subject, t.customer.name, t.category.name, t.team?.name, t.assignedTo?.name, t.priority, t.status, iso(t.createdAt), iso(t.dueAt), iso(t.firstResponseAt), iso(t.resolvedAt), iso(t.closedAt), t.reopenCount]),
        ),
      };
    }

    const report = await this.overview(q);
    const s = report.summary;
    switch (type) {
      case 'summary':
        return {
          filename,
          csv: toCsv(['Metric', 'Value', 'Sample size'], [
            ['Total tickets', s.totalTickets, ''],
            ['Open (active) tickets', s.openTickets, ''],
            ['Resolved or closed tickets', s.resolvedTickets, ''],
            ['Overdue tickets', s.overdueTickets, ''],
            ['SLA breached tickets (resolution)', s.slaBreachedTickets, ''],
            ['First response breached tickets', s.firstResponseBreachedTickets, ''],
            ['SLA compliance %', s.slaCompliancePercent.value ?? 'Not enough data', s.slaCompliancePercent.sampleSize],
            ['Average first response (minutes)', s.avgFirstResponseMinutes.value ?? 'Not enough data', s.avgFirstResponseMinutes.sampleSize],
            ['Average resolution (minutes)', s.avgResolutionMinutes.value ?? 'Not enough data', s.avgResolutionMinutes.sampleSize],
          ]),
        };
      case 'status':
        return { filename, csv: toCsv(['Status', 'Tickets'], report.byStatus.map((r) => [r.status, r.count])) };
      case 'priority':
        return { filename, csv: toCsv(['Priority', 'Tickets'], report.byPriority.map((r) => [r.priority, r.count])) };
      case 'category':
        return { filename, csv: toCsv(['Category', 'Tickets'], report.byCategory.map((r) => [r.name, r.count])) };
      case 'team':
        return { filename, csv: toCsv(['Team', 'Tickets'], report.byTeam.map((r) => [r.name, r.count])) };
      case 'staff':
        return {
          filename,
          csv: toCsv(
            ['Staff member', 'Role', 'Active account', 'Assigned tickets', 'Resolved tickets', 'Avg first response (min)', 'Avg resolution (min)', 'SLA met %'],
            report.staff.map((r) => [r.name, r.role, r.isActive ? 'Yes' : 'No', r.assignedTickets, r.resolvedTickets, r.avgFirstResponseMinutes ?? '', r.avgResolutionMinutes ?? '', r.slaMetPercent ?? '']),
          ),
        };
      default:
        return { filename, csv: toCsv(['Month', 'Created', 'Resolved'], report.monthly.map((r) => [r.month, r.created, r.resolved])) };
    }
  }
}

/** Adds months with zero tickets so trend charts have no misleading gaps. */
export function fillMonths(rows: { month: string; created: number; resolved: number }[]) {
  if (rows.length === 0) return rows;
  const out: typeof rows = [];
  const [startY, startM] = rows[0].month.split('-').map(Number);
  const [endY, endM] = rows[rows.length - 1].month.split('-').map(Number);
  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(rows.find((r) => r.month === key) ?? { month: key, created: 0, resolved: 0 });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}
