import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, createApp, createTicket, login } from './helpers';

/** Assignment, status transitions, conversation visibility, history and notifications. */
describe('Ticket workflow (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: Record<'admin' | 'sara' | 'omar' | 'nina' | 'rahul' | 'emma', string>;
  let ids: Record<'sara' | 'omar' | 'nina', string>;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    const names = ['admin', 'sara', 'omar', 'nina', 'rahul', 'emma'] as const;
    const list = await Promise.all(names.map((n) => login(app, n)));
    tokens = Object.fromEntries(names.map((n, i) => [n, list[i]])) as typeof tokens;
    const staff = await prisma.user.findMany({ where: { role: 'SUPPORT_STAFF' } });
    const byEmail = (e: string) => staff.find((s) => s.email.startsWith(e))!.id;
    ids = { sara: byEmail('sara'), omar: byEmail('omar'), nina: byEmail('nina') };
  });
  afterAll(() => app.close());

  // ---------------------------------------------------------------- customer isolation
  it('PERM-01 customer sees only their own tickets', async () => {
    const res = await http().get('/api/tickets?pageSize=100').set(auth(tokens.rahul)).expect(200);
    const me = await prisma.user.findUniqueOrThrow({ where: { email: 'rahul.verma@example.test' } });
    const own = await prisma.ticket.count({ where: { customerId: me.id } });
    expect(res.body.meta.total).toBe(own);
    expect(res.body.data[0].customer).toBeUndefined(); // customer DTO has no other-customer fields
    expect(res.body.data[0].sla).toBeUndefined();
  });

  it("PERM-02 customer gets 404 for another customer's ticket and its sub-resources", async () => {
    const t = await createTicket(app, tokens.emma);
    await http().get(`/api/tickets/${t.id}`).set(auth(tokens.rahul)).expect(404);
    await http().get(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).expect(404);
    await http().get(`/api/tickets/${t.id}/history`).set(auth(tokens.rahul)).expect(404);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).field('body', 'Not my ticket').expect(404);
  });

  it('PERM-03 customer cannot use staff or admin operations', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.rahul)).send({ assigneeId: ids.sara }).expect(403);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.rahul)).send({ status: 'RESOLVED' }).expect(403);
    await http().get('/api/users').set(auth(tokens.rahul)).expect(403);
    await http().get('/api/reports/overview').set(auth(tokens.rahul)).expect(403);
    await http().get('/api/audit-logs').set(auth(tokens.rahul)).expect(403);
    await http().put('/api/settings').set(auth(tokens.rahul)).send({ autoCloseDays: 1 }).expect(403);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).field('body', 'Sneaky note').field('type', 'INTERNAL_NOTE').expect(403);
  });

  // ---------------------------------------------------------------- staff scope and assignment
  it('PERM-04 staff outside the team cannot see a team ticket', async () => {
    const t = await createTicket(app, tokens.rahul); // Technical Issue -> Technical Support (Sara, Nina)
    await http().get(`/api/tickets/${t.id}`).set(auth(tokens.sara)).expect(200);
    await http().get(`/api/tickets/${t.id}`).set(auth(tokens.omar)).expect(404);
  });

  it('PERM-05 staff cannot access admin-only operations', async () => {
    await http().get('/api/users').set(auth(tokens.sara)).expect(403);
    await http().post('/api/teams').set(auth(tokens.sara)).send({ name: 'Rogue team' }).expect(403);
    await http().put('/api/sla-rules').set(auth(tokens.sara)).send({ rules: [] }).expect(403);
    await http().get('/api/reports/overview').set(auth(tokens.sara)).expect(403);
    await http().post('/api/tickets').set(auth(tokens.sara)).field('subject', 'x').expect(403);
  });

  it('ASG-01 non-lead staff may claim but not assign to others', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.nina)).send({ assigneeId: ids.sara }).expect(403);
    const claimed = await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.nina)).send({ assigneeId: ids.nina }).expect(200);
    expect(claimed.body).toMatchObject({ status: 'ASSIGNED', assignedTo: { id: ids.nina } });
  });

  it('ASG-02 a second claim of the same ticket fails', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.nina)).send({ assigneeId: ids.nina }).expect(200);
    const res = await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara });
    expect(res.status).toBe(400); // reassigning needs a reason
  });

  it('ASG-03 team lead assigns and reassigns with a reason; history is recorded', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.nina }).expect(200);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara }).expect(400);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara, reason: 'Needs senior engineer' }).expect(200);
    const history = await http().get(`/api/tickets/${t.id}/assignments`).set(auth(tokens.sara)).expect(200);
    expect(history.body).toHaveLength(2);
    expect(history.body[1]).toMatchObject({ fromUser: { id: ids.nina }, toUser: { id: ids.sara }, reason: 'Needs senior engineer' });
    await http().get(`/api/tickets/${t.id}/assignments`).set(auth(tokens.rahul)).expect(403);
  });

  it('ASG-04 refuses to assign staff who are not in the team', async () => {
    const t = await createTicket(app, tokens.rahul);
    const res = await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.admin)).send({ assigneeId: ids.omar, teamId: t.team.id });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not a member/);
  });

  it('ASG-05 admin moves a ticket to another team by assigning a member of that team', async () => {
    const t = await createTicket(app, tokens.rahul);
    const res = await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.admin)).send({ assigneeId: ids.omar }).expect(200);
    expect(['Billing Support', 'Account Support']).toContain(res.body.team.name);
  });

  // ---------------------------------------------------------------- status transitions
  it('STS-01 enforces valid status transitions', async () => {
    const t = await createTicket(app, tokens.rahul);
    const bad = await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'RESOLVED', resolutionSummary: 'Fixed the problem quickly' }).expect(400);
    expect(bad.body.message).toMatch(/Cannot change status from OPEN to RESOLVED/);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'ASSIGNED' }).expect(400);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'CLOSED', note: 'duplicate' }).expect(403); // only admin closes unresolved
  });

  it('STS-02 full lifecycle: assign, work, wait, customer reply, resolve, reopen, close', async () => {
    const t = await createTicket(app, tokens.rahul, { priority: 'HIGH' });
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara }).expect(200);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'WAITING_FOR_CUSTOMER' }).expect(200);

    // BR-12: customer reply moves it back to IN_PROGRESS
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).field('body', 'Here is the extra information you asked for.').expect(201);
    expect((await http().get(`/api/tickets/${t.id}`).set(auth(tokens.sara))).body.status).toBe('IN_PROGRESS');

    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'RESOLVED' }).expect(400); // summary required
    const resolved = await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'RESOLVED', resolutionSummary: 'Cleared the cache on our side.' }).expect(200);
    expect(resolved.body.resolvedAt).toBeTruthy();
    expect(resolved.body.firstResponseAt).toBeTruthy();

    const reopened = await http().post(`/api/tickets/${t.id}/reopen`).set(auth(tokens.rahul)).send({ reason: 'The problem came back this morning.' }).expect(200);
    expect(reopened.body).toMatchObject({ status: 'IN_PROGRESS', reopenCount: 1, resolvedAt: null });

    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'RESOLVED', resolutionSummary: 'Deployed a permanent fix.' }).expect(200);
    await http().post(`/api/tickets/${t.id}/close`).set(auth(tokens.rahul)).expect(200);
    const closed = await http().get(`/api/tickets/${t.id}`).set(auth(tokens.rahul)).expect(200);
    expect(closed.body.status).toBe('CLOSED');

    // CLOSED is final
    await http().post(`/api/tickets/${t.id}/reopen`).set(auth(tokens.rahul)).send({ reason: 'Again please' }).expect(400);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).field('body', 'Hello?').expect(400);

    // HIST: status history contains each step in order
    const statuses = await http().get(`/api/tickets/${t.id}/status-history`).set(auth(tokens.sara)).expect(200);
    expect(statuses.body.map((s: { toStatus: string }) => s.toStatus)).toEqual([
      'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'IN_PROGRESS', 'RESOLVED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED',
    ]);
  });

  it('STS-03 reopen policy: window and maximum reopen count', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara }).expect(200);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'IN_PROGRESS' }).expect(200);
    await http().post(`/api/tickets/${t.id}/status`).set(auth(tokens.sara)).send({ status: 'RESOLVED', resolutionSummary: 'Resolved for the policy test.' }).expect(200);
    await prisma.ticket.update({ where: { id: t.id }, data: { resolvedAt: new Date(Date.now() - 8 * 86_400_000) } });
    const late = await http().post(`/api/tickets/${t.id}/reopen`).set(auth(tokens.rahul)).send({ reason: 'Too late reopen' }).expect(400);
    expect(late.body.message).toMatch(/reopen window has passed/);
    // staff are not bound by the customer window
    await http().post(`/api/tickets/${t.id}/reopen`).set(auth(tokens.sara)).send({ reason: 'Staff reopen allowed' }).expect(200);
  });

  // ---------------------------------------------------------------- conversation visibility
  it('MSG-01 internal notes are never returned to customers', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/assign`).set(auth(tokens.sara)).send({ assigneeId: ids.sara }).expect(200);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'SECRET-INTERNAL-NOTE-TEXT').field('type', 'INTERNAL_NOTE').expect(201);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'Public answer for the customer').expect(201);

    const customerView = await http().get(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).expect(200);
    expect(customerView.body).toHaveLength(1);
    expect(JSON.stringify(customerView.body)).not.toContain('SECRET-INTERNAL-NOTE-TEXT');

    const staffView = await http().get(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).expect(200);
    expect(staffView.body.map((m: { type: string }) => m.type)).toEqual(['INTERNAL_NOTE', 'PUBLIC_REPLY']);

    const customerHistory = await http().get(`/api/tickets/${t.id}/history`).set(auth(tokens.rahul)).expect(200);
    const actions = customerHistory.body.map((e: { action: string }) => e.action);
    expect(actions).not.toContain('INTERNAL_NOTE');
    expect(actions).not.toContain('ASSIGNED');
    expect(actions).toContain('PUBLIC_REPLY');

    const staffHistory = await http().get(`/api/tickets/${t.id}/history`).set(auth(tokens.sara)).expect(200);
    expect(staffHistory.body.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['CREATED', 'ASSIGNED', 'INTERNAL_NOTE', 'PUBLIC_REPLY']));
    expect(JSON.stringify(staffHistory.body)).not.toContain('SECRET-INTERNAL-NOTE-TEXT');
  });

  it('MSG-02 first public staff reply records first response; internal notes do not', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'Internal only').field('type', 'INTERNAL_NOTE').expect(201);
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).firstResponseAt).toBeNull();
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'Hello, we are on it.').expect(201);
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).firstResponseAt).not.toBeNull();
  });

  it('MSG-03 customers are notified of staff replies but never of internal notes', async () => {
    const t = await createTicket(app, tokens.rahul);
    const customer = await prisma.user.findUniqueOrThrow({ where: { email: 'rahul.verma@example.test' } });
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'PRIVATE-NOTE-XYZ').field('type', 'INTERNAL_NOTE').expect(201);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.sara)).field('body', 'Public reply text').expect(201);
    const notes = await prisma.notification.findMany({ where: { recipientId: customer.id, ticketId: t.id } });
    expect(notes.map((n) => n.type)).toContain('STAFF_REPLIED');
    expect(JSON.stringify(notes)).not.toContain('PRIVATE-NOTE-XYZ');
  });

  it('MSG-04 validates empty messages', async () => {
    const t = await createTicket(app, tokens.rahul);
    await http().post(`/api/tickets/${t.id}/messages`).set(auth(tokens.rahul)).field('body', '   ').expect(400);
  });

  // ---------------------------------------------------------------- notifications
  it('NTF-01 lists, counts and marks notifications as read (own only)', async () => {
    const list = await http().get('/api/notifications').set(auth(tokens.rahul)).expect(200);
    expect(list.body.data.length).toBeGreaterThan(0);
    const before = (await http().get('/api/notifications/unread-count').set(auth(tokens.rahul))).body.count;
    const unread = list.body.data.find((n: { isRead: boolean }) => !n.isRead);
    await http().patch(`/api/notifications/${unread.id}/read`).set(auth(tokens.emma)).expect(404); // not Emma's
    await http().patch(`/api/notifications/${unread.id}/read`).set(auth(tokens.rahul)).expect(200);
    expect((await http().get('/api/notifications/unread-count').set(auth(tokens.rahul))).body.count).toBe(before - 1);
    await http().patch('/api/notifications/read-all').set(auth(tokens.rahul)).expect(200);
    expect((await http().get('/api/notifications/unread-count').set(auth(tokens.rahul))).body.count).toBe(0);
  });

  // ---------------------------------------------------------------- dashboards
  it('DSH-01 returns role-specific dashboards', async () => {
    const c = await http().get('/api/dashboard').set(auth(tokens.rahul)).expect(200);
    expect(Object.keys(c.body.cards)).toEqual(expect.arrayContaining(['total', 'open', 'inProgress', 'waitingForResponse', 'resolved']));
    const s = await http().get('/api/dashboard').set(auth(tokens.sara)).expect(200);
    expect(Object.keys(s.body.cards)).toEqual(expect.arrayContaining(['assignedToMe', 'unassigned', 'open', 'urgent', 'overdue', 'waitingForCustomer', 'resolvedToday']));
    const a = await http().get('/api/dashboard').set(auth(tokens.admin)).expect(200);
    expect(a.body.cards.total).toBeGreaterThan(20);
  });
});
