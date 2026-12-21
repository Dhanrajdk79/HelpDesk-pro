# HelpDesk Pro role and permission matrix

There are three roles: **Customer**, **Support staff** and **Administrator**. Team leads are support staff with `isLead` on a team; it is a team-level flag, not a role.

**Where rules are enforced.** Every rule below is checked in the backend:

1. A global JWT guard rejects requests without a valid token. It reloads the user from the database on each request, so a deactivated account or a role change takes effect at once.
2. A global roles guard checks the `@Roles(...)` list of each endpoint (`403` if the role is not listed).
3. The services check ownership and team scope (`TicketAccessService`). A ticket outside your scope returns `404`.
4. Response mappers remove fields a role may not see (internal notes, internal files and events, staff-only ticket fields, password hashes).

The frontend hides menus and buttons with the same rules, but only for convenience. Tests PERM-01…05, MSG-01, ATT-07 and the Postman folder "6. Admin" call the API directly to prove the backend refuses.

Legend: ✅ allowed · ❌ refused by the API · 🔸 allowed with a condition (see notes)

## Account and profile

| Action | Customer | Support staff | Admin |
|---|---|---|---|
| Register a new account (always becomes a Customer) | ✅ (public) | — | — |
| Sign in, view own profile, edit name and phone | ✅ | ✅ | ✅ |
| Change own password (needs the current password) | ✅ | ✅ | ✅ |
| Change own role or email | ❌ | ❌ | ❌ own role / ✅ others' |
| Create users with any role, edit, deactivate, reset passwords | ❌ | ❌ | 🔸 not yourself, never the last active admin |

## Tickets

| Action | Customer | Support staff | Admin |
|---|---|---|---|
| Create a ticket | ✅ for themselves | ❌ | 🔸 on behalf of a customer |
| See tickets | 🔸 own only | 🔸 assigned to them, their teams' tickets, and tickets with no team | ✅ all |
| Search, filter, sort, paginate | ✅ (own) | ✅ (scope) | ✅ |
| See SLA data, due dates, customer contact details | ❌ | ✅ | ✅ |
| Edit subject and description | 🔸 own, while OPEN and before any staff reply, if enabled in Settings | ❌ | ✅ |
| Set priority | 🔸 only when creating | ✅ | ✅ |
| Change category or due date | ❌ | ✅ | ✅ |
| Claim an unassigned ticket | ❌ | ✅ (in scope) | ✅ |
| Assign or reassign to someone else | ❌ | 🔸 team leads, within their team; reason required to reassign | ✅ any active staff/admin who is in the target team |
| Change status (In progress, Waiting, Resolved) | ❌ | ✅ valid transitions only | ✅ valid transitions only |
| Resolve (summary required) | ❌ | ✅ | ✅ |
| Close a resolved ticket | 🔸 own | ✅ | ✅ |
| Close an unresolved ticket (with a note) | ❌ | ❌ | ✅ |
| Reopen a resolved ticket | 🔸 own, within 7 days, max 3 times (configurable) | ✅ | ✅ |
| View assignment and status history | ❌ (sees the public timeline) | ✅ | ✅ |

## Conversation and files

| Action | Customer | Support staff | Admin |
|---|---|---|---|
| Read public replies | ✅ own tickets | ✅ | ✅ |
| Read internal notes | ❌ never returned by the API | ✅ | ✅ |
| Post a public reply | ✅ (not on CLOSED tickets) | ✅ | ✅ |
| Post an internal note | ❌ (`403`) | ✅ | ✅ |
| Upload files (PDF/JPG/JPEG/PNG, 5 MB, 5 per upload) | ✅ | ✅ | ✅ |
| Upload a staff-only file | ❌ | ✅ | ✅ |
| Download files | 🔸 non-internal files of own tickets | 🔸 files of tickets in scope | ✅ |

## Notifications and dashboards

| Action | Customer | Support staff | Admin |
|---|---|---|---|
| Own notifications, mark as read | ✅ | ✅ | ✅ |
| Another user's notifications | ❌ (`404`) | ❌ | ❌ |
| Dashboard | customer view | staff view | admin view |
| My Performance (own statistics) | ❌ | ✅ | ✅ |

## Administration

| Action | Customer | Support staff | Admin |
|---|---|---|---|
| View teams | ❌ | ✅ (read only, for filters) | ✅ |
| Create/edit teams, members and leads | ❌ | ❌ | ✅ |
| View active categories | ✅ | ✅ | ✅ (plus inactive) |
| Create/edit/deactivate categories | ❌ | ❌ | ✅ |
| View SLA targets | ❌ | ✅ | ✅ |
| Edit SLA targets and escalation rules | ❌ | ❌ | ✅ |
| Run SLA maintenance | ❌ | ❌ | ✅ |
| Reports, staff activity, CSV export | ❌ | ❌ | ✅ |
| Audit logs | ❌ | ❌ | ✅ |
| Read settings | ✅ (needed for the reopen policy) | ✅ | ✅ |
| Change settings | ❌ | ❌ | ✅ |

## Frontend navigation per role

| Customer | Support staff | Administrator |
|---|---|---|
| Dashboard | Dashboard | Dashboard |
| My Tickets | Ticket Queue | All Tickets |
| Create Ticket | Assigned to Me | Categories |
| Notifications | Unassigned Tickets | Teams |
| Profile | Overdue Tickets | Users |
| | My Performance | SLA Settings |
| | Notifications | Reports |
| | Profile | Audit Logs |
| | | Settings |
| | | Notifications |
| | | Profile |

Opening another role's page in the browser redirects to your own dashboard, and the API refuses the underlying requests anyway.

## Endpoint summary

| Endpoint group | Customer | Staff | Admin |
|---|---|---|---|
| `/auth/*`, `/notifications/*`, `/dashboard`, `GET /settings`, `GET /categories` | ✅ | ✅ | ✅ |
| `GET/PATCH /tickets`, `/tickets/:id/messages`, `/tickets/:id/attachments`, `/attachments/:id/download`, `/tickets/:id/history` | 🔸 own | 🔸 scope | ✅ |
| `POST /tickets` | ✅ | ❌ | ✅ |
| `POST /tickets/:id/close` | 🔸 own | ✅ | ✅ |
| `POST /tickets/:id/status`, `/assign`, `/assignments`, `/status-history` | ❌ | 🔸 scope | ✅ |
| `GET /users/staff`, `GET /teams`, `GET /sla-rules`, `/reports/my-performance` | ❌ | ✅ | ✅ |
| `/users`, team and category changes, `PUT /sla-rules`, `/escalation-rules`, `/sla/maintenance`, `/reports/overview`, `/reports/export/*`, `/reports/staff-activity`, `/audit-logs`, `PUT /settings` | ❌ | ❌ | ✅ |
