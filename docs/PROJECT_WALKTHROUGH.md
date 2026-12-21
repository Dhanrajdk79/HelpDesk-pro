# HelpDesk Pro project walkthrough

A script for presenting or recording a demo of about 12 minutes. No video is included in this package; use this script to record one (for example with the free Xbox Game Bar on Windows: `Win + Alt + R`, or OBS Studio).

**Before you start**

```powershell
npm run db:seed    # fresh demo data, relative to today
npm run dev
```

Use three browser windows (or one normal and two private windows) so you can stay signed in as each role. Screenshots of every step are in [`screenshots/`](../screenshots), and the [user guide](USER_GUIDE.md) shows each one with a description.

---

## 1. Introduction (1 minute)

> "HelpDesk Pro is a service request and support ticketing portal. Customers raise tickets, support staff resolve them under SLA targets, and administrators manage the operation and read reports. It's built with React and TypeScript on the front end, NestJS, Prisma and PostgreSQL on the back end, and it runs entirely on free software: no paid APIs, email or SMS."

Show the architecture in one sentence: React app → REST API with JWT → PostgreSQL; files stored privately behind the API.

## 2. Customer journey (3 minutes)

1. **Login page** (`01-login.png`): sign in as **Rahul Verma** (customer): `rahul.verma@example.test` / `Customer@12345`.
2. **Dashboard** (`02`): his open, waiting and resolved tickets and recent activity.
3. **Create Ticket** (`04`): press *Submit* with an empty form to show validation. Then choose *Technical Issue*, priority *High*, subject "Printer shows offline", a description, and attach a PNG. Try to attach a `.txt` file to show it is refused.
4. The new ticket opens with its reference, for example **TKT-2026-000025**. Explain: references are generated atomically, so two customers submitting at the same moment never get the same number.
5. **My Tickets** (`03`): search by reference, filter by status, sort by a column.

## 3. Support staff journey (3 minutes)

1. Sign in as **Sara Lee** (Technical Support lead). **Dashboard** (`08`): workload, unassigned queue, at-risk and overdue tickets.
2. **Unassigned Tickets** (`10`): open Rahul's new ticket and **claim** it. Status becomes *Assigned*.
3. Ticket details (`12`): SLA badge and due dates, customer details, the attachment (download it).
4. Add an **internal note** ("Known driver issue, check the print server") and a **public reply** asking for the printer model. Note the yellow *Internal* label.
5. Change status to **Waiting for customer**. Show the **History** and **Assignments** tabs.
6. As team lead, show the assignment box: reassigning to Nina Patel requires a reason.
7. **My Performance** (`13`): her own statistics only.

## 4. Back to the customer (1 minute)

1. In Rahul's window, open the ticket (`25`): the public reply is there, the internal note is **not**. Explain that the API never sends notes to customer accounts; it is not just hidden in the page.
2. The **bell** shows a new notification (`06`). All notifications are in-app, no email.
3. Reply to the ticket: it moves back to *In progress* automatically.

## 5. Resolution (1 minute)

1. As Sara: **Resolve** with a summary (required).
2. As Rahul: the resolution summary appears in the conversation. **Close** the ticket, or show **Reopen** (allowed for 7 days, at most 3 times).

## 6. Administrator (3 minutes)

1. Sign in as **Alex Morgan**. **Dashboard** (`14`): totals, overdue, workload, charts. Press **Run SLA maintenance** and explain when it runs automatically.
2. **Users** (`16`): create a staff member, put them in a team, deactivate someone (their open tickets return to the queue). Show that you cannot deactivate yourself.
3. **Teams** (`17`) and **Categories** (`18`): team leads and default routing.
4. **SLA Settings** (`19`): targets per priority and the escalation rules.
5. **Reports** (`20`): filter by date and priority, show the charts, the staff table, and **export CSV**. Mention the formulas card and the "n =" sample sizes.
6. **Audit Logs** (`21`): every admin change and login, with before/after details.
7. **Settings** (`22`): reopen window, auto-close days.

## 7. Security and quality (1 minute)

- Show the role check: as the customer, change the URL to `/admin/users`: you are sent back to your dashboard, and the API itself answers `403`.
- Tests: `npm test` runs 23 unit and 70 API end-to-end tests against a separate test database; the Postman collection has 97 assertions; `npm run test:ui` drives the browser through the workflow above.
- Mention bcrypt passwords, rate-limited login, private attachments with content checks, and `.env` files kept out of the repository.

## 8. Close (30 seconds)

> "HelpDesk Pro can be deployed for free on Vercel, Render, Neon and Supabase; the deployment guide lists the free-plan limits, such as the API sleeping when idle. Thank you."

---

## Likely questions

| Question | Short answer |
|---|---|
| How do you stop two people claiming the same ticket? | The claim is a conditional update; the second request gets `409 Conflict` |
| Why 404 instead of 403 for other customers' tickets? | So nobody can find out which ticket IDs exist |
| What happens to a deactivated agent's tickets? | They become unassigned and return to the queue, with a history entry |
| Is SLA monitoring real-time? | SLA status is calculated live on every request. Alerts and escalations run on dashboard loads, the admin button, or the optional GitHub Actions schedule; there is no always-on job on free hosting |
| Why no email? | The project must be zero-cost, so notifications are in-app |
| Where are files stored? | Locally in `backend/uploads` with random names, or in a private Supabase bucket when deployed. Never at a public URL |
