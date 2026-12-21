import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/prisma/prisma.service';

export const ACCOUNTS = {
  admin: { email: 'admin@helpdeskpro.test', password: 'Admin@12345' },
  sara: { email: 'sara.lee@helpdeskpro.test', password: 'Staff@12345' }, // Technical lead, also General + Account member
  omar: { email: 'omar.haddad@helpdeskpro.test', password: 'Staff@12345' }, // Billing lead, Account member
  nina: { email: 'nina.patel@helpdeskpro.test', password: 'Staff@12345' }, // General lead, Technical member
  rahul: { email: 'rahul.verma@example.test', password: 'Customer@12345' },
  emma: { email: 'emma.wilson@example.test', password: 'Customer@12345' },
  li: { email: 'li.wei@example.test', password: 'Customer@12345' },
};

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export async function createApp(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function login(app: INestApplication, who: keyof typeof ACCOUNTS): Promise<string> {
  const res = await request(app.getHttpServer()).post('/api/auth/login').send(ACCOUNTS[who]).expect(200);
  return res.body.accessToken as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function categoryId(app: INestApplication, token: string, name = 'Technical Issue'): Promise<string> {
  const res = await request(app.getHttpServer()).get('/api/categories').set(auth(token)).expect(200);
  return res.body.find((c: { name: string }) => c.name === name).id;
}

let counter = 0;
/** Creates a ticket as a customer with a unique subject. */
export async function createTicket(app: INestApplication, token: string, overrides: Record<string, string> = {}) {
  counter++;
  const cat = overrides.categoryId ?? (await categoryId(app, token, overrides.category ?? 'Technical Issue'));
  const res = await request(app.getHttpServer())
    .post('/api/tickets')
    .set(auth(token))
    .field('categoryId', cat)
    .field('subject', overrides.subject ?? `Automated test ticket ${Date.now()}-${counter}`)
    .field('description', overrides.description ?? 'This ticket was created by the automated end-to-end test suite.')
    .field('priority', overrides.priority ?? 'MEDIUM');
  if (res.status !== 201) throw new Error(`createTicket failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
