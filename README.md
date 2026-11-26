# Mynages B2B Web App — Interactive Prototype (Phase 2)

**Live demo:** https://darshan-gtt.github.io/mynages-b2b/ (deployed automatically by GitHub Actions on every push to `main`)

Demo-ready frontend prototype of the company web app (PRD v2.1 §11.1, §11.4, §17.2, Appendix A.3).
Sample company: **Acme Engineering Pvt Ltd** — Pune HQ, Chakan Plant, Mumbai Sales Office, Bengaluru R&D Centre; 47 assets, 14 users.
No backend: all data lives in the browser (localStorage) and survives refresh, sign-out and sign-in.

## Run locally

```bash
cd prototypes/b2b
npm install
npm run dev                         # http://localhost:5102
# or
npm run build && npm run preview    # http://localhost:5102
```

## Demo cheat-sheet

- **OTP for every sign-in: `123456`.** The login page lists demo accounts — click one to fill the email.
- **Demo controls** (button in the sidebar footer, or on phones bottom-left): switch user instantly, run the reminder engine, reset to the sample company, or **start as a brand-new company** (Owner onboarding with empty states).

| Show this | How |
|---|---|
| Asset 360° | Assets → any row, e.g. Toyota Innova Crysta (`/assets/a_car1`) |
| Add asset → 360° | Add → Asset → Vehicles → Car → fill → lands on its 360° page |
| From 360° | Quick actions: document, reminder, task, log service, expense, coverage, calibrate, map contact, change status, transfer, assign, check-out, request, print QR, one-page PDF |
| Two-level approval | Sign in as **Amit Sharma** → Requests → Approval inbox → approve REQ-0002 → sign in as **Meera Joshi** → approve → caliper moves to Bengaluru |
| Employee view | **Sneha Patil** → acknowledge laptop custody, raise a request; other assets are blocked |
| Branch scope | **Pooja Nair** (Chakan only), **Anil Deshmukh** (Mumbai, view-only), **Rohit Verma** (IT department) |
| Branding | Settings → Branding & appearance → logo, colours, font → live preview → Publish. Login page, sidebar, buttons, PDFs and labels all change |
| Depreciation | Finance → Run depreciation & post → post current month → ledger, mismatch, reports |
| Physical audit | QR / Barcode & Audit → Audit sessions → “Annual verification — Pune HQ” → scan `IT-0001`, `IT-0002`… → complete → reconcile |
| Field designer | Settings → Categories → Vehicles → Car → Add field → the Add Asset form shows it immediately |
| QR labels | Label printing → select assets → print. The QR is real and opens the asset page when scanned |
| CSV import | Reports → Import → download template → upload |

## Coverage of the PRD sitemap (§17.2)

| Area | Status |
|---|---|
| Login (tenant-branded, email/mobile OTP, Google/Apple simulated, account recovery) | Done |
| First-run onboarding (modules by industry, first branch, branding with live preview) | Done |
| Dashboard (HQ branch-wise / branch / employee views, KPIs that filter lists, charts) | Done |
| Assets: list with filters, sort, pagination, bulk status / tag / transfer / labels / archive; category grid; Add asset (category → subcategory → dynamic form, duplicate guard); item master; archived + restore + permanent delete | Done |
| **Asset 360°** — sticky summary header, alerts strip, quick-action bar, section chips, dashboard / table layout toggle, collapsible sections (remembered), inline edit (tags, notes), key details, coverage + history + renew, due & reminders (mark renewed, snooze, cancel), tasks (done/reopen), documents (versions, share link), service & schedules, calibration, contacts (call / WhatsApp), cost & value with chart, custody & transfers, location & scans, depreciation Books / IT, approvals, related assets, timeline; one-page PDF | Done |
| Documents (all, shared links, version history; expiry reminders) | Done |
| Renewals & Reminders (open / due 30 days / overdue / completed / subscriptions; recurring series; reminder presets; who gets reminded; suppression on complete/cancel) | Done — Calendar is P1 |
| Tasks (my / all / notifications; recurrence; overdue) | Done — checklist is P1 |
| Contacts with asset mapping and purpose | Done |
| Organisation & Users (branches, locations, departments, cost centres, users with role + scope, roles & permission matrix, client organisations) | Done — external collaborators P1 |
| Asset Custody (assignments, check-out/in, transfers intra/inter-unit, history, acknowledgements) | Done — onboarding/offboarding P1, reservations P2 |
| Requests & Approvals (inbox, my requests, all, multi-level workflows by type and value; effects applied on approval) | Done |
| Maintenance (schedules by date/meter, service & repair log, calibration register, downtime & cost) | Done — work orders, checklists P1; fault reports, book a provider P2 |
| Warranties & AMC, Insurance (views over coverage; renew; history) | Done — claims & claim pack P1 |
| QR / Barcode labels & audit (label printing, scan, scan log, audit sessions, reconciliation) | Done |
| Compliance register (licences & inspections with renewals and certificates) | Done — staff certifications P1 |
| Depreciation & Finance (book value & schedule, run & post with accounts amounts, ledger, additions, periods & lock, settings, IT blocks, TCO) | Done — GL codes, capitalisation threshold P2 |
| Vendors & purchase records | Done — vendor ratings, requisition → PO → GRN P2 |
| Reports: 22 audit reports (RPT-11 – RPT-32), pre-built, audit-ready exports, CSV import | Done — scheduled reports, calendar sync, API & webhooks P1/P2 |
| Settings: profile, workspace, branding (draft / publish / restore / reset, WCAG contrast check), security, categories & field designer, statuses & approvals, reminder presets, templates & country pack, modules on/off, notifications, financial year | Done |
| Account & Audit: audit log, privacy & data, plan & usage, help & feedback | Done |
| Software Licences (P1), Patch Management (P2) | Not built — P1/P2 per PRD |

## Intentionally simulated

OTP, Google/Apple sign-in, email/WhatsApp delivery, file storage (only name and size are kept; Download gives a placeholder file), payment of plans (assigned by contract), the reminder engine (runs at sign-in and from Demo controls), camera scanning (use a USB scanner or type the code; phone cameras can scan the printed QR).

## Assumptions to confirm (not fixed in the PRD)

1. Demo depreciation: Books SLM/WDV rates per subcategory and IT block rates are sample values (PRD keeps Schedule II tables for the build).
2. If no approval workflow matches a request, it goes to Admin for a single-level approval.
3. Request approvers cannot approve their own requests (except the Owner).
4. Transfers within a branch apply immediately; transfers between branches need approval when a transfer workflow exists.
5. Service-log costs are added to the asset’s lifecycle expenses automatically.
6. Business plan name and limits (Business Growth, 150 users, 10 branches) are placeholders — B2B plans are assigned by contract.

## Structure

```
src/
  lib/          types (PRD Appendix A), store (localStorage), session & permissions, actions (all business rules),
                compute (alerts, states), depreciation (Books + IT), branding (tokens → CSS variables)
  data/         masters (roles, statuses, presets, categories + field definitions, IT blocks), seed (sample + empty company), reports (22 audit reports)
  components/   ui (DataTable, EntityForm, Modal/Drawer, Charts, QR…), editors (shared add/edit drawers used by every page and 360°),
                layout (shell, sidebar, search, notifications, demo panel), CrudTab, common badges
  pages/        one file per module; assets/ holds list, Asset 360° and the one-page PDF
  styles/       tokens (brand + dark mode), base, components, app shell, pages
```
