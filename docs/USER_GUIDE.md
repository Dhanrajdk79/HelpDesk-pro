# HelpDesk Pro user guide

A screen-by-screen tour of HelpDesk Pro for each role: customer, support staff and administrator. Every screenshot was taken from the running application with the fictional demo data (`npm run db:seed`), and can be regenerated with `npm --prefix frontend run screenshots` while the app is running.

## Contents

1. [Signing in](#1-signing-in)
2. [Customer](#2-customer)
3. [Support staff](#3-support-staff)
4. [Administrator](#4-administrator)
5. [End-to-end flow: reply and internal note](#5-end-to-end-flow-reply-and-internal-note)
6. [Mobile view](#6-mobile-view)
7. [Ticket lifecycle reference](#7-ticket-lifecycle-reference)

---

## 1. Signing in

![Login page](../screenshots/01-login.png)

Everyone signs in on the same page with their email and password. After signing in, each person is taken to the dashboard for their role. New customers can register with **Create an account**; staff and administrator accounts are created by an administrator.

If a session expires (login tokens last one hour by default), the user is returned here with a "Your session has expired" message and goes back to the page they were on after signing in again.

---

## 2. Customer

### Dashboard

![Customer dashboard](../screenshots/02-customer-dashboard.png)

The customer's home page: counts of open, waiting and resolved tickets, and recent activity on their tickets.

### My Tickets

![Customer ticket list](../screenshots/03-customer-my-tickets.png)

Every ticket the customer has raised. Search by reference (for example `TKT-2026-000017`) or subject, filter by status, sort by any column and page through the results. Customers only ever see their own tickets.

### Create Ticket

![Create ticket form](../screenshots/04-customer-create-ticket.png)

To raise a ticket, choose a **category** and **priority**, write a subject and description, and optionally attach up to 5 files (PDF, JPG, JPEG or PNG, 5 MB each). Missing or invalid fields are highlighted before submitting. The new ticket gets a unique reference and is routed to the category's default team.

### Ticket details

![Customer ticket details](../screenshots/05-customer-ticket-details.png)

The conversation with support, the ticket's status, priority and attachments. From here the customer can:

- reply to support (a reply on a ticket that is *Waiting for customer* moves it back to *In progress*),
- edit the ticket while it is still open and unanswered,
- close a resolved ticket, or reopen it within 7 days (at most 3 times).

Internal notes written by staff are never shown to customers. The API leaves them out; they are not just hidden on the page.

### Notifications

![Customer notifications](../screenshots/06-customer-notifications.png)

In-app notifications for replies, status changes and resolutions, with an unread badge on the bell in the top bar. There is no email or SMS.

### Profile

![Profile page](../screenshots/07-customer-profile.png)

Edit name and contact details, and change password. The same page is available to every role.

---

## 3. Support staff

### Dashboard

![Staff dashboard](../screenshots/08-staff-dashboard.png)

The agent's own workload at a glance: assigned tickets, the unassigned queue, tickets close to their SLA target and tickets already overdue.

### Ticket queue

![Staff ticket queue](../screenshots/09-staff-ticket-queue.png)

All tickets for the agent's teams, with filters for status, priority, category and assignee. **Assigned to Me**, **Unassigned** and **Overdue** are shortcuts to the most common filters.

### Unassigned tickets

![Unassigned tickets](../screenshots/10-staff-unassigned.png)

New tickets waiting for an owner. An agent **claims** a ticket to take it; if two agents claim the same ticket at once, only the first succeeds. Team leads can also assign and reassign tickets within their team (reassigning requires a reason).

### Overdue tickets

![Overdue tickets](../screenshots/11-staff-overdue.png)

Tickets that have passed their SLA due date, so they can be handled first.

### Ticket details (staff view)

![Staff ticket details with internal note](../screenshots/12-staff-ticket-details-internal-note.png)

The staff view of a ticket adds:

- **Public reply** (seen by the customer) or **Internal note** (staff only, marked with a yellow *Internal* label),
- status changes along the workflow (resolving requires a resolution summary),
- priority, category and due-date changes (changing priority recalculates the SLA due dates),
- the SLA badge, customer details, staff-only attachments, and the **History** and **Assignments** tabs.

### My Performance

![My performance](../screenshots/13-staff-my-performance.png)

The agent's own statistics: tickets handled, resolution times and SLA results. Agents see only their own figures.

---

## 4. Administrator

### Dashboard

![Admin dashboard](../screenshots/14-admin-dashboard.png)

The whole operation: totals by status, overdue tickets, workload per agent and charts. **Run SLA maintenance** runs the SLA warnings, escalations and auto-close straight away (they also run when dashboards are opened, or on the optional GitHub Actions schedule).

### All tickets

![All tickets](../screenshots/15-admin-all-tickets.png)

Every ticket in the system, with the same search and filters as the staff queue. Administrators can also create a ticket on behalf of a customer.

### Users

![Users](../screenshots/16-admin-users.png)

Create users, change roles and team membership, reset passwords, and activate or deactivate accounts. Safeguards: the last administrator cannot be removed, administrators cannot change their own role, and a deactivated agent's open tickets go back to the unassigned queue.

### Teams

![Teams](../screenshots/17-admin-teams.png)

Support teams, their members and team leads.

### Categories

![Categories](../screenshots/18-admin-categories.png)

Ticket categories and the default team each one is routed to.

### SLA settings

![SLA settings](../screenshots/19-admin-sla-settings.png)

Response and resolution targets per priority, and escalation rules (notify administrators, notify team leads, raise priority).

### Reports

![Reports](../screenshots/20-admin-reports.png)

Live reports filtered by date range and priority: ticket volume, resolution times, SLA compliance, staff performance and staff activity, with 8 CSV exports.

### Audit logs

![Audit logs](../screenshots/21-admin-audit-logs.png)

An append-only record of every administrative change and every sign-in, with before-and-after details.

### Settings

![Portal settings](../screenshots/22-admin-settings.png)

Portal-wide rules such as the reopen window, the maximum number of reopens and the number of days before resolved tickets close automatically.

---

## 5. End-to-end flow: reply and internal note

These two screenshots come from the automated browser test (`npm --prefix frontend run test:ui`), which creates a ticket as a customer and works it as staff.

**Staff side:** the agent adds an internal note and a public reply on the customer's new ticket.

![Staff reply and internal note](../screenshots/24-flow-staff-reply-and-note.png)

**Customer side:** the customer sees the public reply, but the internal note is not there.

![Customer sees the public reply only](../screenshots/25-flow-customer-sees-public-reply-only.png)

---

## 6. Mobile view

<img src="../screenshots/23-mobile-ticket-queue.png" alt="Ticket queue on a phone" width="320">

The interface is responsive. On a phone the side menu moves behind the menu button, and ticket tables become cards showing the reference, status, priority, category, customer and SLA badge.

---

## 7. Ticket lifecycle reference

```
Open → Assigned → In progress ⇄ Waiting for customer → Resolved → Closed
                                                          ↑          │
                                                          └─ Reopen ─┘ (within 7 days, max 3 times)
```

| Status | Meaning | Who moves it on |
|---|---|---|
| Open | Raised, no owner yet | Agent claims it, or a team lead or admin assigns it |
| Assigned | Has an owner, work not started | Agent |
| In progress | Being worked on | Agent |
| Waiting for customer | Agent needs information from the customer | Customer reply moves it back to *In progress* |
| Resolved | Fixed, with a resolution summary | Customer closes or reopens it; otherwise it closes automatically |
| Closed | Finished | Customer can reopen within the reopen window |

The full list of who can do what is in [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md).
