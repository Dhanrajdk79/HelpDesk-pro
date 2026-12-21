/**
 * HelpDesk Pro - repeatable demo seed.
 *
 *   npm run db:seed        (inside backend/)
 *
 * Deletes ALL application data, then creates fictional demo users, teams, categories,
 * SLA and escalation rules, 24 tickets with conversations, internal notes, attachments,
 * assignment and status history, and notifications. Dates are relative to "now" so the
 * SLA indicators (on track / at risk / overdue) always look realistic.
 *
 * All people, emails (.test domain) and companies are fictional.
 */
import { MessageType, NotificationType, PrismaClient, Role, TicketEventType, TicketPriority, TicketStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { SupabaseStorageDriver } from '../src/attachments/storage/supabase-storage.driver';
import { DEFAULT_SLA } from '../src/sla/sla.utils';
import { formatReference } from '../src/tickets/ticket.rules';

const prisma = new PrismaClient();
const HOUR = 3_600_000;
const NOW = new Date();
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);
const plus = (d: Date, hours: number) => new Date(d.getTime() + hours * HOUR);

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || 'Staff@12345';
const CUSTOMER_PASSWORD = process.env.SEED_CUSTOMER_PASSWORD || 'Customer@12345';
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');

// ---------------------------------------------------------------- tiny valid demo files

function demoPdf(title: string): Buffer {
  const text = title.replace(/[()\\]/g, '');
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

/** A real 1x1 PNG (blue pixel). */
const DEMO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

async function saveFile(ext: 'pdf' | 'png', data: Buffer) {
  const storedName = `${randomUUID()}.${ext}`;
  const mimeType = ext === 'pdf' ? 'application/pdf' : 'image/png';
  if (process.env.STORAGE_DRIVER === 'supabase') {
    // Deployed setup: demo files go to the same private bucket the API reads from.
    const driver = new SupabaseStorageDriver(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', process.env.SUPABASE_BUCKET ?? '');
    await driver.save(storedName, data, mimeType);
  } else {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOAD_DIR, storedName), data);
  }
  return { storedName, sizeBytes: data.length, mimeType: ext === 'pdf' ? 'application/pdf' : 'image/png' };
}

// ---------------------------------------------------------------- reset

async function reset() {
  const tables = [
    'Notification', 'TicketEscalation', 'TicketEvent', 'TicketStatusHistory', 'TicketAssignmentHistory', 'TicketAttachment',
    'TicketMessage', 'Ticket', 'TicketCounter', 'TicketCategory', 'TeamMember', 'Team', 'AuditLog', 'EscalationRule',
    'SlaRule', 'AppSetting', 'User',
  ];
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
  // Remove previously seeded/uploaded files (only server-generated names).
  try {
    for (const name of await fs.readdir(UPLOAD_DIR)) {
      if (/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(name)) await fs.rm(path.join(UPLOAD_DIR, name), { force: true });
    }
  } catch {
    /* folder does not exist yet */
  }
}

// ---------------------------------------------------------------- data definitions

type Key = 'admin' | 'sara' | 'omar' | 'nina' | 'rahul' | 'emma' | 'li';

const PEOPLE: Record<Key, { name: string; email: string; role: Role; phone: string }> = {
  admin: { name: 'Alex Morgan', email: 'admin@helpdeskpro.test', role: 'ADMIN', phone: '+1 555 0100' },
  sara: { name: 'Sara Lee', email: 'sara.lee@helpdeskpro.test', role: 'SUPPORT_STAFF', phone: '+1 555 0101' },
  omar: { name: 'Omar Haddad', email: 'omar.haddad@helpdeskpro.test', role: 'SUPPORT_STAFF', phone: '+1 555 0102' },
  nina: { name: 'Nina Patel', email: 'nina.patel@helpdeskpro.test', role: 'SUPPORT_STAFF', phone: '+1 555 0103' },
  rahul: { name: 'Rahul Verma', email: 'rahul.verma@example.test', role: 'CUSTOMER', phone: '+1 555 0201' },
  emma: { name: 'Emma Wilson', email: 'emma.wilson@example.test', role: 'CUSTOMER', phone: '+1 555 0202' },
  li: { name: 'Li Wei', email: 'li.wei@example.test', role: 'CUSTOMER', phone: '+1 555 0203' },
};

type TeamKey = 'tech' | 'billing' | 'general' | 'account';
type CatKey = 'technical' | 'billing' | 'account' | 'general' | 'feature';

interface TicketSpec {
  customer: Key;
  category: CatKey;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  createdHoursAgo: number;
  assignee?: Key;
  assignedBy?: Key;
  /** Hours after creation. */
  firstResponseAfter?: number;
  resolvedAfter?: number;
  closedAfter?: number;
  replies?: { from: Key; afterHours: number; body: string; type?: MessageType }[];
  attachment?: 'pdf' | 'png' | 'internal-png';
  reassignFrom?: Key;
}

const TICKETS: TicketSpec[] = [
  // --- closed, older (gives monthly trend history)
  { customer: 'rahul', category: 'billing', subject: 'Charged twice for the October invoice', description: 'My card statement shows two charges of the same amount for invoice INV-1043. Please refund the duplicate payment.', priority: 'HIGH', status: 'CLOSED', createdHoursAgo: 1800, assignee: 'omar', assignedBy: 'admin', firstResponseAfter: 2, resolvedAfter: 20, closedAfter: 40, attachment: 'pdf',
    replies: [
      { from: 'omar', afterHours: 2, body: 'Thanks Rahul, I can see the duplicate charge. I have started the refund with our payment processor.' },
      { from: 'omar', afterHours: 3, body: 'Processor confirmed the duplicate. Refund reference RF-2231.', type: 'INTERNAL_NOTE' },
      { from: 'rahul', afterHours: 6, body: 'Great, thank you for the quick help.' },
    ] },
  { customer: 'emma', category: 'technical', subject: 'Dashboard does not load in Firefox', description: 'Since yesterday the dashboard stays blank in Firefox 128. It works in Chrome. Console shows a script error.', priority: 'MEDIUM', status: 'CLOSED', createdHoursAgo: 1700, assignee: 'sara', assignedBy: 'sara', firstResponseAfter: 5, resolvedAfter: 30, closedAfter: 140,
    replies: [
      { from: 'sara', afterHours: 5, body: 'Hi Emma, could you clear the browser cache and try again? We released a fix this morning.' },
      { from: 'emma', afterHours: 9, body: 'Cleared the cache and it works now.' },
    ] },
  { customer: 'li', category: 'account', subject: 'Change the email address on my account', description: 'I would like to change my login email to my new work address. What do you need from me to verify?', priority: 'LOW', status: 'CLOSED', createdHoursAgo: 1500, assignee: 'omar', assignedBy: 'admin', firstResponseAfter: 10, resolvedAfter: 50, closedAfter: 170,
    replies: [{ from: 'omar', afterHours: 10, body: 'Please reply from your current email address confirming the new one and we will update it.' }] },
  { customer: 'rahul', category: 'general', subject: 'Do you offer training sessions for new users?', description: 'Our team of five people is new to the platform. Are there onboarding or training sessions available?', priority: 'LOW', status: 'CLOSED', createdHoursAgo: 1200, assignee: 'nina', assignedBy: 'nina', firstResponseAfter: 30, resolvedAfter: 60, closedAfter: 200,
    replies: [{ from: 'nina', afterHours: 30, body: 'Yes! We run free onboarding webinars every Tuesday. I have sent you the schedule.' }] },
  { customer: 'emma', category: 'technical', subject: 'API returns 500 when exporting large reports', description: 'Exporting a report with more than 10,000 rows fails with an internal server error.', priority: 'URGENT', status: 'CLOSED', createdHoursAgo: 900, assignee: 'sara', assignedBy: 'admin', firstResponseAfter: 0.5, resolvedAfter: 12, closedAfter: 20,
    replies: [
      { from: 'sara', afterHours: 0.5, body: 'We are investigating this now and will update you within the hour.' },
      { from: 'sara', afterHours: 1, body: 'Reproduced: export job hits the memory limit above 8k rows. Escalated to engineering.', type: 'INTERNAL_NOTE' },
    ] },
  // --- resolved (customer can still reopen within the window)
  { customer: 'rahul', category: 'technical', subject: 'Password reset email never arrives', description: 'I requested a password reset three times but no email arrived, including in the spam folder.', priority: 'HIGH', status: 'RESOLVED', createdHoursAgo: 60, assignee: 'sara', assignedBy: 'sara', firstResponseAfter: 1.5, resolvedAfter: 20,
    replies: [{ from: 'sara', afterHours: 1.5, body: 'Our email provider had a delay. I reset your password manually; please check your phone for a one-time code.' }] },
  { customer: 'li', category: 'billing', subject: 'Request a GST invoice for my last payment', description: 'I need a tax invoice with our company GST number for the payment made on the 3rd.', priority: 'MEDIUM', status: 'RESOLVED', createdHoursAgo: 96, assignee: 'omar', assignedBy: 'omar', firstResponseAfter: 4, resolvedAfter: 30, attachment: 'pdf',
    replies: [{ from: 'omar', afterHours: 4, body: 'Could you share the GST number you want on the invoice?' }, { from: 'li', afterHours: 8, body: 'It is 27ABCDE1234F1Z5 (fictional demo number).' }] },
  { customer: 'emma', category: 'feature', subject: 'Dark mode for the customer portal', description: 'It would be great to have a dark theme for late evening work.', priority: 'LOW', status: 'RESOLVED', createdHoursAgo: 150, assignee: 'nina', assignedBy: 'admin', firstResponseAfter: 20, resolvedAfter: 70,
    replies: [{ from: 'nina', afterHours: 20, body: 'Thanks for the idea, I have added it to our product feedback board.' }] },
  { customer: 'rahul', category: 'account', subject: 'Two-factor authentication codes rejected', description: 'My authenticator app codes are always rejected. Time on my phone is set automatically.', priority: 'URGENT', status: 'RESOLVED', createdHoursAgo: 30, assignee: 'sara', assignedBy: 'admin', firstResponseAfter: 2, resolvedAfter: 10,
    replies: [{ from: 'sara', afterHours: 2, body: 'Sorry for the trouble. I have reset your 2FA so you can enrol the app again.' }] },
  // --- waiting for customer
  { customer: 'emma', category: 'billing', subject: 'Upgrade from Basic to Team plan', description: 'We want to upgrade to the Team plan mid-cycle. How is the price prorated?', priority: 'MEDIUM', status: 'WAITING_FOR_CUSTOMER', createdHoursAgo: 20, assignee: 'omar', assignedBy: 'omar', firstResponseAfter: 3,
    replies: [{ from: 'omar', afterHours: 3, body: 'Happy to help! How many seats will you need on the Team plan?' }] },
  { customer: 'li', category: 'technical', subject: 'Mobile app crashes when uploading photos', description: 'The Android app closes as soon as I pick a photo to upload. Android 14, app version 5.2.', priority: 'HIGH', status: 'WAITING_FOR_CUSTOMER', createdHoursAgo: 14, assignee: 'nina', assignedBy: 'sara', firstResponseAfter: 1, attachment: 'png',
    replies: [
      { from: 'nina', afterHours: 1, body: 'Thanks for the screenshot. Could you tell us the phone model and whether storage permission is enabled?' },
      { from: 'nina', afterHours: 1.2, body: 'Looks like the known crash on Samsung devices with scoped storage. Waiting for model to confirm.', type: 'INTERNAL_NOTE' },
    ] },
  { customer: 'rahul', category: 'general', subject: 'Where can I download my data?', description: 'I want to export all my tickets and files for our yearly records.', priority: 'LOW', status: 'WAITING_FOR_CUSTOMER', createdHoursAgo: 40, assignee: 'nina', assignedBy: 'nina', firstResponseAfter: 18,
    replies: [{ from: 'nina', afterHours: 18, body: 'Do you need the export in CSV or PDF format?' }] },
  // --- in progress (one overdue, one at risk)
  { customer: 'emma', category: 'technical', subject: 'Sync with calendar stopped working', description: 'Meetings created in the app no longer appear in our shared calendar since the last update.', priority: 'HIGH', status: 'IN_PROGRESS', createdHoursAgo: 30, assignee: 'sara', assignedBy: 'admin', firstResponseAfter: 3, attachment: 'internal-png',
    replies: [
      { from: 'sara', afterHours: 3, body: 'We are looking into the calendar integration and will update you shortly.' },
      { from: 'sara', afterHours: 4, body: 'OAuth token refresh failing for this tenant. Logs attached (staff only).', type: 'INTERNAL_NOTE' },
      { from: 'emma', afterHours: 10, body: 'Any update? Our team relies on this daily.' },
    ] },
  { customer: 'li', category: 'billing', subject: 'Refund for cancelled subscription', description: 'I cancelled within the 14-day trial period but was still charged for the first month.', priority: 'MEDIUM', status: 'IN_PROGRESS', createdHoursAgo: 38, assignee: 'omar', assignedBy: 'admin', firstResponseAfter: 6,
    replies: [{ from: 'omar', afterHours: 6, body: 'I am checking your cancellation date with the billing system.' }] },
  { customer: 'rahul', category: 'technical', subject: 'Slow page loads on the reports screen', description: 'The reports screen takes over 20 seconds to open for our account.', priority: 'MEDIUM', status: 'IN_PROGRESS', createdHoursAgo: 8, assignee: 'nina', assignedBy: 'admin', reassignFrom: 'sara', firstResponseAfter: 2,
    replies: [{ from: 'nina', afterHours: 2, body: 'Thanks Rahul. I am profiling the reports query for your account now.' }] },
  { customer: 'emma', category: 'account', subject: 'Add two new users to our workspace', description: 'Please add accounts for two new colleagues joining next week.', priority: 'LOW', status: 'IN_PROGRESS', createdHoursAgo: 58, assignee: 'omar', assignedBy: 'omar', firstResponseAfter: 12,
    replies: [{ from: 'omar', afterHours: 12, body: 'Please send their names and email addresses.' }, { from: 'emma', afterHours: 20, body: 'Sent them by reply, thanks.' }] },
  { customer: 'li', category: 'technical', subject: 'Webhook deliveries failing with timeout', description: 'Our webhook endpoint receives no events since this morning; delivery log shows timeouts.', priority: 'URGENT', status: 'IN_PROGRESS', createdHoursAgo: 6.5, assignee: 'sara', assignedBy: 'admin', firstResponseAfter: 0.5,
    replies: [{ from: 'sara', afterHours: 0.5, body: 'We have paused retries and are checking connectivity to your endpoint.' }] },
  // --- assigned, not started
  { customer: 'rahul', category: 'billing', subject: 'Update billing address', description: 'Our company moved office. Please update the billing address on future invoices.', priority: 'LOW', status: 'ASSIGNED', createdHoursAgo: 5, assignee: 'omar', assignedBy: 'admin' },
  { customer: 'emma', category: 'general', subject: 'Question about data retention policy', description: 'How long do you keep closed tickets and attachments?', priority: 'MEDIUM', status: 'ASSIGNED', createdHoursAgo: 11, assignee: 'nina', assignedBy: 'nina' },
  { customer: 'li', category: 'technical', subject: 'Single sign-on login loop', description: 'When we log in with SSO the page keeps redirecting back to the login screen.', priority: 'HIGH', status: 'ASSIGNED', createdHoursAgo: 2, assignee: 'sara', assignedBy: 'sara' },
  // --- open, unassigned (queue)
  { customer: 'rahul', category: 'technical', subject: 'Cannot attach files larger than 1 MB', description: 'Uploading a 2 MB PDF to a ticket shows "upload failed".', priority: 'MEDIUM', status: 'OPEN', createdHoursAgo: 3 },
  { customer: 'emma', category: 'billing', subject: 'Invoice shows wrong currency', description: 'Our invoices show USD but our account is set to EUR.', priority: 'HIGH', status: 'OPEN', createdHoursAgo: 6 },
  { customer: 'li', category: 'account', subject: 'Account locked after failed logins', description: 'I mistyped my password several times and now my account is locked.', priority: 'URGENT', status: 'OPEN', createdHoursAgo: 0.75 },
  { customer: 'rahul', category: 'feature', subject: 'Allow exporting tickets to Excel', description: 'A direct Excel export option would save us time each month.', priority: 'LOW', status: 'OPEN', createdHoursAgo: 30 },
];

// ---------------------------------------------------------------- main

async function main() {
  console.log('Resetting demo data ...');
  await reset();

  // Users
  const [adminHash, staffHash, customerHash] = await Promise.all([
    bcrypt.hash(ADMIN_PASSWORD, 12),
    bcrypt.hash(STAFF_PASSWORD, 12),
    bcrypt.hash(CUSTOMER_PASSWORD, 12),
  ]);
  const users = {} as Record<Key, { id: string; name: string }>;
  for (const [key, p] of Object.entries(PEOPLE) as [Key, (typeof PEOPLE)[Key]][]) {
    const passwordHash = p.role === 'ADMIN' ? adminHash : p.role === 'SUPPORT_STAFF' ? staffHash : customerHash;
    const created = await prisma.user.create({ data: { ...p, passwordHash, createdAt: ago(2200) } });
    users[key] = { id: created.id, name: created.name };
  }

  // Teams and membership
  const teamDefs: Record<TeamKey, { name: string; description: string }> = {
    tech: { name: 'Technical Support', description: 'Product bugs, integrations and performance issues' },
    billing: { name: 'Billing Support', description: 'Invoices, payments, refunds and plan changes' },
    general: { name: 'General Support', description: 'Questions, onboarding and feedback' },
    account: { name: 'Account Support', description: 'Logins, security and user management' },
  };
  const teams = {} as Record<TeamKey, string>;
  for (const [key, t] of Object.entries(teamDefs) as [TeamKey, { name: string; description: string }][]) {
    teams[key] = (await prisma.team.create({ data: { ...t, createdAt: ago(2200) } })).id;
  }
  const memberships: [TeamKey, Key, boolean][] = [
    ['tech', 'sara', true], ['tech', 'nina', false],
    ['billing', 'omar', true],
    ['general', 'nina', true], ['general', 'sara', false],
    ['account', 'omar', false], ['account', 'sara', false],
  ];
  for (const [team, user, isLead] of memberships) {
    await prisma.teamMember.create({ data: { teamId: teams[team], userId: users[user].id, isLead } });
  }

  // Categories
  const catDefs: Record<CatKey, { name: string; description: string; team: TeamKey }> = {
    technical: { name: 'Technical Issue', description: 'Errors, bugs and things that are not working', team: 'tech' },
    billing: { name: 'Billing & Payments', description: 'Invoices, charges, refunds and plans', team: 'billing' },
    account: { name: 'Account & Login', description: 'Sign-in problems, security and user access', team: 'account' },
    general: { name: 'General Inquiry', description: 'Questions about the product or service', team: 'general' },
    feature: { name: 'Feature Request', description: 'Ideas and suggestions for improvement', team: 'general' },
  };
  const categories = {} as Record<CatKey, string>;
  for (const [key, c] of Object.entries(catDefs) as [CatKey, (typeof catDefs)[CatKey]][]) {
    categories[key] = (await prisma.ticketCategory.create({ data: { name: c.name, description: c.description, defaultTeamId: teams[c.team] } })).id;
  }
  await prisma.ticketCategory.create({ data: { name: 'Legacy Hardware', description: 'Retired category kept for old tickets', isActive: false } });

  // SLA, escalation rules, settings
  for (const priority of ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as TicketPriority[]) {
    await prisma.slaRule.create({ data: { priority, ...DEFAULT_SLA[priority] } });
  }
  await prisma.escalationRule.createMany({
    data: [
      { name: 'Urgent ticket unassigned for 30 minutes', description: 'Alert administrators so an urgent ticket is picked up quickly.', condition: 'UNASSIGNED_FOR', priority: 'URGENT', thresholdMinutes: 30, action: 'NOTIFY_ADMINS', isActive: true },
      { name: 'High priority without first response for 3 hours', description: 'Tell the team leads before the 4-hour response target is missed.', condition: 'NO_FIRST_RESPONSE', priority: 'HIGH', thresholdMinutes: 180, action: 'NOTIFY_TEAM_LEADS', isActive: true },
      { name: 'Raise priority when overdue by 24 hours', description: 'Example rule, switched off by default.', condition: 'OVERDUE_BY', priority: null, thresholdMinutes: 1440, action: 'RAISE_PRIORITY', isActive: false },
    ],
  });
  const settings = { companyName: 'HelpDesk Pro', supportEmail: 'support@helpdeskpro.test', customerReopenAllowed: true, reopenWindowDays: 7, maxReopens: 3, autoCloseDays: 5, customerCanEditOpenTicket: true };
  for (const [key, value] of Object.entries(settings)) await prisma.appSetting.create({ data: { key, value } });

  // Tickets in chronological order so references read naturally.
  const specs = [...TICKETS].sort((a, b) => b.createdHoursAgo - a.createdHoursAgo);
  const counters = new Map<number, number>();
  let notifications = 0;

  for (const s of specs) {
    const createdAt = ago(s.createdHoursAgo);
    const year = createdAt.getUTCFullYear();
    const seq = (counters.get(year) ?? 0) + 1;
    counters.set(year, seq);
    const reference = formatReference(year, seq);
    const sla = DEFAULT_SLA[s.priority];
    const customer = users[s.customer];
    const assignee = s.assignee ? users[s.assignee] : null;
    const teamId = teams[catDefs[s.category].team];
    const firstResponseAt = s.firstResponseAfter !== undefined ? plus(createdAt, s.firstResponseAfter) : null;
    const resolvedAt = s.resolvedAfter !== undefined ? plus(createdAt, s.resolvedAfter) : null;
    const closedAt = s.closedAfter !== undefined ? plus(createdAt, s.closedAfter) : null;
    const resolutionSummary = resolvedAt ? 'The issue was fixed and confirmed working. Reply or reopen if it happens again.' : null;

    const ticket = await prisma.ticket.create({
      data: {
        reference, subject: s.subject, description: s.description, priority: s.priority, status: s.status,
        customerId: customer.id, createdById: customer.id, categoryId: categories[s.category], teamId,
        assignedToId: assignee?.id ?? null,
        firstResponseDueAt: plus(createdAt, sla.firstResponseMinutes / 60),
        dueAt: plus(createdAt, sla.resolutionMinutes / 60),
        firstResponseAt, resolvedAt, closedAt, resolutionSummary, createdAt,
      },
    });

    const event = (action: TicketEventType, at: Date, description: string, actorId: string | null, extra: { oldValue?: string; newValue?: string; isInternal?: boolean } = {}) =>
      prisma.ticketEvent.create({ data: { ticketId: ticket.id, action, description, actorId, createdAt: at, oldValue: extra.oldValue, newValue: extra.newValue, isInternal: extra.isInternal ?? false } });
    const status = (from: TicketStatus | null, to: TicketStatus, at: Date, by: string | null, note?: string) =>
      prisma.ticketStatusHistory.create({ data: { ticketId: ticket.id, fromStatus: from, toStatus: to, changedById: by, createdAt: at, note } });
    const notify = async (recipientId: string, type: NotificationType, title: string, message: string, at: Date, isRead: boolean) => {
      notifications++;
      await prisma.notification.create({ data: { recipientId, ticketId: ticket.id, type, title, message, createdAt: at, isRead, readAt: isRead ? at : null } });
    };

    await status(null, 'OPEN', createdAt, customer.id);
    await event('CREATED', createdAt, `Ticket created by ${customer.name}`, customer.id, { newValue: reference });
    if (s.attachment === 'pdf' || s.attachment === 'png') {
      const f = await saveFile(s.attachment, s.attachment === 'pdf' ? demoPdf(`Demo document for ${reference}`) : DEMO_PNG);
      await prisma.ticketAttachment.create({ data: { ticketId: ticket.id, uploadedById: customer.id, originalName: s.attachment === 'pdf' ? 'invoice-copy.pdf' : 'screenshot.png', ...f, createdAt } });
    }
    if (!assignee) {
      const leads = memberships.filter(([t, , lead]) => teams[t] === teamId && lead).map(([, u]) => users[u].id);
      for (const id of leads) await notify(id, 'TICKET_CREATED', `New ticket ${reference}`, `${s.priority} · ${catDefs[s.category].name}: ${s.subject}`, createdAt, false);
      continue;
    }

    // Assignment (optionally with a reassignment for the demo history)
    const assignedAt = plus(createdAt, Math.min(0.25, (s.firstResponseAfter ?? 1) / 2));
    const by = users[s.assignedBy ?? 'admin'];
    if (s.reassignFrom) {
      const first = users[s.reassignFrom];
      await prisma.ticketAssignmentHistory.create({ data: { ticketId: ticket.id, toUserId: first.id, toTeamId: teamId, assignedById: by.id, reason: null, createdAt: assignedAt } });
      await event('ASSIGNED', assignedAt, `Assigned to ${first.name} by ${by.name}`, by.id, { newValue: first.name, isInternal: true });
      const later = plus(assignedAt, 0.5);
      await prisma.ticketAssignmentHistory.create({ data: { ticketId: ticket.id, fromUserId: first.id, toUserId: assignee.id, fromTeamId: teamId, toTeamId: teamId, assignedById: by.id, reason: 'Balancing workload: Sara is handling urgent incidents', createdAt: later } });
      await event('REASSIGNED', later, `Reassigned from ${first.name} to ${assignee.name} by ${by.name}`, by.id, { oldValue: first.name, newValue: assignee.name, isInternal: true });
    } else {
      const claimed = by.id === assignee.id;
      await prisma.ticketAssignmentHistory.create({ data: { ticketId: ticket.id, toUserId: assignee.id, toTeamId: teamId, assignedById: by.id, reason: claimed ? 'Claimed from queue' : null, createdAt: assignedAt } });
      await event('ASSIGNED', assignedAt, claimed ? `${assignee.name} claimed the ticket` : `Assigned to ${assignee.name} by ${by.name}`, by.id, { newValue: assignee.name, isInternal: true });
    }
    await status('OPEN', 'ASSIGNED', assignedAt, by.id);
    await event('STATUS_CHANGED', assignedAt, 'Ticket assigned to a support agent', null, { oldValue: 'OPEN', newValue: 'ASSIGNED' });
    await notify(assignee.id, 'TICKET_ASSIGNED', `${reference} assigned to you`, `${s.priority} · ${s.subject}`, assignedAt, s.status !== 'ASSIGNED');
    await notify(customer.id, 'TICKET_ASSIGNED', `${reference} is being handled`, 'A support agent has been assigned to your ticket.', assignedAt, s.createdHoursAgo > 48);
    if (s.status === 'ASSIGNED') continue;

    // Conversation
    let current: TicketStatus = 'ASSIGNED';
    for (const r of s.replies ?? []) {
      const at = plus(createdAt, r.afterHours);
      const sender = users[r.from];
      const type = r.type ?? 'PUBLIC_REPLY';
      const msg = await prisma.ticketMessage.create({ data: { ticketId: ticket.id, senderId: sender.id, body: r.body, type, createdAt: at } });
      const isStaff = PEOPLE[r.from].role !== 'CUSTOMER';
      if (type === 'INTERNAL_NOTE') {
        await event('INTERNAL_NOTE', at, `${sender.name} added an internal note`, sender.id, { isInternal: true });
        if (s.attachment === 'internal-png') {
          const f = await saveFile('png', DEMO_PNG);
          await prisma.ticketAttachment.create({ data: { ticketId: ticket.id, messageId: msg.id, uploadedById: sender.id, originalName: 'server-logs-staff-only.png', ...f, isInternal: true, createdAt: at } });
        }
        continue;
      }
      await event('PUBLIC_REPLY', at, `${sender.name} replied`, sender.id);
      if (isStaff && current === 'ASSIGNED') {
        await status('ASSIGNED', 'IN_PROGRESS', at, sender.id);
        await event('STATUS_CHANGED', at, 'Status changed from Assigned to In progress', sender.id, { oldValue: 'ASSIGNED', newValue: 'IN_PROGRESS' });
        current = 'IN_PROGRESS';
      }
      if (isStaff) await notify(customer.id, 'STAFF_REPLIED', `New reply on ${reference}`, r.body.slice(0, 140), at, s.createdHoursAgo > 24);
      else await notify(assignee.id, 'CUSTOMER_REPLIED', `Customer replied on ${reference}`, r.body.slice(0, 140), at, s.createdHoursAgo > 24);
    }

    if (s.status === 'WAITING_FOR_CUSTOMER') {
      const at = plus(createdAt, (s.firstResponseAfter ?? 1) + 0.05);
      await status(current, 'WAITING_FOR_CUSTOMER', at, assignee.id, 'Asked the customer for details');
      await event('STATUS_CHANGED', at, 'Status changed from In progress to Waiting for customer', assignee.id, { oldValue: current, newValue: 'WAITING_FOR_CUSTOMER' });
      await notify(customer.id, 'STATUS_CHANGED', `${reference} is now Waiting for customer`, 'We need a little more information from you.', at, false);
    }

    if (resolvedAt) {
      await prisma.ticketMessage.create({ data: { ticketId: ticket.id, senderId: assignee.id, type: 'PUBLIC_REPLY', body: `Resolution: ${resolutionSummary}`, createdAt: resolvedAt } });
      await status(current, 'RESOLVED', resolvedAt, assignee.id);
      await event('RESOLVED', resolvedAt, `Status changed from ${current === 'IN_PROGRESS' ? 'In progress' : current} to Resolved`, assignee.id, { oldValue: current, newValue: 'RESOLVED' });
      await notify(customer.id, 'TICKET_RESOLVED', `${reference} has been resolved`, 'Please review the resolution. You can reopen the ticket if the problem continues.', resolvedAt, s.status === 'CLOSED');
    }
    if (closedAt) {
      const byCustomer = s.closedAfter! - s.resolvedAfter! < 100;
      await status('RESOLVED', 'CLOSED', closedAt, byCustomer ? customer.id : null, byCustomer ? 'Confirmed by customer' : 'Auto-closed after 5 days');
      await event('CLOSED', closedAt, byCustomer ? 'Customer confirmed the resolution and closed the ticket' : 'Ticket closed automatically 5 days after resolution', byCustomer ? customer.id : null, { oldValue: 'RESOLVED', newValue: 'CLOSED' });
    }
  }

  for (const [year, lastValue] of counters) await prisma.ticketCounter.create({ data: { year, lastValue } });

  // "Last updated" = time of the latest timeline event, as if the activity really happened then.
  await prisma.$executeRaw`UPDATE "Ticket" t SET "updatedAt" = e.last FROM (SELECT "ticketId", MAX("createdAt") AS last FROM "TicketEvent" GROUP BY "ticketId") e WHERE e."ticketId" = t.id`;

  // A few staff-facing alerts so the notification bell has content.
  const urgent = await prisma.ticket.findFirst({ where: { status: 'OPEN', priority: 'URGENT' } });
  if (urgent) {
    await prisma.notification.create({ data: { recipientId: users.admin.id, ticketId: urgent.id, type: 'TICKET_CREATED', title: `New urgent ticket ${urgent.reference}`, message: urgent.subject } });
    notifications++;
  }

  await prisma.auditLog.createMany({
    data: [
      ...(['sara', 'omar', 'nina'] as Key[]).map((k) => ({ actorId: users.admin.id, action: 'USER_CREATED', entityType: 'User', entityId: users[k].id, after: { name: PEOPLE[k].name, role: PEOPLE[k].role }, createdAt: ago(2199) })),
      { actorId: users.admin.id, action: 'SLA_RULES_UPDATED', entityType: 'SlaRule', after: DEFAULT_SLA as never, createdAt: ago(2198) },
      { actorId: null, action: 'SEED_COMPLETED', entityType: 'System', after: { tickets: TICKETS.length }, createdAt: NOW },
    ],
  });

  const counts = {
    users: await prisma.user.count(),
    teams: await prisma.team.count(),
    categories: await prisma.ticketCategory.count(),
    tickets: await prisma.ticket.count(),
    messages: await prisma.ticketMessage.count({ where: { type: 'PUBLIC_REPLY' } }),
    internalNotes: await prisma.ticketMessage.count({ where: { type: 'INTERNAL_NOTE' } }),
    attachments: await prisma.ticketAttachment.count(),
    assignmentHistory: await prisma.ticketAssignmentHistory.count(),
    notifications,
  };
  console.log('Seed complete:', counts);
  console.log('\nDemo accounts (fictional):');
  console.log(`  Admin     admin@helpdeskpro.test        / ${ADMIN_PASSWORD}`);
  console.log(`  Staff     sara.lee@helpdeskpro.test     / ${STAFF_PASSWORD}  (Technical lead)`);
  console.log(`  Staff     omar.haddad@helpdeskpro.test  / ${STAFF_PASSWORD}  (Billing lead)`);
  console.log(`  Staff     nina.patel@helpdeskpro.test   / ${STAFF_PASSWORD}  (General lead)`);
  console.log(`  Customer  rahul.verma@example.test      / ${CUSTOMER_PASSWORD}`);
  console.log(`  Customer  emma.wilson@example.test      / ${CUSTOMER_PASSWORD}`);
  console.log(`  Customer  li.wei@example.test           / ${CUSTOMER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
