import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { auth, categoryId, createApp, createTicket, login, PDF, PNG } from './helpers';

describe('Attachments (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rahul: string;
  let emma: string;
  let sara: string;
  let techCategory: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    [rahul, emma, sara] = await Promise.all([login(app, 'rahul'), login(app, 'emma'), login(app, 'sara')]);
    techCategory = await categoryId(app, rahul);
  });
  afterAll(() => app.close());

  function ticketWithFile(file: Buffer, name: string, mime: string) {
    return http().post('/api/tickets').set(auth(rahul))
      .field('categoryId', techCategory).field('subject', `Attachment test ${name} ${Date.now()}`).field('description', 'Ticket with an attached file for testing.').field('priority', 'LOW')
      .attach('files', file, { filename: name, contentType: mime });
  }

  it('ATT-01 accepts a valid PDF on ticket creation and stores a random filename', async () => {
    const res = await ticketWithFile(PDF, 'invoice.pdf', 'application/pdf').expect(201);
    const files = await prisma.ticketAttachment.findMany({ where: { ticketId: res.body.id } });
    expect(files).toHaveLength(1);
    expect(files[0].originalName).toBe('invoice.pdf');
    expect(files[0].storedName).toMatch(/^[0-9a-f-]{36}\.pdf$/);
  });

  it('ATT-02 accepts a valid PNG on a reply and the owner can download it', async () => {
    const t = await createTicket(app, rahul);
    const msg = await http().post(`/api/tickets/${t.id}/messages`).set(auth(rahul)).field('body', 'Screenshot attached').attach('files', PNG, { filename: 'screen.png', contentType: 'image/png' }).expect(201);
    const id = msg.body.attachments[0].id;
    const dl = await http().get(`/api/attachments/${id}/download`).set(auth(rahul)).expect(200);
    expect(dl.headers['content-type']).toBe('image/png');
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(dl.body as Buffer, PNG)).toBe(0);
  });

  it('ATT-03 rejects a disallowed extension (415)', async () => {
    const res = await ticketWithFile(Buffer.from('echo hi'), 'script.bat', 'application/octet-stream');
    expect(res.status).toBe(415);
  });

  it('ATT-04 rejects an executable renamed to .pdf (content check)', async () => {
    const res = await ticketWithFile(Buffer.from('MZ\x90\x00binary'), 'invoice.pdf', 'application/pdf');
    expect(res.status).toBe(415);
    expect(res.body.message).toMatch(/does not match/);
  });

  it('ATT-05 rejects a file over 5 MB (413) and creates no ticket', async () => {
    const before = await prisma.ticket.count();
    const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 + 10, 0x20)]);
    const res = await ticketWithFile(big, 'huge.pdf', 'application/pdf');
    expect(res.status).toBe(413);
    expect(await prisma.ticket.count()).toBe(before);
  });

  it("ATT-06 another customer cannot download the file (404), nor can anonymous users (401)", async () => {
    const res = await ticketWithFile(PDF, 'private.pdf', 'application/pdf').expect(201);
    const att = await prisma.ticketAttachment.findFirstOrThrow({ where: { ticketId: res.body.id } });
    await http().get(`/api/attachments/${att.id}/download`).set(auth(emma)).expect(404);
    await http().get(`/api/attachments/${att.id}/download`).expect(401);
  });

  it('ATT-07 attachments on internal notes are private to staff', async () => {
    const t = await createTicket(app, rahul);
    const note = await http().post(`/api/tickets/${t.id}/messages`).set(auth(sara)).field('body', 'Logs for engineering').field('type', 'INTERNAL_NOTE').attach('files', PNG, { filename: 'logs.png', contentType: 'image/png' }).expect(201);
    const id = note.body.attachments[0].id;
    expect(note.body.attachments[0].isInternal).toBe(true);

    await http().get(`/api/attachments/${id}/download`).set(auth(rahul)).expect(404);
    await http().get(`/api/attachments/${id}/download`).set(auth(sara)).expect(200);

    const list = await http().get(`/api/tickets/${t.id}/attachments`).set(auth(rahul)).expect(200);
    expect(list.body.map((a: { id: string }) => a.id)).not.toContain(id);
  });

  it('ATT-08 staff can upload a staff-only file directly to a ticket', async () => {
    const t = await createTicket(app, rahul);
    await http().post(`/api/tickets/${t.id}/attachments`).set(auth(sara)).field('isInternal', 'true').attach('files', PDF, { filename: 'contract.pdf', contentType: 'application/pdf' }).expect(201);
    const customerList = await http().get(`/api/tickets/${t.id}/attachments`).set(auth(rahul)).expect(200);
    expect(customerList.body).toHaveLength(0);
  });

  it('ATT-09 strips folders from client file names (no directory traversal)', async () => {
    const res = await ticketWithFile(PDF, '../../../etc/passwd.pdf', 'application/pdf').expect(201);
    const att = await prisma.ticketAttachment.findFirstOrThrow({ where: { ticketId: res.body.id } });
    expect(att.originalName).toBe('passwd.pdf');
  });

  it('ATT-10 rejects more than 5 files at once', async () => {
    const t = await createTicket(app, rahul);
    let req = http().post(`/api/tickets/${t.id}/attachments`).set(auth(rahul));
    for (let i = 0; i < 6; i++) req = req.attach('files', PDF, { filename: `f${i}.pdf`, contentType: 'application/pdf' });
    const res = await req;
    expect(res.status).toBe(400);
  });
});
