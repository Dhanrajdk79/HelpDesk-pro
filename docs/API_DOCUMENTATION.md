# HelpDesk Pro API documentation

Base URL (local): `http://localhost:3000/api`. Every path below starts with `/api`.

A ready-made Postman collection with automated checks is in [`postman/`](../postman). Import `HelpDesk-Pro.postman_collection.json` and `HelpDesk-Pro.postman_environment.json`, then run the folders in order.

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON in and out (`Content-Type: application/json`), except uploads (`multipart/form-data`) and CSV exports |
| Authentication | `Authorization: Bearer <accessToken>` from `POST /auth/login` or `/auth/register`. Tokens are HS256 JWTs that expire after `JWT_EXPIRES_IN` (default 1 hour) |
| Public endpoints | Only `GET /health`, `POST /auth/register`, `POST /auth/login` and `POST /sla/maintenance/cron` (token header) |
| Roles | `CUSTOMER`, `SUPPORT_STAFF`, `ADMIN`. Each endpoint lists who may call it. Any other role gets `403` |
| Ticket scope | Customers: their own tickets. Staff: tickets assigned to them, tickets of their teams, and tickets with no team. Admins: all. A ticket outside your scope returns `404` (its existence is not revealed) |
| IDs | UUIDs. A malformed ID returns `400` |
| Validation | Unknown fields are rejected with `400`. Strings are trimmed. Emails are lower-cased |
| Pagination | `page` (default 1) and `pageSize` (default 20, max 100). Response: `{ "data": [...], "meta": { "page", "pageSize", "total", "totalPages" } }` |
| Dates | ISO 8601 in UTC, for example `2026-12-21T09:42:52.763Z`. Date filters accept `YYYY-MM-DD`; `to` dates include the whole day |
| Rate limit | `register`, `login` and `PATCH /auth/password`: `AUTH_RATE_LIMIT` requests per minute per IP (default 10), then `429` |

### Error format

Every error has the same shape:

```json
{
  "statusCode": 400,
  "error": "BAD_REQUEST",
  "message": ["Choose a category", "Subject must be at least 5 characters"],
  "path": "/api/tickets",
  "timestamp": "2026-12-21T09:42:52.825Z"
}
```

| Code | Meaning |
|---|---|
| 400 | Invalid input, or a business rule refused the action (for example an invalid status change) |
| 401 | Missing, invalid or expired token, a deactivated account, or wrong login details (`"Invalid email or password"`, same message for unknown emails) |
| 403 | Your role may not do this |
| 404 | Not found, or outside your scope |
| 409 | Conflict: duplicate email or name, duplicate ticket within 60 seconds, the ticket changed since you loaded it (optimistic locking), or it was already claimed |
| 413 | File larger than 5 MB |
| 415 | File type not allowed, or its content does not match its extension |
| 429 | Too many attempts. Wait a minute |
| 500 | Unexpected error (details are logged on the server, never returned) |

---

## Health

### `GET /health` (public)

```json
{ "status": "ok", "database": "up", "time": "2026-12-21T09:42:47.573Z" }
```

## Authentication

| Method and path | Who | Description |
|---|---|---|
| `POST /auth/register` | public | Create a **customer** account. Body: `name` (2–80), `email`, `password`, optional `phone`. A `role` field is refused. Returns `201` with `{ accessToken, user }`. Duplicate email: `409` |
| `POST /auth/login` | public | Body: `email`, `password`. Returns `200` with `{ accessToken, user }` |
| `POST /auth/logout` | any | Returns `{ "message": "Logged out" }`. JWTs are stateless: the client deletes its token. A token stays valid until it expires (1 hour by default), unless the account is deactivated |
| `GET /auth/me` | any | The signed-in user |
| `PATCH /auth/profile` | any | Body: `name`, `phone`. Role and email cannot be changed here |
| `PATCH /auth/password` | any | Body: `currentPassword`, `newPassword`. Returns `{ message, accessToken }` |

Password rule: 8–72 characters with at least one letter and one number.

Login response (token shortened):

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "c250b2fc-cd1b-48d3-89d1-d2799a617ce4",
    "name": "Rahul Verma",
    "email": "rahul.verma@example.test",
    "phone": "+1 555 0201",
    "role": "CUSTOMER",
    "isActive": true,
    "lastLoginAt": "2026-12-21T09:42:52.469Z",
    "createdAt": "2026-09-20T14:00:16.374Z",
    "updatedAt": "2026-12-21T09:42:52.472Z",
    "memberships": []
  }
}
```

The password hash is never part of any response.

## Tickets

| Method and path | Who | Description |
|---|---|---|
| `GET /tickets` | all (scoped) | List with filters, search, sort and pagination (see below) |
| `POST /tickets` | customer, admin | Create. JSON or `multipart/form-data` with up to 5 `files` |
| `GET /tickets/:id` | all (scoped) | One ticket |
| `PATCH /tickets/:id` | all (scoped, rules below) | Edit fields |
| `POST /tickets/:id/status` | staff, admin | Change status |
| `POST /tickets/:id/reopen` | customer (own), staff, admin | Reopen a resolved ticket. Body: `reason` (5–2000) |
| `POST /tickets/:id/close` | customer (own), staff, admin | Close a resolved ticket |
| `GET /tickets/:id/history` | all (scoped) | Timeline of events. Customers do not see internal events |
| `GET /tickets/:id/status-history` | staff, admin | Status changes with who and when |

### Create: `POST /tickets`

| Field | Rules |
|---|---|
| `categoryId` | UUID of an **active** category |
| `subject` | 5–150 characters |
| `description` | 10–5000 characters |
| `priority` | `LOW`, `MEDIUM`, `HIGH` or `URGENT` |
| `customerId` | Admin only, required for admins: the customer the ticket is for |
| `files` | Optional, multipart only. Up to 5 files, PDF/JPG/JPEG/PNG, 5 MB each |

What the server does: generates the reference `TKT-YYYY-NNNNNN` atomically (safe under concurrent requests), routes the ticket to the category's default team, sets the first-response and resolution due dates from the SLA rule of its priority, stores the files, records history, and notifies the team (or admins when there is no team). The same customer sending the same subject again within 60 seconds gets `409`. Support staff cannot create tickets (`403`).

Response `201` (customer view):

```json
{
  "id": "f1c5d5f8-781f-46de-b204-fa82abf29dd9",
  "reference": "TKT-2026-000027",
  "subject": "Cannot download my invoice",
  "description": "The download button on the billing page does nothing.",
  "priority": "MEDIUM",
  "status": "OPEN",
  "category": { "id": "f674f4ef-…", "name": "Account & Login" },
  "team": { "id": "b47181e1-…", "name": "Account Support" },
  "createdAt": "2026-12-21T09:42:52.763Z",
  "updatedAt": "2026-12-21T09:42:52.772Z",
  "resolvedAt": null,
  "closedAt": null,
  "resolutionSummary": null,
  "reopenCount": 0,
  "assignedTo": null
}
```

Staff and admins get more fields: `customer` (id, name, email, phone), `assignedTo` with id and email, `dueAt`, `firstResponseDueAt`, `firstResponseAt`, `manualDueDate`, `messageCount`, `attachmentCount`, and `sla`:

```json
"sla": {
  "slaStatus": "AT_RISK",
  "isOverdue": false,
  "isApproaching": true,
  "firstResponseBreached": false,
  "resolutionBreached": false,
  "minutesToDue": 95
}
```

`slaStatus` is `ON_TRACK`, `AT_RISK` (past the warning percentage of the allowed time), `OVERDUE`, `MET` (resolved in time), `BREACHED` (resolved late) or `NONE`.

### List: `GET /tickets`

| Query | Description |
|---|---|
| `search` | Reference or subject (case-insensitive); staff and admins can also search by customer name |
| `status`, `priority` | One value or a comma-separated list, e.g. `status=OPEN,IN_PROGRESS` |
| `categoryId`, `teamId`, `customerId` | UUID filters (`teamId`, `customerId`: staff and admin) |
| `assignedTo` | `me`, `unassigned` or a staff UUID |
| `overdue` | `true`: active tickets past their due date |
| `dueFrom`, `dueTo`, `createdFrom`, `createdTo` | Date ranges |
| `sortBy` | `createdAt`, `updatedAt`, `dueAt`, `priority`, `status`, `reference`, `subject` |
| `sortOrder` | `asc` or `desc` |
| `page`, `pageSize` | Pagination |

### Update: `PATCH /tickets/:id`

| Field | Customer (own) | Staff (scoped) | Admin |
|---|---|---|---|
| `subject`, `description` | Only while OPEN with no staff reply yet, and if the setting allows it | No | Yes |
| `priority` | No (set only at creation) | Yes (due dates recalculated) | Yes |
| `categoryId` | No | Yes | Yes |
| `dueAt` | No | Yes (manual due date; `null` returns to the SLA target) | Yes |
| `expectedUpdatedAt` | Optional optimistic lock: the `updatedAt` you loaded. If the ticket changed since, `409` | | |

### Status: `POST /tickets/:id/status`

Body: `status` (one of `IN_PROGRESS`, `WAITING_FOR_CUSTOMER`, `RESOLVED`, `CLOSED`), optional `note`, `resolutionSummary` (required for `RESOLVED`, 10–5000), optional `expectedUpdatedAt`.

Allowed transitions:

| From | To |
|---|---|
| OPEN | ASSIGNED (via assign), CLOSED (admin, with note) |
| ASSIGNED | IN_PROGRESS, OPEN (via unassign), CLOSED (admin, with note) |
| IN_PROGRESS | WAITING_FOR_CUSTOMER, RESOLVED, OPEN (via unassign) |
| WAITING_FOR_CUSTOMER | IN_PROGRESS (also automatic when the customer replies), RESOLVED, OPEN (via unassign) |
| RESOLVED | IN_PROGRESS (via reopen), CLOSED (customer close, admin, or auto-close) |
| CLOSED | none (final) |

`IN_PROGRESS` needs an assignee. Resolving adds a public "Resolution:" message for the customer. Anything else returns `400`.

### Reopen and close

- Customers may reopen their own RESOLVED ticket within `reopenWindowDays` (default 7) of resolution, at most `maxReopens` times (default 3), if `customerReopenAllowed` is on. Staff and admins may always reopen. The ticket returns to IN_PROGRESS (or OPEN if the assignee is inactive) with new due dates, and the reason is added as a public message.
- Customers close their own RESOLVED ticket with `POST /tickets/:id/close`. RESOLVED tickets also auto-close after `autoCloseDays` (default 5) when maintenance runs.

## Assignment

| Method and path | Who | Description |
|---|---|---|
| `POST /tickets/:id/assign` | staff, admin | Body: `assigneeId` (UUID or `null` to unassign), optional `teamId`, `reason` (required when reassigning). Returns the updated ticket (`200`) |
| `GET /tickets/:id/assignments` | staff, admin | Assignment history (from, to, by, reason, when) |

Rules: any staff member may **claim** an unassigned ticket in their scope (`assigneeId` = own id). Team leads may assign tickets of their team to members of that team. Admins may assign to any active staff or admin who is a member of the target team, which also moves the ticket to that team. The assignee must be active and not a customer. A second claim of a ticket that was claimed meanwhile gets `409`. Every assignment writes history, events and notifications.

## Conversation

| Method and path | Who | Description |
|---|---|---|
| `GET /tickets/:id/messages` | all (scoped) | Messages, oldest first, with their attachments. Customers receive `PUBLIC_REPLY` messages only, and never internal attachments |
| `POST /tickets/:id/messages` | all (scoped) | Body: `body` (1–5000), `type` (`PUBLIC_REPLY` default, or `INTERNAL_NOTE`). Multipart with `files` is also accepted |

- Customers posting `INTERNAL_NOTE` get `403`.
- Public replies on CLOSED tickets are refused (`400`); reopen first.
- The first public staff reply sets `firstResponseAt` (internal notes do not).
- A customer reply on WAITING_FOR_CUSTOMER moves the ticket back to IN_PROGRESS.
- Note text never appears in notifications or in the customer-visible history.

## Attachments

| Method and path | Who | Description |
|---|---|---|
| `GET /tickets/:id/attachments` | all (scoped) | Files of the ticket (customers: non-internal only) |
| `POST /tickets/:id/attachments` | all (scoped) | Multipart `files` (1–5). Staff may add `isInternal=true` for a staff-only file |
| `GET /attachments/:id/download` | all (scoped) | Streams the file with the token. Internal files return `404` to customers |

Checks done on the server: extension (`.pdf .jpg .jpeg .png`), declared MIME type, the file's first bytes (PDF `%PDF`, PNG and JPEG signatures), size (5 MB), count (5), and the file name (folders stripped, unsafe characters removed). Files are stored under a random UUID name outside any public folder. Downloads send `Content-Disposition` with the original name, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox` and `Cache-Control: no-store`. There is no public URL for any file.

## Notifications

| Method and path | Who | Description |
|---|---|---|
| `GET /notifications` | any (own) | Paginated, newest first. `unread=true` for unread only |
| `GET /notifications/unread-count` | any | `{ "count": 3 }` |
| `PATCH /notifications/:id/read` | any (own) | Mark one as read (another user's notification: `404`) |
| `PATCH /notifications/read-all` | any | `{ "updated": 5 }` |

Types: `TICKET_CREATED`, `TICKET_ASSIGNED`, `TICKET_REASSIGNED`, `STAFF_REPLIED`, `CUSTOMER_REPLIED`, `PRIORITY_CHANGED`, `STATUS_CHANGED`, `TICKET_RESOLVED`, `TICKET_REOPENED`, `SLA_WARNING`, `TICKET_OVERDUE`, `ESCALATION`, `INTERNAL_NOTE_ADDED` (staff only, without the note text). The person who made a change is not notified of it.

## Dashboard

`GET /dashboard` (any role) returns the dashboard of the caller's role: customer counts and recent tickets; staff workload, unassigned queue, at-risk and overdue lists; admin cards, status and priority breakdowns, staff workload, recent and overdue tickets. Loading a staff or admin dashboard also triggers SLA maintenance (at most once a minute).

## Users (admin)

| Method and path | Who | Description |
|---|---|---|
| `GET /users` | admin | Paginated. Filters: `search`, `role`, `isActive`, `teamId` |
| `GET /users/staff` | staff, admin | Active staff for assignment pickers. `teamId`, `includeAdmins=false` |
| `GET /users/:id` | admin | One user |
| `POST /users` | admin | `name`, `email`, `password`, `role`, optional `phone`, `teamIds`, `leadTeamIds` |
| `PATCH /users/:id` | admin | Same fields except password. Admins cannot change their own role; the last active admin cannot be demoted |
| `PATCH /users/:id/status` | admin | `{ "isActive": false }`. Not for yourself or the last active admin. Deactivated staff's active tickets become unassigned |
| `PATCH /users/:id/password` | admin | `{ "password": "…" }` |

## Teams and categories

| Method and path | Who | Description |
|---|---|---|
| `GET /teams` | staff, admin | Teams with members. Admin: `includeInactive=true` |
| `GET /teams/:id` | admin | One team |
| `POST /teams`, `PATCH /teams/:id` | admin | `name` (unique), `description`, `isActive` |
| `POST /teams/:id/members` | admin | `userId`, `isLead`. Adds, or updates the lead flag. Customers are refused |
| `DELETE /teams/:id/members/:userId` | admin | Remove a member |
| `GET /categories` | any | Active categories. Admin: `includeInactive=true` |
| `POST /categories`, `PATCH /categories/:id` | admin | `name` (unique), `description`, `defaultTeamId` (or `null`), `isActive` |

## SLA and escalation

| Method and path | Who | Description |
|---|---|---|
| `GET /sla-rules` | staff, admin | Targets per priority |
| `PUT /sla-rules` | admin | `{ "rules": [{ "priority", "firstResponseMinutes", "resolutionMinutes", "warningPercent" }] }`. Minutes ≥ 5, first response ≤ resolution, warning 10–99 |
| `GET /escalation-rules` | admin | All rules |
| `POST /escalation-rules`, `PATCH /escalation-rules/:id` | admin | `name`, `description`, `condition` (`UNASSIGNED_FOR`, `NO_FIRST_RESPONSE`, `OVERDUE_BY`), `priority` (or `null` for any), `thresholdMinutes`, `action` (`NOTIFY_ADMINS`, `NOTIFY_TEAM_LEADS`, `RAISE_PRIORITY`), `isActive` |
| `POST /sla/maintenance` | admin | Run maintenance now. Returns `{ autoClosed, warningsSent, overdueAlerts, escalations }` |
| `POST /sla/maintenance/cron` | header `X-Maintenance-Token` | Same, for an external scheduler. Disabled unless `MAINTENANCE_TOKEN` (16+ characters) is set; a wrong token gets `401` |

Default targets (editable):

| Priority | First response | Resolution | Warning at |
|---|---|---|---|
| Urgent | 1 hour | 8 hours | 75% |
| High | 4 hours | 24 hours | 75% |
| Medium | 12 hours | 48 hours | 75% |
| Low | 24 hours | 72 hours | 75% |

Maintenance does: auto-close resolved tickets after `autoCloseDays`, send one SLA warning per ticket when the warning percentage is reached, send one overdue alert per ticket, and apply each active escalation rule at most once per ticket. Due dates are calendar time (24/7).

## Reports

| Method and path | Who | Description |
|---|---|---|
| `GET /reports/overview` | admin | Summary, breakdowns, staff table and monthly trend |
| `GET /reports/staff-activity` | admin | Paginated staff actions. `staffId`, `from`, `to` |
| `GET /reports/my-performance` | staff, admin | The caller's own statistics |
| `GET /reports/export/:type` | admin | CSV download. `type`: `summary`, `tickets`, `status`, `priority`, `category`, `team`, `staff`, `monthly`. UTF-8 with BOM so Excel opens it correctly |

Filters for overview and export: `from`, `to` (ticket creation date), `teamId`, `staffId`, `categoryId`, `status`, `priority` (lists allowed).

### Report formulas

All values come from live database queries over the tickets that match the filters.

| Report | Formula |
|---|---|
| Total tickets | count of tickets |
| Open tickets | count with status OPEN, ASSIGNED, IN_PROGRESS or WAITING_FOR_CUSTOMER |
| Resolved tickets | count with status RESOLVED or CLOSED |
| By status / priority / category / team | count grouped by that field (no team shown as "No team") |
| Average first response time | mean of `firstResponseAt − createdAt` in minutes, over tickets with a first response. `sampleSize` = that number of tickets |
| Average resolution time | mean of `resolvedAt − createdAt` in minutes, over tickets with `resolvedAt`. `sampleSize` = that number |
| Overdue tickets | active tickets with `dueAt < now` |
| SLA breached tickets | resolved tickets with `resolvedAt > dueAt`, plus active tickets with `dueAt < now` |
| First response breached | tickets answered after `firstResponseDueAt`, plus unanswered active tickets past it |
| SLA compliance % | resolved tickets with `resolvedAt ≤ dueAt` ÷ resolved tickets that have a `dueAt`, × 100, one decimal |
| Staff performance | per staff member: tickets currently assigned (any status), resolved, average first response and resolution, % resolved within SLA |
| Monthly trend | tickets created per month (by `createdAt`) and resolved per month (by `resolvedAt`); empty months are filled with 0 |
| My performance | the same measures for the caller's assigned tickets, plus replies and notes written, and resolved per month for 6 months |

When a sample size is 0 the value is `null` and the UI shows "Not enough data" instead of 0.

## Audit logs and settings

| Method and path | Who | Description |
|---|---|---|
| `GET /audit-logs` | admin | Paginated, newest first. Filters: `entityType`, `actorId`, `action` (contains), `from`, `to`. Entries cannot be changed or deleted through the API |
| `GET /settings` | any | Portal settings (used by the UI to apply the reopen policy) |
| `PUT /settings` | admin | Any of `companyName`, `supportEmail`, `customerReopenAllowed`, `reopenWindowDays` (0–90), `maxReopens` (0–20), `autoCloseDays` (0–90, 0 = off), `customerCanEditOpenTicket` |

Audited actions: `USER_REGISTERED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `PASSWORD_CHANGED`, `USER_CREATED`, `USER_UPDATED`, `USER_ROLE_CHANGED`, `USER_ACTIVATED`, `USER_DEACTIVATED`, `USER_PASSWORD_RESET`, `TEAM_CREATED`, `TEAM_UPDATED`, `TEAM_ACTIVATED`, `TEAM_DEACTIVATED`, `TEAM_MEMBER_ADDED`, `TEAM_MEMBER_REMOVED`, `CATEGORY_CREATED`, `CATEGORY_UPDATED`, `CATEGORY_DEACTIVATED`, `SLA_RULES_UPDATED`, `ESCALATION_RULE_CREATED`, `ESCALATION_RULE_UPDATED`, `SETTINGS_UPDATED`. Ticket actions (assignments, status changes, escalations, auto-close) are recorded in each ticket's own history instead.
