/**
 * Browser test of the main workflow through the real UI (optional, needs Google Chrome):
 *   customer creates a ticket with an attachment -> staff adds an internal note and a public reply
 *   -> customer sees the reply but never the note -> customer is kept out of admin pages.
 * Run with backend (port 3000) and frontend (port 5173) started:  npm run test:ui
 * It creates one ticket in the development database (run `npm run db:seed` in backend to reset).
 * Set CHROME_PATH if Chrome is installed somewhere else.
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const BASE = process.env.UI_BASE_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const OUT = fileURLToPath(new URL('../../screenshots/', import.meta.url));
const TMP = path.join(os.tmpdir(), 'error-screenshot.png');
const results = [];
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync(TMP, png);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
async function login(email, password) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', (e) => results.push(`FAIL pageerror ${e.message}`));
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('#email', email);
  await page.type('#password', password);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('button[type=submit]')]);
  await sleep(500);
  return { ctx, page };
}
const clickText = (page, sel, text) => page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find((b) => b.textContent.trim().includes(text)); if (!el) return false; el.click(); return true; }, sel, text);
const stamp = Date.now();
const subject = `UI flow test ${stamp}: printer offline`;
const NOTE = `Internal only ${stamp}: check vendor contract`;
const REPLY = `Public reply ${stamp}: please restart the printer`;

// 1. customer: validation then create with attachment
let { ctx, page } = await login('rahul.verma@example.test', 'Customer@12345');
await page.goto(`${BASE}/customer/tickets/new`, { waitUntil: 'networkidle0' });
await page.click('button[type=submit]');
await sleep(300);
const errs = await page.$$eval('[role=alert]', (els) => els.map((e) => e.textContent));
check('create form shows validation errors when empty', errs.length >= 2, errs.join(' | '));
const opts = await page.$$eval('#categoryId option', (o) => o.map((x) => x.value).filter(Boolean));
await page.select('#categoryId', opts[0]);
await page.select('#priority', 'HIGH');
await page.type('#subject', subject);
await page.type('#description', 'The office printer shows offline since this morning for every user.');
const input = await page.$('input[type=file]');
await input.uploadFile(TMP);
await sleep(300);
await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), page.click('button[type=submit]')]);
await sleep(800);
const url = page.url();
const id = url.split('/').pop();
const body1 = await page.evaluate(() => document.body.innerText);
const ref = (body1.match(/TKT-\d{4}-\d{6}/) || [])[0];
check('customer created ticket and landed on details', /\/customer\/tickets\/[0-9a-f-]{36}$/.test(url) && body1.includes(subject), ref);
check('attachment shown on new ticket', body1.includes('error-screenshot.png'));
await ctx.close();

// 2. staff: internal note + public reply
({ ctx, page } = await login('sara.lee@helpdeskpro.test', 'Staff@12345'));
await page.goto(`${BASE}/staff/tickets/${id}`, { waitUntil: 'networkidle0' });
await sleep(500);
check('staff can open the new ticket', (await page.evaluate(() => document.body.innerText)).includes(subject));
await clickText(page, 'button[role=tab]', 'Internal note');
await page.type('#reply', NOTE);
await clickText(page, 'button', 'Add internal note') || await clickText(page, 'button', 'Add note') || await clickText(page, 'button', 'Send');
await sleep(1200);
await clickText(page, 'button[role=tab]', 'Public reply');
await page.type('#reply', REPLY);
await clickText(page, 'button', 'Send reply');
await sleep(1200);
const body2 = await page.evaluate(() => document.body.innerText);
check('staff sees internal note and public reply', body2.includes(NOTE) && body2.includes(REPLY));
await page.screenshot({ path: `${OUT}/24-flow-staff-reply-and-note.png` });
await ctx.close();

// 3. customer: sees reply, never the note
({ ctx, page } = await login('rahul.verma@example.test', 'Customer@12345'));
await page.goto(`${BASE}/customer/tickets/${id}`, { waitUntil: 'networkidle0' });
await sleep(500);
const body3 = await page.evaluate(() => document.body.innerText);
const html3 = await page.content();
check('customer sees the public reply', body3.includes(REPLY));
check('customer never sees the internal note (text or HTML)', !body3.includes(NOTE) && !html3.includes(NOTE));
await page.screenshot({ path: `${OUT}/25-flow-customer-sees-public-reply-only.png` });
await page.goto(`${BASE}/notifications`, { waitUntil: 'networkidle0' });
const body4 = await page.evaluate(() => document.body.innerText);
check('customer notification for the reply, none mentions the note', body4.includes(ref ?? '###') && !body4.includes(NOTE));
// customer route guard
await page.goto(`${BASE}/admin/users`, { waitUntil: 'networkidle0' });
check('customer is redirected away from admin pages', page.url().endsWith('/customer'), page.url());
await ctx.close();
await browser.close();
console.log(results.join('\n'));
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
