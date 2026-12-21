/**
 * Opens every page for each role in headless Chrome, fails on console errors, page errors or
 * failed API calls, and saves the screenshots in ../screenshots. Needs Google Chrome.
 * Run with backend and frontend started and freshly seeded data:  npm run screenshots
 */
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
const BASE = process.env.UI_BASE_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:3000/api';
const CHROME = process.env.CHROME_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const OUT = fileURLToPath(new URL('../../screenshots', import.meta.url));
const problems = [];
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });

async function session(email, password, pages, prefix) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${prefix}] console ${m.type()}: ${m.text()} @ ${page.url()}`); });
  page.on('pageerror', (e) => problems.push(`[${prefix}] pageerror: ${e.message} @ ${page.url()}`));
  page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/')) problems.push(`[${prefix}] HTTP ${r.status()} ${r.request().method()} ${r.url()}`); });
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  if (prefix === 'customer') await page.screenshot({ path: `${OUT}/01-login.png` });
  await page.type('#email', email);
  await page.type('#password', password);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('button[type=submit]')]);
  await new Promise((r) => setTimeout(r, 800));
  for (const [path, name, action] of pages) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 700));
    if (action) await action(page);
    const text = await page.evaluate(() => document.body.innerText);
    if (/Could not load this page|Page not found/.test(text) && !path.includes('nowhere')) problems.push(`[${prefix}] page shows error: ${path}`);
    if (name) { const h = await page.evaluate(() => document.documentElement.scrollHeight); await page.setViewport({ width: 1440, height: Math.min(Math.max(h, 900), 4000) }); await new Promise((r) => setTimeout(r, 400)); await page.screenshot({ path: `${OUT}/${name}.png` }); await page.setViewport({ width: 1440, height: 900 }); }
  }
  await ctx.close();
}

// find a ticket id per role through the API
async function firstTicket(email, password, q = '') {
  const t = await (await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json();
  const list = await (await fetch(`${API}/tickets?pageSize=50${q}`, { headers: { authorization: `Bearer ${t.accessToken}` } })).json();
  return list.data;
}
const cust = await firstTicket('rahul.verma@example.test', 'Customer@12345');
const staffT = await firstTicket('sara.lee@helpdeskpro.test', 'Staff@12345');
const adminT = await firstTicket('admin@helpdeskpro.test', 'Admin@12345');
const custTicket = cust.find((t) => t.status === 'WAITING_FOR_CUSTOMER') ?? cust.find((t) => t.status === 'IN_PROGRESS') ?? cust[0];
const staffTicket = staffT.find((t) => t.messageCount > 1) ?? staffT[0];

await session('rahul.verma@example.test', 'Customer@12345', [
  ['/customer', '02-customer-dashboard'],
  ['/customer/tickets', '03-customer-my-tickets'],
  ['/customer/tickets/new', '04-customer-create-ticket'],
  [`/customer/tickets/${custTicket.id}`, '05-customer-ticket-details'],
  ['/notifications', '06-customer-notifications'],
  ['/profile', '07-customer-profile'],
  ['/admin/users', null],
  ['/nowhere', null],
], 'customer');

await session('sara.lee@helpdeskpro.test', 'Staff@12345', [
  ['/staff', '08-staff-dashboard'],
  ['/staff/queue', '09-staff-ticket-queue'],
  ['/staff/mine', null],
  ['/staff/unassigned', '10-staff-unassigned'],
  ['/staff/overdue', '11-staff-overdue'],
  [`/staff/tickets/${staffTicket.id}`, '12-staff-ticket-details-internal-note'],
  ['/staff/performance', '13-staff-my-performance'],
  ['/notifications', null],
  ['/profile', null],
], 'staff');

await session('admin@helpdeskpro.test', 'Admin@12345', [
  ['/admin', '14-admin-dashboard'],
  ['/admin/tickets', '15-admin-all-tickets'],
  [`/admin/tickets/${adminT[0].id}`, null],
  ['/admin/tickets/new', null],
  ['/admin/users', '16-admin-users'],
  ['/admin/teams', '17-admin-teams'],
  ['/admin/categories', '18-admin-categories'],
  ['/admin/sla', '19-admin-sla-settings'],
  ['/admin/reports', '20-admin-reports'],
  ['/admin/audit-logs', '21-admin-audit-logs'],
  ['/admin/settings', '22-admin-settings'],
  ['/notifications', null],
], 'admin');

// mobile view
{
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('#email', 'sara.lee@helpdeskpro.test');
  await page.type('#password', 'Staff@12345');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('button[type=submit]')]);
  await page.goto(`${BASE}/staff/queue`, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: `${OUT}/23-mobile-ticket-queue.png` });
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'NO PROBLEMS');
process.exit(problems.length ? 1 : 0);
