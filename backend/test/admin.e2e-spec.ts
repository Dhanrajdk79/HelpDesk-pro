import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, login } from './helpers';

describe('Administration (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    admin = await login(app, 'admin');
  });
  afterAll(() => app.close());

  it('ADM-01 lists and searches users without password hashes', async () => {
    const res = await http().get('/api/users?search=sara').set(auth(admin)).expect(200);
    expect(res.body.data[0].email).toBe('sara.lee@helpdeskpro.test');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });

  it('ADM-02 creates a staff account in a team; the new staff member can log in', async () => {
    const team = await prisma.team.findFirstOrThrow({ where: { name: 'General Support' } });
    const email = `new.staff.${Date.now()}@helpdeskpro.test`;
    const res = await http().post('/api/users').set(auth(admin)).send({ name: 'New Staff', email, password: 'Staff12345', role: 'SUPPORT_STAFF', teamIds: [team.id] }).expect(201);
    expect(res.body.memberships[0].team.name).toBe('General Support');
    await http().post('/api/auth/login').send({ email, password: 'Staff12345' }).expect(200);
  });

  it('ADM-03 protects the last active administrator and self changes', async () => {
    const me = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@helpdeskpro.test' } });
    await http().patch(`/api/users/${me.id}/status`).set(auth(admin)).send({ isActive: false }).expect(403);
    await http().patch(`/api/users/${me.id}`).set(auth(admin)).send({ role: 'CUSTOMER' }).expect(403);

    const second = await http().post('/api/users').set(auth(admin)).send({ name: 'Second Admin', email: `admin2.${Date.now()}@helpdeskpro.test`, password: 'Admin12345', role: 'ADMIN' }).expect(201);
    const secondToken = (await http().post('/api/auth/login').send({ email: second.body.email, password: 'Admin12345' }).expect(200)).body.accessToken;
    // the second admin deactivates the first: allowed (two admins exist)
    await http().patch(`/api/users/${me.id}/status`).set(auth(secondToken)).send({ isActive: false }).expect(200);
    // now the second admin is the last one: cannot be deactivated by anyone
    const res = await http().patch(`/api/users/${second.body.id}`).set(auth(secondToken)).send({ role: 'SUPPORT_STAFF' });
    expect(res.status).toBe(403);
    // restore
    await http().patch(`/api/users/${me.id}/status`).set(auth(secondToken)).send({ isActive: true }).expect(200);
    admin = await login(app, 'admin');
    const last = await http().patch(`/api/users/${second.body.id}/status`).set(auth(admin)).send({ isActive: false }).expect(200);
    expect(last.body.isActive).toBe(false);
    const meId = me.id;
    const blocked = await http().patch(`/api/users/${meId}/status`).set(auth(secondToken)).send({ isActive: false });
    expect(blocked.status).toBe(401); // the deactivated second admin's token no longer works
  });

  it('ADM-04 deactivating staff returns their open tickets to the queue', async () => {
    const nina = await prisma.user.findUniqueOrThrow({ where: { email: 'nina.patel@helpdeskpro.test' } });
    const before = await prisma.ticket.count({ where: { assignedToId: nina.id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] } } });
    expect(before).toBeGreaterThan(0);
    await http().patch(`/api/users/${nina.id}/status`).set(auth(admin)).send({ isActive: false }).expect(200);
    expect(await prisma.ticket.count({ where: { assignedToId: nina.id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] } } })).toBe(0);
    await http().patch(`/api/users/${nina.id}/status`).set(auth(admin)).send({ isActive: true }).expect(200);
  });

  it('ADM-05 manages teams and members', async () => {
    const created = await http().post('/api/teams').set(auth(admin)).send({ name: `QA Team ${Date.now()}`, description: 'Testing team' }).expect(201);
    await http().post('/api/teams').set(auth(admin)).send({ name: created.body.name }).expect(409);
    const omar = await prisma.user.findUniqueOrThrow({ where: { email: 'omar.haddad@helpdeskpro.test' } });
    const rahul = await prisma.user.findUniqueOrThrow({ where: { email: 'rahul.verma@example.test' } });
    const added = await http().post(`/api/teams/${created.body.id}/members`).set(auth(admin)).send({ userId: omar.id, isLead: true }).expect(201);
    expect(added.body.members).toHaveLength(1);
    await http().post(`/api/teams/${created.body.id}/members`).set(auth(admin)).send({ userId: rahul.id }).expect(400);
    await http().delete(`/api/teams/${created.body.id}/members/${omar.id}`).set(auth(admin)).expect(200);
    const off = await http().patch(`/api/teams/${created.body.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
    expect(off.body.isActive).toBe(false);
  });

  it('ADM-06 manages categories; inactive ones are hidden from customers', async () => {
    const name = `Test Category ${Date.now()}`;
    const c = await http().post('/api/categories').set(auth(admin)).send({ name, description: 'For tests' }).expect(201);
    await http().patch(`/api/categories/${c.body.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
    const customer = await login(app, 'emma');
    const list = await http().get('/api/categories').set(auth(customer)).expect(200);
    expect(list.body.map((x: { name: string }) => x.name)).not.toContain(name);
    await http().post('/api/categories').set(auth(customer)).send({ name: 'Nope' }).expect(403);
  });

  it('ADM-07 updates SLA targets with validation, and new tickets use them', async () => {
    await http().put('/api/sla-rules').set(auth(admin)).send({ rules: [{ priority: 'LOW', firstResponseMinutes: 600, resolutionMinutes: 300, warningPercent: 75 }] }).expect(400);
    const res = await http().put('/api/sla-rules').set(auth(admin)).send({ rules: [{ priority: 'LOW', firstResponseMinutes: 600, resolutionMinutes: 3000, warningPercent: 80 }] }).expect(200);
    expect(res.body.find((r: { priority: string }) => r.priority === 'LOW')).toMatchObject({ firstResponseMinutes: 600, resolutionMinutes: 3000 });
    const rule = await prisma.slaRule.findUniqueOrThrow({ where: { priority: 'LOW' } });
    expect(rule.warningPercent).toBe(80);
    await http().put('/api/sla-rules').set(auth(admin)).send({ rules: [{ priority: 'LOW', firstResponseMinutes: 1440, resolutionMinutes: 4320, warningPercent: 75 }] }).expect(200);
  });

  it('ADM-08 creates escalation rules and runs maintenance', async () => {
    await http().post('/api/escalation-rules').set(auth(admin)).send({ name: 'Test rule any unassigned', condition: 'UNASSIGNED_FOR', thresholdMinutes: 0, action: 'NOTIFY_ADMINS' }).expect(201);
    const run = await http().post('/api/sla/maintenance').set(auth(admin)).expect(201);
    expect(run.body).toEqual(expect.objectContaining({ autoClosed: expect.any(Number), escalations: expect.any(Number) }));
    expect(run.body.escalations).toBeGreaterThan(0);
    const again = await http().post('/api/sla/maintenance').set(auth(admin)).expect(201);
    expect(again.body.escalations).toBe(0); // each rule fires once per ticket
  });

  it('ADM-09 protects the cron maintenance endpoint with a token', async () => {
    await http().post('/api/sla/maintenance/cron').expect(401);
    await http().post('/api/sla/maintenance/cron').set('X-Maintenance-Token', 'wrong-token-value-000000000').expect(401);
    await http().post('/api/sla/maintenance/cron').set('X-Maintenance-Token', process.env.MAINTENANCE_TOKEN!).expect(201);
  });

  it('ADM-10 reports use live data, support filters and expose sample sizes', async () => {
    const all = await http().get('/api/reports/overview').set(auth(admin)).expect(200);
    expect(all.body.summary.totalTickets).toBe(await prisma.ticket.count());
    expect(all.body.summary.avgResolutionMinutes).toEqual({ value: expect.any(Number), sampleSize: expect.any(Number) });
    expect(all.body.byStatus).toHaveLength(6);
    expect(all.body.monthly.length).toBeGreaterThan(1);

    const team = await prisma.team.findFirstOrThrow({ where: { name: 'Billing Support' } });
    const filtered = await http().get(`/api/reports/overview?teamId=${team.id}&status=CLOSED`).set(auth(admin)).expect(200);
    expect(filtered.body.summary.totalTickets).toBe(await prisma.ticket.count({ where: { teamId: team.id, status: 'CLOSED' } }));

    const empty = await http().get('/api/reports/overview?from=2000-01-01&to=2000-01-31').set(auth(admin)).expect(200);
    expect(empty.body.summary.avgResolutionMinutes).toEqual({ value: null, sampleSize: 0 });
  });

  it('ADM-11 exports CSV reports', async () => {
    const res = await http().get('/api/reports/export/tickets').set(auth(admin)).expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="helpdesk-tickets-report-/);
    expect(res.text).toContain('Reference,Subject,Customer');
    await http().get('/api/reports/export/unknown').set(auth(admin)).expect(400);
  });

  it('ADM-12 staff see their own performance only', async () => {
    const sara = await login(app, 'sara');
    const res = await http().get('/api/reports/my-performance').set(auth(sara)).expect(200);
    expect(res.body).toEqual(expect.objectContaining({ activeAssigned: expect.any(Number), resolvedTotal: expect.any(Number) }));
    await http().get('/api/reports/staff-activity').set(auth(sara)).expect(403);
    const activity = await http().get('/api/reports/staff-activity').set(auth(admin)).expect(200);
    expect(activity.body.data.length).toBeGreaterThan(0);
  });

  it('ADM-13 records audit logs that admins can read', async () => {
    const res = await http().get('/api/audit-logs?entityType=User').set(auth(admin)).expect(200);
    expect(res.body.data.map((l: { action: string }) => l.action)).toEqual(expect.arrayContaining(['USER_CREATED']));
  });

  it('ADM-14 updates application settings', async () => {
    const res = await http().put('/api/settings').set(auth(admin)).send({ reopenWindowDays: 10 }).expect(200);
    expect(res.body.reopenWindowDays).toBe(10);
    await http().put('/api/settings').set(auth(admin)).send({ reopenWindowDays: 7, unknownSetting: 1 }).expect(400);
    await http().put('/api/settings').set(auth(admin)).send({ reopenWindowDays: 7 }).expect(200);
  });
});
