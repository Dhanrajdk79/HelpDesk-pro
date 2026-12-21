import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { ACCOUNTS, auth, createApp, login } from './helpers';

describe('Authentication (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const email = `new.customer.${Date.now()}@example.test`;

  beforeAll(async () => ({ app, prisma } = await createApp()));
  afterAll(() => app.close());

  it('AUTH-01 registers a customer and never returns the password hash', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ name: 'Test Customer', email, password: 'Secret123', phone: '+1 555 0999' }).expect(201);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2b\$/);
  });

  it('AUTH-02 rejects a duplicate email with 409', async () => {
    await request(app.getHttpServer()).post('/api/auth/register').send({ name: 'Again', email, password: 'Secret123' }).expect(409);
  });

  it('AUTH-03 refuses a role field on registration (mass assignment)', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ name: 'Sneaky', email: `x${Date.now()}@example.test`, password: 'Secret123', role: 'ADMIN' }).expect(400);
    expect(JSON.stringify(res.body.message)).toMatch(/role should not exist/);
  });

  it('AUTH-04 validates registration input', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ name: 'A', email: 'not-an-email', password: 'short' }).expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, error: 'BAD_REQUEST', path: '/api/auth/register' });
  });

  it('AUTH-05 logs in with valid credentials', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send(ACCOUNTS.admin).expect(200);
    expect(res.body.user).toMatchObject({ email: ACCOUNTS.admin.email, role: 'ADMIN' });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('AUTH-06 rejects a wrong password with a generic message', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: ACCOUNTS.admin.email, password: 'Wrong123' }).expect(401);
    expect(res.body.message).toBe('Invalid email or password');
    const unknown = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'nobody@example.test', password: 'Wrong123' }).expect(401);
    expect(unknown.body.message).toBe('Invalid email or password');
  });

  it('AUTH-07 rejects missing and invalid JWTs', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', 'Bearer not.a.token').expect(401);
    const forged = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ4Iiwicm9sZSI6IkFETUlOIn0.c2lnbmF0dXJl';
    await request(app.getHttpServer()).get('/api/tickets').set('Authorization', `Bearer ${forged}`).expect(401);
  });

  it('AUTH-08 returns the current user profile', async () => {
    const token = await login(app, 'rahul');
    const res = await request(app.getHttpServer()).get('/api/auth/me').set(auth(token)).expect(200);
    expect(res.body.email).toBe(ACCOUNTS.rahul.email);
  });

  it('AUTH-09 blocks login for a deactivated account and rejects its existing token', async () => {
    const userToken = (await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Secret123' }).expect(200)).body.accessToken;
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const admin = await login(app, 'admin');
    await request(app.getHttpServer()).patch(`/api/users/${user.id}/status`).set(auth(admin)).send({ isActive: false }).expect(200);

    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Secret123' }).expect(401);
    expect(res.body.message).toMatch(/deactivated/);
    await request(app.getHttpServer()).get('/api/auth/me').set(auth(userToken)).expect(401);
  });

  it('AUTH-10 changes the password only with the correct current password', async () => {
    const reg = await request(app.getHttpServer()).post('/api/auth/register').send({ name: 'Pw Changer', email: `pw.${Date.now()}@example.test`, password: 'Original1' }).expect(201);
    const token = reg.body.accessToken;
    await request(app.getHttpServer()).patch('/api/auth/password').set(auth(token)).send({ currentPassword: 'WrongOne1', newPassword: 'Changed22' }).expect(400);
    await request(app.getHttpServer()).patch('/api/auth/password').set(auth(token)).send({ currentPassword: 'Original1', newPassword: 'Changed22' }).expect(200);
    await request(app.getHttpServer()).post('/api/auth/login').send({ email: reg.body.user.email, password: 'Changed22' }).expect(200);
  });

  it('AUTH-11 lets users update their own profile but not their role', async () => {
    const token = await login(app, 'emma');
    await request(app.getHttpServer()).patch('/api/auth/profile').set(auth(token)).send({ phone: '+1 555 0222' }).expect(200);
    await request(app.getHttpServer()).patch('/api/auth/profile').set(auth(token)).send({ role: 'ADMIN' }).expect(400);
  });

  it('AUTH-12 exposes a public health check', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });
});
