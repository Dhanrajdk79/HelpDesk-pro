# HelpDesk Pro testing report

**Test date:** 21 December 2026 · **Version:** 1.0.0

Every result below comes from an actual run. The final run was done on a **clean copy** of the package: the project was exported without `node_modules`, `.env` files, builds or uploads, both databases were dropped, and everything was installed and created again with `npm run setup`.

## Test environment

| Item | Value |
|---|---|
| Operating system | Linux (Ubuntu-based container) |
| Node.js / npm | 24.24.0 / 11.x |
| PostgreSQL | 16 |
| Browser | Google Chrome (headless, through Puppeteer) |
| Not tested here | Windows 11 itself, macOS, a live Vercel/Render/Neon/Supabase deployment (see "Not covered") |

## Summary

| Check | Command | Result |
|---|---|---|
| Clean install | `npm run setup -- --db-password=…` | **Passed** in 40 s: env files created with a new JWT secret, packages installed, database created, migrations applied, demo data loaded |
| TypeScript, both apps | `npm run typecheck` | **Passed**, 0 errors |
| Production build, both apps | `npm run build` | **Passed** |
| Unit tests | `npm run test:unit` | **23 / 23 passed** (5 suites) |
| API end-to-end tests | `npm run test:e2e` | **70 / 70 passed** (5 suites, about 18 s) |
| Production start | `npm start` | API healthy on :3000, web app served on :5173 |
| Postman / Newman | `npx newman run postman/…` | **56 requests, 97 assertions, 0 failures** |
| Browser workflow | `npm run test:ui` | **9 / 9 checks passed** |
| Page smoke test | `npm --prefix frontend run screenshots` | **23 pages** opened as customer, staff and admin with **no console errors, page errors or failed API calls**; 23 screenshots saved |
| Rate limiting (manual) | 12 wrong logins in a row | Attempts 1–10 → `401`, 11–12 → `429` "Too many attempts. Please wait a minute and try again." Other endpoints kept working |

## How the tests are organised

| Level | Tool | Where | Database |
|---|---|---|---|
| Unit | Jest + ts-jest | `backend/src/**/*.spec.ts` | none |
| API end-to-end | Jest + Supertest against the real Nest app | `backend/test/*.e2e-spec.ts` | `helpdesk_pro_test`, migrated and seeded before each run (never the development database) |
| API contract | Postman collection, run with Newman | `postman/` | development database (adds a few test tickets) |
| Browser | Puppeteer + Chrome | `frontend/ui-tests/` | development database (adds one ticket) |

The end-to-end tests use a guard that refuses to run if the test database URL equals the development URL, raise the login rate limit so tests are not throttled, and store uploads in `backend/uploads-test`.

## Unit tests (23)

| Area | Tests |
|---|---|
| Ticket rules (4) | reference format `TKT-YYYY-000001`; normal forward path allowed; invalid jumps refused; CLOSED is final |
| SLA calculations (7) | due dates from the Urgent targets (1 h / 8 h); on track; at risk after 75%; overdue and breached; met when resolved in time; breached when resolved late; priority escalation stops at Urgent |
| File validation (7) | real type detected from magic bytes; valid PDF gets a random stored name; `.jpeg` accepted; disallowed extension refused; executable renamed to `.pdf` refused; over-size refused; directory traversal removed from names |
| CSV export (3) | commas, quotes and new lines quoted; spreadsheet formulas neutralised (`=`, `+`, `-`, `@`); empty cells for null |
| Reports (2) | empty months filled across a year boundary; empty list unchanged |

## API end-to-end tests (70)

| ID | Test | Result |
|---|---|---|
| AUTH-01 | Registers a customer and never returns the password hash | Passed |
| AUTH-02 | Duplicate email → 409 | Passed |
| AUTH-03 | `role` field on registration refused (mass assignment) | Passed |
| AUTH-04 | Registration input validated | Passed |
| AUTH-05 | Login with valid credentials | Passed |
| AUTH-06 | Wrong password → 401 with a generic message | Passed |
| AUTH-07 | Missing and invalid JWTs rejected | Passed |
| AUTH-08 | Current user profile | Passed |
| AUTH-09 | Deactivated account cannot log in, and its existing token is rejected | Passed |
| AUTH-10 | Password change needs the correct current password | Passed |
| AUTH-11 | Users update their own profile but not their role | Passed |
| AUTH-12 | Public health check | Passed |
| TKT-01 | Ticket created with reference, SLA dates and default team | Passed |
| TKT-02 | References unique and sequential | Passed |
| TKT-03 | **20 concurrent creations** without duplicate references | Passed |
| TKT-04 | Duplicate submission within 60 s → 409 | Passed |
| TKT-05 | Ticket data validated | Passed |
| TKT-06 | Inactive category refused | Passed |
| TKT-07 | Search by reference and by subject | Passed |
| TKT-08 | Filter by status and priority | Passed |
| TKT-09 | Server-side pagination | Passed |
| TKT-10 | Sort by priority | Passed |
| TKT-11 | Staff filters: unassigned and overdue | Passed |
| TKT-12 | Customer edits an open ticket before any reply, but not the priority | Passed |
| TKT-13 | Priority change recalculates due dates and records history | Passed |
| TKT-14 | Stale update detected (optimistic locking) → 409 | Passed |
| TKT-15 | Manual due date | Passed |
| PERM-01 | Customer sees only their own tickets | Passed |
| PERM-02 | Another customer's ticket and its messages, files and history → 404 | Passed |
| PERM-03 | Customer cannot use staff or admin operations | Passed |
| PERM-04 | Staff outside the team cannot see a team ticket | Passed |
| PERM-05 | Staff cannot use admin-only operations | Passed |
| ASG-01 | Non-lead staff may claim but not assign to others | Passed |
| ASG-02 | Second claim of the same ticket fails | Passed |
| ASG-03 | Team lead assigns and reassigns with a reason; history recorded | Passed |
| ASG-04 | Staff outside the team cannot be assigned | Passed |
| ASG-05 | Admin moves a ticket to another team by assigning a member of it | Passed |
| STS-01 | Only valid status transitions accepted | Passed |
| STS-02 | Full lifecycle: assign, work, wait, customer reply, resolve, reopen, close | Passed |
| STS-03 | Reopen policy: time window and maximum count | Passed |
| MSG-01 | **Internal notes never returned to customers** (messages, history, notifications) | Passed |
| MSG-02 | First public staff reply records first response; internal notes do not | Passed |
| MSG-03 | Customers notified of staff replies but never of internal notes | Passed |
| MSG-04 | Empty messages refused | Passed |
| NTF-01 | Notifications listed, counted and marked read (own only) | Passed |
| DSH-01 | Role-specific dashboards | Passed |
| ATT-01 | Valid PDF on ticket creation, stored under a random name | Passed |
| ATT-02 | Valid PNG on a reply; owner downloads it | Passed |
| ATT-03 | Disallowed extension → 415 | Passed |
| ATT-04 | Executable renamed to `.pdf` refused (content check) | Passed |
| ATT-05 | File over 5 MB → 413, and no ticket is created | Passed |
| ATT-06 | Another customer → 404; anonymous → 401 | Passed |
| ATT-07 | Files on internal notes are private to staff | Passed |
| ATT-08 | Staff upload a staff-only file | Passed |
| ATT-09 | Folder names stripped from file names (no directory traversal) | Passed |
| ATT-10 | More than 5 files refused | Passed |
| ADM-01 | Users listed and searched without password hashes | Passed |
| ADM-02 | Staff account created in a team; new staff member can log in | Passed |
| ADM-03 | Last active admin and self-changes protected | Passed |
| ADM-04 | Deactivating staff returns their open tickets to the queue | Passed |
| ADM-05 | Teams and members managed | Passed |
| ADM-06 | Categories managed; inactive ones hidden from customers | Passed |
| ADM-07 | SLA targets validated; new tickets use them | Passed |
| ADM-08 | Escalation rules created; maintenance applies them | Passed |
| ADM-09 | Cron maintenance endpoint protected by a token | Passed |
| ADM-10 | Reports use live data, support filters and expose sample sizes | Passed |
| ADM-11 | CSV export | Passed |
| ADM-12 | Staff see only their own performance | Passed |
| ADM-13 | Audit logs recorded and readable by admins | Passed |
| ADM-14 | Application settings updated | Passed |

## Postman collection (56 requests, 97 assertions)

Folders, run in order against freshly seeded data:

1. **Health and authentication** (10): health, login for each role, wrong password (401, generic message), weak password (400), `role` field refused, `/auth/me`, no token (401).
2. **Ticket lifecycle** (11): categories, customer creates (reference format, customer view hides SLA and customer fields), invalid create (400), staff create (403), list, another customer (404), staff view with SLA, claim, customer assign (403), In progress, invalid jump refused.
3. **Conversation and internal notes** (6): internal note, public reply, customer note (403), customer messages contain no internal notes and not the note text, customer history without the note, staff sees the note.
4. **Attachments** (5): PDF upload (stored name not exposed), `.txt` refused (415), owner download (headers `Content-Disposition`, `nosniff`), another customer (404), no token (401).
5. **Resolve, close and notifications** (7): resolve without summary (400), resolve, customer close, reply on closed ticket (400), notifications include the ticket and not the note text, unread count, mark all read.
6. **Admin, SLA and reports** (17): users without hashes, users as customer or staff (403), teams, SLA rules, customer SLA change (403), escalation rules, maintenance, dashboard, reports, filtered reports, CSV export, staff on admin reports (403), my performance, audit logs, settings, logout.

Newman output (clean copy):

```
│                requests │                56 │                0 │
│            test-scripts │                56 │                0 │
│              assertions │                97 │                0 │
```

## Browser tests

### Workflow (`npm run test:ui`, 9 checks, all passed)

1. Create form shows validation messages when submitted empty.
2. Customer creates a ticket with a PNG attachment and lands on its details page (reference shown).
3. The attachment is listed.
4. Support staff (team lead) opens the new ticket.
5. Staff adds an internal note and a public reply; both visible to staff.
6. Customer sees the public reply.
7. Customer does **not** see the internal note, neither in the page text nor in the HTML.
8. Customer has a notification for the reply that does not contain the note.
9. Customer opening `/admin/users` is redirected to the customer dashboard.

Screenshots taken by the test at steps 5 and 7:

| Staff view: internal note and public reply | Customer view: public reply only |
|---|---|
| <img src="../screenshots/24-flow-staff-reply-and-note.png" alt="Staff reply and internal note" width="400"> | <img src="../screenshots/25-flow-customer-sees-public-reply-only.png" alt="Customer sees public reply only" width="400"> |

### Page smoke test (23 pages)

Customer: dashboard, my tickets, create ticket, ticket details, notifications, profile, an admin URL (redirect) and an unknown URL (404 page). Staff: dashboard, queue, assigned to me, unassigned, overdue, ticket details, my performance, notifications, profile. Admin: dashboard, all tickets, ticket details, create ticket, users, teams, categories, SLA settings, reports, audit logs, settings, notifications. Plus a phone-size (390 × 844) view of the staff queue. The script fails on any console error or warning, uncaught page error or API response of 400 or above.

The screenshots it saves are shown in the [README](../README.md#screenshots) and the [user guide](USER_GUIDE.md).

Screenshots used for the manual checks below:

| Responsive layout (screenshot 23) | Admin dashboard charts (screenshot 14) | Reports charts (screenshot 20) |
|---|---|---|
| <img src="../screenshots/23-mobile-ticket-queue.png" alt="Ticket queue on a phone" width="200"> | <img src="../screenshots/14-admin-dashboard.png" alt="Admin dashboard" width="300"> | <img src="../screenshots/20-admin-reports.png" alt="Reports" width="300"> |

## Manual checks

| Check | Result |
|---|---|
| Responsive layout at 390 px (sidebar becomes a drawer, tables become cards) | Checked on screenshot 23 |
| Charts follow one-axis, labelled-value rules; created/resolved trend has a legend | Checked on screenshots 14 and 20 |
| Login rate limit (see summary) | 429 after 10 attempts per minute |
| `.env` files, `node_modules`, builds and uploads excluded from the ZIP | Checked by listing the archive |
| No real personal data: all emails use `.test` domains, phone numbers use `555` | Checked in `seed.ts` |

## Dependency audit

`npm audit --omit=dev` on 21 December 2026:

| Package | Severity | Assessment |
|---|---|---|
| `prisma` CLI → `@prisma/config` → `effect`, `deepmerge-ts` | high | Build-time CLI only; it reads the project's own config, not user input. The fix is Prisma 7, a major upgrade with breaking changes, so it was not applied. Revisit when upgrading |
| `zod` 3 (frontend) | high | Memory exhaustion with very large constrained collections. Used only to validate small form inputs typed by the user in their own browser. The fix is Zod 4 (major upgrade) |

Development-only tools (Jest, Nest CLI, Puppeteer) report further moderate issues in transitive packages such as old `glob` versions; they are not shipped to users.

## Not covered

- **Windows 11:** the setup and start scripts are written for Windows (they use `shell` mode on win32 and stop child processes with `taskkill`), but no Windows machine was available, so they were run on Linux only.
- **Live deployment:** Vercel, Render, Neon and Supabase need accounts in your name. The production build and start commands that those services run were tested locally.
- **Supabase storage driver:** not run against a real Supabase project. Local storage is covered by ATT-01…10.
- **Load testing:** only the 20-request concurrency test (TKT-03) was run.
- **Automatic accessibility audit:** not run. Forms use labels, dialogs use `role="dialog"`, and icon buttons have `aria-label`s, but no screen-reader testing was done.

## How to repeat these tests

```powershell
npm run setup                 # once
npm test                      # unit + API end-to-end (uses helpdesk_pro_test)
npm run build
npm start                     # in a second window, keep running
npx newman run postman/HelpDesk-Pro.postman_collection.json -e postman/HelpDesk-Pro.postman_environment.json
npm run test:ui               # needs Google Chrome
npm run db:seed               # restore the demo data afterwards
```

Run the Newman command from the project root so the sample upload files are found. Run Newman at least one minute after other logins, or it may meet the login rate limit.
