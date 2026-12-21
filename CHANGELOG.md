# Changelog

## 1.0.0 (2026-12-21)

First complete release for Dynamite Webtech internship Project 07.

### Added
- Phase 1 requirements and planning (business rules BR-01 to BR-30, lifecycle, SLA design).
- PostgreSQL schema with 17 tables, initial migration and fictional seed data (7 users, 24 tickets).
- NestJS API: authentication with JWT and bcrypt, users, teams, categories, tickets with atomic `TKT-YYYY-NNNNNN` references, assignment with history, status workflow, conversation with internal notes, private attachments with content checks, in-app notifications, SLA targets and escalation rules, reports with CSV export, audit logs and settings.
- React web app with separate navigation and dashboards for customers, support staff and administrators, responsive down to phone width.
- Tests: 23 unit tests, 70 API end-to-end tests, Postman collection with 97 assertions, browser workflow test.
- One-command setup (`npm run setup`) and start (`npm run dev`) for Windows, macOS and Linux.
- Documentation: API, database, testing report, role-permission matrix, deployment guide (free plans), walkthrough script.
- Free deployment configuration: `render.yaml`, `frontend/vercel.json`, optional GitHub Actions SLA schedule.
