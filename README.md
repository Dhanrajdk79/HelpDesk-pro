# HelpDesk Pro

**Service Request & Support Ticketing Portal** (Dynamite Webtech internship, Project 07)

HelpDesk Pro is a full-stack help desk. Customers raise support tickets and follow them to resolution. Support staff work a shared queue with public replies and private internal notes. Administrators manage users, teams, categories, SLA targets and escalation rules, and read live reports.

Everything runs on free, open-source software. There are no paid APIs, email or SMS services: notifications are shown inside the app.

![Admin dashboard](screenshots/14-admin-dashboard.png)

---

## Contents

1. [Features](#features)
2. [Screenshots](#screenshots)
3. [Technology](#technology)
4. [Quick start on Windows 11 (PowerShell)](#quick-start-on-windows-11-powershell)
5. [Demo accounts](#demo-accounts)
6. [Useful commands](#useful-commands)
7. [Project structure](#project-structure)
8. [Testing](#testing)
9. [Deployment](#deployment)
10. [Security](#security)
11. [Known limitations](#known-limitations)
12. [Documentation](#documentation)

---

## Features

### Customer
- Register, sign in, edit profile, change password.
- Create tickets with a category, priority and up to 5 attachments (PDF, JPG, JPEG, PNG, max 5 MB each).
- Track tickets by reference (for example `TKT-2026-000017`), search, filter, sort and page through them.
- Conversation with support (public replies only; internal notes are never sent to customers).
- Edit a ticket while it is still open and unanswered, close a resolved ticket, reopen within 7 days (max 3 times).
- In-app notifications with an unread badge.

### Support staff
- Dashboard with own workload, unassigned queue, SLA warnings and overdue tickets.
- Queue, Assigned to Me, Unassigned and Overdue views with filters.
- Claim tickets; team leads assign and reassign within their team (a reason is required to reassign).
- Public replies and internal notes, staff-only attachments.
- Status workflow: Open → Assigned → In progress ⇄ Waiting for customer → Resolved → Closed (only valid transitions are accepted).
- Change priority (recalculates SLA due dates), category and manual due date.
- My Performance page (own statistics only).

### Administrator
- Dashboard for the whole operation, with a "Run SLA maintenance" button.
- All tickets, including creating a ticket for a customer.
- Users (create, edit role and teams, activate or deactivate, reset password). Safeguards: the last admin cannot be removed, admins cannot change their own role, and deactivated staff's open tickets go back to the queue.
- Teams and team leads, categories with a default team.
- SLA targets per priority and escalation rules (notify admins, notify team leads, raise priority).
- Reports with filters, charts, staff performance, staff activity and 8 CSV exports.
- Append-only audit log, and portal settings (reopen policy, auto-close days and more).

The full rule set is in [docs/ROLE_PERMISSION_MATRIX.md](docs/ROLE_PERMISSION_MATRIX.md). Every permission is checked by the API, not only hidden in the UI.

## Screenshots

All 25 screenshots are in [`screenshots/`](screenshots). For a description of each screen, see the [user guide](docs/USER_GUIDE.md).

### Sign in

<img src="screenshots/01-login.png" alt="Login page" width="800">

### Customer

| Dashboard | My Tickets |
|---|---|
| <img src="screenshots/02-customer-dashboard.png" alt="Customer dashboard" width="400"> | <img src="screenshots/03-customer-my-tickets.png" alt="Customer ticket list" width="400"> |
| **Create Ticket** | **Ticket details** |
| <img src="screenshots/04-customer-create-ticket.png" alt="Create ticket form" width="400"> | <img src="screenshots/05-customer-ticket-details.png" alt="Customer ticket details" width="400"> |
| **Notifications** | **Profile** |
| <img src="screenshots/06-customer-notifications.png" alt="Customer notifications" width="400"> | <img src="screenshots/07-customer-profile.png" alt="Profile page" width="400"> |

### Support staff

| Dashboard | Ticket queue |
|---|---|
| <img src="screenshots/08-staff-dashboard.png" alt="Staff dashboard" width="400"> | <img src="screenshots/09-staff-ticket-queue.png" alt="Staff ticket queue" width="400"> |
| **Unassigned tickets** | **Overdue tickets** |
| <img src="screenshots/10-staff-unassigned.png" alt="Unassigned tickets" width="400"> | <img src="screenshots/11-staff-overdue.png" alt="Overdue tickets" width="400"> |
| **Ticket details with internal note** | **My Performance** |
| <img src="screenshots/12-staff-ticket-details-internal-note.png" alt="Staff ticket details" width="400"> | <img src="screenshots/13-staff-my-performance.png" alt="My performance" width="400"> |

### Administrator

| Dashboard | All tickets |
|---|---|
| <img src="screenshots/14-admin-dashboard.png" alt="Admin dashboard" width="400"> | <img src="screenshots/15-admin-all-tickets.png" alt="All tickets" width="400"> |
| **Users** | **Teams** |
| <img src="screenshots/16-admin-users.png" alt="Users" width="400"> | <img src="screenshots/17-admin-teams.png" alt="Teams" width="400"> |
| **Categories** | **SLA settings** |
| <img src="screenshots/18-admin-categories.png" alt="Categories" width="400"> | <img src="screenshots/19-admin-sla-settings.png" alt="SLA settings" width="400"> |
| **Reports** | **Audit logs** |
| <img src="screenshots/20-admin-reports.png" alt="Reports" width="400"> | <img src="screenshots/21-admin-audit-logs.png" alt="Audit logs" width="400"> |
| **Settings** | |
| <img src="screenshots/22-admin-settings.png" alt="Portal settings" width="400"> | |

### Reply and internal note, from both sides

| Staff adds a public reply and an internal note | The customer sees only the public reply |
|---|---|
| <img src="screenshots/24-flow-staff-reply-and-note.png" alt="Staff reply and internal note" width="400"> | <img src="screenshots/25-flow-customer-sees-public-reply-only.png" alt="Customer sees public reply only" width="400"> |

### Mobile

<img src="screenshots/23-mobile-ticket-queue.png" alt="Ticket queue on a phone" width="300">

## Technology

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS 4, React Router 7, Axios, React Hook Form, Zod, Recharts, Lucide icons |
| Backend | NestJS 11, TypeScript, Prisma 6, PostgreSQL, JWT (HS256), bcrypt, class-validator, class-transformer, Helmet, rate limiting |
| Tests | Jest, Supertest, Postman / Newman, Puppeteer (optional browser checks) |

## Quick start on Windows 11 (PowerShell)

### 1. Install the prerequisites (all free)

| Software | Version | Download |
|---|---|---|
| Node.js | 24 LTS (22.12 or newer also works) | https://nodejs.org |
| PostgreSQL | 16 or 17 | https://www.postgresql.org/download/windows/ |
| Google Chrome | optional, only for the browser tests | https://www.google.com/chrome/ |

During the PostgreSQL install, write down the password you choose for the `postgres` user and keep the default port `5432`. You do not need to create a database: setup does it for you.

Check the tools in a new PowerShell window:

```powershell
node -v      # v24.x
npm -v       # 10 or 11
```

### 2. Unzip and set up

```powershell
Expand-Archive .\HelpDesk-Pro-Project-07.zip -DestinationPath C:\Projects
cd C:\Projects\HelpDesk-Pro-Project-07
npm run setup
```

`npm run setup` asks for your PostgreSQL password, then:

1. creates `backend/.env` (with a newly generated random JWT secret) and `frontend/.env`,
2. installs the packages of both apps,
3. creates the `helpdesk_pro` database and applies the migrations,
4. loads the fictional demo data (7 users, 24 tickets).

You can also pass the password directly: `npm run setup -- --db-password=YourPassword`.

### 3. Start

```powershell
npm run dev
```

Open **http://localhost:5173** and sign in with a demo account below. The API runs on **http://localhost:3000/api** (health check: http://localhost:3000/api/health). Press `Ctrl+C` to stop both.

> If setup stops with a database error: check that the PostgreSQL service is running (Start menu → Services → `postgresql-x64-16`), fix the password in `backend\.env` (`DATABASE_URL`), then run `npm run setup -- --skip-install`.

### Manual setup (if you prefer separate terminals)

```powershell
# Terminal 1 - backend
cd backend
Copy-Item .env.example .env      # then edit DATABASE_URL, TEST_DATABASE_URL and JWT_SECRET
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev

# Terminal 2 - frontend
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

## Demo accounts

All accounts and data are fictional (`.test` domains are reserved and never deliver mail).

| Role | Email | Password | Notes |
|---|---|---|---|
| Administrator | admin@helpdeskpro.test | Admin@12345 | Alex Morgan |
| Support staff | sara.lee@helpdeskpro.test | Staff@12345 | Lead of Technical Support |
| Support staff | omar.haddad@helpdeskpro.test | Staff@12345 | Lead of Billing Support |
| Support staff | nina.patel@helpdeskpro.test | Staff@12345 | Lead of General Support |
| Customer | rahul.verma@example.test | Customer@12345 | |
| Customer | emma.wilson@example.test | Customer@12345 | |
| Customer | li.wei@example.test | Customer@12345 | |

The login page has buttons that fill in these accounts. Change the seed passwords in `backend/.env` before any public deployment.

## Useful commands

Run from the project root:

| Command | What it does |
|---|---|
| `npm run setup` | One-time setup (env files, packages, database, demo data) |
| `npm run dev` | Start backend and frontend in development mode |
| `npm run build` | Production build of both apps |
| `npm start` | Run the production builds (after `npm run build`) |
| `npm test` | Backend unit and end-to-end tests (uses the separate `helpdesk_pro_test` database) |
| `npm run test:ui` | Browser workflow test (needs Chrome and both apps running) |
| `npm run typecheck` | TypeScript checks for both apps |
| `npm run db:seed` | Reset the demo data (deletes all tickets and loads the demo set again) |
| `npm run db:reset` | Drop and recreate the development database, then seed |

## Project structure

```
HelpDesk-Pro-Project-07/
├── backend/                 NestJS API
│   ├── prisma/              schema.prisma, migrations, seed.ts
│   ├── src/                 one folder per module (auth, users, tickets, messages, attachments, ...)
│   └── test/                end-to-end tests (Jest + Supertest)
├── frontend/                React web app
│   ├── src/                 pages, components, context, lib
│   └── ui-tests/            optional Puppeteer browser checks and screenshot script
├── docs/                    API, database, testing, permissions, deployment, walkthrough
├── postman/                 Postman collection, environment and sample upload files
├── screenshots/             25 screenshots of the running app
├── scripts/                 setup.mjs and dev.mjs (used by the root npm scripts)
├── .github/workflows/       optional free scheduler for SLA maintenance
├── render.yaml              Render blueprint for the API
└── .env.example             overview of every setting (placeholders only)
```

## Testing

| Suite | Command | Result (last run) |
|---|---|---|
| Unit tests | `npm run test:unit` | 23 tests, all passed |
| API end-to-end tests | `npm run test:e2e` | 70 tests, all passed |
| Postman / Newman | see docs/TESTING_REPORT.md | 56 requests, 97 assertions, all passed |
| Browser workflow | `npm run test:ui` | 9 checks, all passed |
| Page smoke test | `npm --prefix frontend run screenshots` | 23 pages across 3 roles with no console or API errors |

Details, the test case list and manual checks are in [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md).

## Deployment

The project can be deployed on free plans: **Vercel** (frontend), **Render** (API), **Neon** (PostgreSQL) and **Supabase Storage** (attachments). Step-by-step instructions and the limits of each free plan are in [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md). A live deployment needs your own free accounts, so no live URL is included in this package.

## Security

- Passwords hashed with bcrypt (cost 12); hashes are never returned by the API.
- JWT secret and database settings come from environment variables; only `.env.example` files with placeholders are included.
- Role and ownership checks on every endpoint. Out-of-scope tickets return 404, so their existence is not revealed.
- Internal notes, staff-only files and internal history events are filtered out on the server for customers.
- Uploads are checked by extension, MIME type and file signature (magic bytes), stored under random names outside any public folder, and downloaded only through an authorised endpoint.
- Validation on every input (unknown fields rejected), Helmet security headers, CORS limited to the frontend URL, rate limiting on login, registration and password change (10 per minute per IP).
- Concurrency safety: atomic ticket reference counter, optimistic locking on ticket updates, 60-second duplicate-submission guard.

## Known limitations

- **No email or SMS** (zero-cost rule). Notifications are in-app only.
- **SLA automation is not a background job.** Warnings, overdue alerts, escalations and auto-close run when a dashboard is opened (at most once a minute per server), when an admin presses "Run SLA maintenance", or from the optional GitHub Actions schedule in `.github/workflows/sla-maintenance.yml`. SLA status shown on tickets is always calculated live.
- **Free hosting limits:** the Render free API sleeps when idle (the first request can take up to about a minute) and has no persistent disk, so deployed attachments need Supabase Storage. Supabase free projects pause after a week without activity. See the deployment guide.
- The Supabase storage driver is implemented but has not been tested against a real Supabase project (that needs your own account). Local file storage is covered by the automated tests.
- Due dates use calendar time (24/7); business hours and holidays are not modelled.
- Tested on Linux with Node 24 and PostgreSQL 16. The Windows steps use the same cross-platform scripts but were not run on a Windows machine.
- No video walkthrough is included; [docs/PROJECT_WALKTHROUGH.md](docs/PROJECT_WALKTHROUGH.md) is a script to record one.

## Documentation

| Document | Contents |
|---|---|
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Every endpoint, roles, request and response examples, errors, report formulas |
| [DATABASE_DOCUMENTATION.md](docs/DATABASE_DOCUMENTATION.md) | ER diagram, tables, indexes, constraints, seed data |
| [TESTING_REPORT.md](docs/TESTING_REPORT.md) | Test strategy, test cases and actual results |
| [ROLE_PERMISSION_MATRIX.md](docs/ROLE_PERMISSION_MATRIX.md) | What each role can do, and where it is enforced |
| [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Free deployment on Vercel, Render, Neon and Supabase |
| [USER_GUIDE.md](docs/USER_GUIDE.md) | Screen-by-screen guide for every role, with screenshots |
| [PROJECT_WALKTHROUGH.md](docs/PROJECT_WALKTHROUGH.md) | Demo script and presentation notes |
| [CHANGELOG.md](CHANGELOG.md) | Version history |

## License

MIT. Built for the Dynamite Webtech internship. All names, companies and data in the demo are fictional.
