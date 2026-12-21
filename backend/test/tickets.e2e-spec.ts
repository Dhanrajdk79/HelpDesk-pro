import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, categoryId, createApp, createTicket, login } from './helpers';

describe('Tickets (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rahul: string;
  let emma: string;
  let sara: string;
  let admin: string;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    [rahul, emma, sara, admin] = await Promise.all([login(app, 'rahul'), login(app, 'emma'), login(app, 'sara'), login(app, 'admin')]);
  });
  afterAll(() => app.close());

  it('TKT-01 creates a ticket with a TKT-YYYY-000000 reference, SLA dates and default team', async () => {
    const t = await createTicket(app, rahul, { priority: 'URGENT' });
    expect(t.reference).toMatch(new RegExp(`^TKT-${new Date().getUTCFullYear()}-\\d{6}$`));
    expect(t.status).toBe('OPEN');
    expect(t.team.name).toBe('Technical Support');
    const row = await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.dueAt!.getTime() - row.createdAt.getTime()).toBe(8 * 3_600_000);
    expect(row.firstResponseDueAt!.getTime() - row.createdAt.getTime()).toBe(3_600_000);
  });

  it('TKT-02 generates unique sequential references', async () => {
    const a = await createTicket(app, rahul);
    const b = await createTicket(app, rahul);
    expect(Number(b.reference.slice(-6))).toBe(Number(a.reference.slice(-6)) + 1);
  });

  it('TKT-03 handles 20 concurrent creations without duplicate references', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => createTicket(app, emma, { subject: `Concurrent ticket number ${i}` })));
    const refs = results.map((r) => r.reference);
    expect(new Set(refs).size).toBe(20);
  });

  it('TKT-04 rejects a duplicate submission within 60 seconds', async () => {
    const cat = await categoryId(app, rahul);
    const send = () =>
      request(app.getHttpServer()).post('/api/tickets').set(auth(rahul))
        .field('categoryId', cat).field('subject', 'Duplicate check subject').field('description', 'Exactly the same description twice.').field('priority', 'LOW');
    await send().expect(201);
    const second = await send().expect(409);
    expect(second.body.message).toMatch(/already submitted as TKT-/);
  });

  it('TKT-05 validates ticket data', async () => {
    const cat = await categoryId(app, rahul);
    const res = await request(app.getHttpServer()).post('/api/tickets').set(auth(rahul)).field('categoryId', cat).field('subject', 'Hi').field('description', 'short').field('priority', 'SUPER');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toMatch(/Subject must be at least 5/);
  });

  it('TKT-06 refuses an inactive category', async () => {
    const inactive = await prisma.ticketCategory.findFirstOrThrow({ where: { isActive: false } });
    await request(app.getHttpServer()).post('/api/tickets').set(auth(rahul)).field('categoryId', inactive.id).field('subject', 'Inactive category test').field('description', 'Should not be accepted at all.').field('priority', 'LOW').expect(400);
  });

  it('TKT-07 searches by reference and by subject', async () => {
    const t = await createTicket(app, rahul, { subject: 'Searchable zebra subject' });
    const byRef = await request(app.getHttpServer()).get(`/api/tickets?search=${t.reference}`).set(auth(rahul)).expect(200);
    expect(byRef.body.data.map((x: { id: string }) => x.id)).toContain(t.id);
    const bySubject = await request(app.getHttpServer()).get('/api/tickets?search=zebra').set(auth(rahul)).expect(200);
    expect(bySubject.body.data).toHaveLength(1);
  });

  it('TKT-08 filters by status and priority', async () => {
    const res = await request(app.getHttpServer()).get('/api/tickets?status=CLOSED,RESOLVED&priority=HIGH').set(auth(admin)).expect(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const t of res.body.data) {
      expect(['CLOSED', 'RESOLVED']).toContain(t.status);
      expect(t.priority).toBe('HIGH');
    }
  });

  it('TKT-09 paginates on the server', async () => {
    const res = await request(app.getHttpServer()).get('/api/tickets?page=2&pageSize=5').set(auth(admin)).expect(200);
    expect(res.body.data).toHaveLength(5);
    expect(res.body.meta).toMatchObject({ page: 2, pageSize: 5 });
    expect(res.body.meta.total).toBeGreaterThan(20);
    await request(app.getHttpServer()).get('/api/tickets?pageSize=500').set(auth(admin)).expect(400);
  });

  it('TKT-10 sorts by priority', async () => {
    const res = await request(app.getHttpServer()).get('/api/tickets?sortBy=priority&sortOrder=desc&pageSize=3').set(auth(admin)).expect(200);
    expect(res.body.data[0].priority).toBe('URGENT');
  });

  it('TKT-11 staff filters: unassigned and overdue', async () => {
    const unassigned = await request(app.getHttpServer()).get('/api/tickets?assignedTo=unassigned').set(auth(sara)).expect(200);
    for (const t of unassigned.body.data) expect(t.assignedTo).toBeNull();
    const overdue = await request(app.getHttpServer()).get('/api/tickets?overdue=true').set(auth(admin)).expect(200);
    for (const t of overdue.body.data) expect(t.sla.isOverdue).toBe(true);
  });

  it('TKT-12 lets a customer edit an open ticket before any reply, but not priority', async () => {
    const t = await createTicket(app, rahul);
    await request(app.getHttpServer()).patch(`/api/tickets/${t.id}`).set(auth(rahul)).send({ subject: 'Edited subject by customer' }).expect(200);
    await request(app.getHttpServer()).patch(`/api/tickets/${t.id}`).set(auth(rahul)).send({ priority: 'URGENT' }).expect(403);
  });

  it('TKT-13 recalculates due dates when staff change priority, and records history', async () => {
    const t = await createTicket(app, rahul, { priority: 'LOW' });
    const res = await request(app.getHttpServer()).patch(`/api/tickets/${t.id}`).set(auth(sara)).send({ priority: 'HIGH' }).expect(200);
    const created = new Date(res.body.createdAt).getTime();
    expect(new Date(res.body.dueAt).getTime() - created).toBe(24 * 3_600_000);
    const history = await request(app.getHttpServer()).get(`/api/tickets/${t.id}/history`).set(auth(rahul)).expect(200);
    expect(history.body.map((e: { action: string }) => e.action)).toContain('PRIORITY_CHANGED');
  });

  it('TKT-14 detects stale updates (optimistic locking)', async () => {
    const t = await createTicket(app, rahul);
    await request(app.getHttpServer()).patch(`/api/tickets/${t.id}`).set(auth(sara)).send({ priority: 'HIGH', expectedUpdatedAt: '2000-01-01T00:00:00.000Z' }).expect(409);
  });

  it('TKT-15 sets a manual due date', async () => {
    const t = await createTicket(app, rahul);
    const due = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const res = await request(app.getHttpServer()).patch(`/api/tickets/${t.id}`).set(auth(sara)).send({ dueAt: due }).expect(200);
    expect(res.body.manualDueDate).toBe(true);
    expect(new Date(res.body.dueAt).toISOString()).toBe(due);
  });
});
