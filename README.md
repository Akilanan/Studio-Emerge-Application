# Detailer Performance & Appraisal Tracker

[![CI](https://github.com/Akilanan/Studio-Emerge-Application/actions/workflows/ci.yml/badge.svg)](https://github.com/Akilanan/Studio-Emerge-Application/actions/workflows/ci.yml)

A web app that replaces the manual **STOP Meeting / Detailing** Excel workbook used to appraise detailers
(engineers who produce construction shop drawings). Reviewers log a shop-drawing evaluation in seconds; the
app auto-computes every band %, weighted score, and the 15-day → yearly rollup using a **versioned rubric**,
and surfaces each detailer's appraisal on a clean dashboard.

The scoring engine and configurable rubric are described in [`DOMAIN_SPEC.md`](DOMAIN_SPEC.md). Public demo records use synthetic people and project labels; no source workbook or employee-level timesheet exports are distributed in this portfolio copy.

---

## Architecture

A npm-workspaces monorepo:

```
packages/scoring     Pure, dependency-free scoring engine (TypeScript). 60 unit tests. Shared by API + web.
apps/api             NestJS + Prisma + PostgreSQL. Auth (JWT), server-side scoring, Excel export.
apps/web             React + Vite + Tailwind + TanStack Query + Recharts. Live-score preview uses the
                     same scoring engine client-side.
```

| Layer     | Stack |
|-----------|-------|
| Frontend  | React 18, TypeScript, Vite, Tailwind, TanStack Query, React Hook Form + Zod, Recharts |
| Backend   | NestJS 10, Prisma 6, PostgreSQL, Passport-JWT, class-validator, ExcelJS |
| Shared    | `@detailer/scoring` — the single source of truth for rubric bands, weights, and rollups |

## How it fits together

\`\`\`mermaid
flowchart LR
  Reviewer[Reviewer] --> Web[React web app]
  Web -->|live preview| Engine[Shared scoring engine]
  Web -->|authenticated requests| API[NestJS API]
  API --> Engine
  API --> DB[(PostgreSQL via Prisma)]
  DB --> Snapshots[Versioned rubrics and evaluation snapshots]
  API --> Export[Excel export]
\`\`\`

The scoring package is shared by the browser preview and server-side calculation path. The API persists raw inputs and rubric-version snapshots; scores are derived through the same engine so the UI and stored results follow one rule set.


**Design principle (the engine is sacred):** raw inputs are stored; every percentage is derived by the engine
from the **active rubric version**. Each evaluation snapshots the rubric version + weightages it was scored
with, so rubric changes never rewrite history.

---

## Quick start (Docker)

Requires Docker Desktop.

```bash
cp .env.example .env          # adjust secrets for production
docker compose up --build
```

- Web UI → http://localhost:8080
- API    → http://localhost:3000/api/v1
- Postgres → localhost:5432

On first boot the API runs migrations and seeds the database (metrics, the verified rubric `2026-v1`,
projects, employees, and sample evaluations).

**Login is by user ID + password.** Every person signs in with their own admin-generated user ID
(any format — no rule) and a password (minimum 8 characters). There is no PIN and no email/Gmail login.

On first boot only a single **bootstrap admin** is seeded so you can sign in and provision everyone else:

| User ID | Password | Access |
|---------|----------|--------|
| `admin` (default username) | Set `SEED_ADMIN_PASSWORD` before first seed | Everything + user/employee management |

> **There is no default bootstrap password.** The first seed fails unless `SEED_ADMIN_PASSWORD` is
> explicitly set to a unique value of at least 8 characters. Set it in your local `.env` or your
> hosting provider's secret manager; do not commit the real value. The seed never resets an existing
> password. After first sign-in, change it in-app from the avatar menu → *Change password*.
>
> Roles: **Admin** (full + user/employee management), **Senior** (edit the four areas), **Junior** (read-only).
> Permissions are enforced server-side (NestJS `RolesGuard` → 403) and reflected in the UI (hidden nav +
> disabled actions). The admin creates every other login from the in-app **Users** screen — pick a role,
> generate or type a user ID, set a password, and link the person to their employee record so their
> dashboard and live Time Clock work the moment they log in.
>
> **Locked out? (break-glass admin recovery)** Since there's no PIN/email recovery, a forgotten admin
> password is reset directly against the DB — without wiping data: from `apps/api`, run
> `npm run reset-admin -- <username> <newPassword>`. Note that re-running `npm run db:seed` will **not**
> reset an existing password (the seed only sets one when the account has none), and `npm run prisma:reset`
> wipes the whole database — use `reset-admin` instead.

> If port 5432/3000/8080 is taken, override `DB_PORT` / `API_PORT` / `WEB_PORT` in `.env`.

---

## Local development (without Docker)

You need Node ≥ 20 (tested on 22/25) and a PostgreSQL instance.

```bash
npm install

# 1) Point the API at your Postgres
cp apps/api/.env.example apps/api/.env       # edit DATABASE_URL

# 2) Build the shared engine, run migrations + seed
npm run build:scoring
npm run db:migrate -w @detailer/api          # prisma migrate dev
npm run db:seed -w @detailer/api

# 3) Run API and web (two terminals)
npm run dev:api      # http://localhost:3000
npm run dev:web      # http://localhost:5173  (proxies /api -> :3000)
```

Spin up a throwaway Postgres quickly:

```bash
docker run -d --name detailer-db -e POSTGRES_USER=detailer -e POSTGRES_PASSWORD=detailer \
  -e POSTGRES_DB=detailer -p 5432:5432 postgres:16-alpine
```

---

## Tests

```bash
npm test                 # scoring engine — 60 tests across every rubric band boundary + workbook fixtures
```

The scoring suite asserts every band edge (0, 1, 5, 6, 21; 0/2h/2h01m/8h/8h01m, …) and the verified
spreadsheet drawing/period/yearly values.

---

## Roles & permissions

Three roles. The four functional areas are **Log Evaluation**, **Timelines**, **Reports**, **Rubric**.

| Capability | Admin | Senior | Junior |
|---|:---:|:---:|:---:|
| Log Evaluation / Timelines / Reports / Rubric | view + edit | view + **edit** | **view only** |
| User management (create/edit/delete, set passwords) | ✅ | — | — |
| Employee / project management | ✅ | — | — |
| Dashboard, Employees, and everything else | ✅ | hidden | hidden |

- **Admin** sees and edits everything, plus manages users and employees/projects.
- **Senior** views and edits the four areas only.
- **Junior** views those four areas, with no editing anywhere (disabled save/create/delete; read-only forms).

Login is **user ID + password** (bcrypt-hashed), issuing a JWT. A global `JwtAuthGuard` protects every
route (`@Public()` opts out); a `RolesGuard` enforces `@Roles(...)` and returns **403** for disallowed
actions — the UI also hides nav and disables edit affordances a role can't use. There is **no PIN and no
email/Gmail login**; the admin provisions every login (user ID + password) from the in-app Users screen,
and anyone can change their own password from the avatar menu.

---

## API (v1) — selected endpoints

```
POST   /api/v1/auth/login                       { username, password } -> { token, user }
GET    /api/v1/auth/me
PATCH  /api/v1/auth/password                     { currentPassword, newPassword }  (self-service)
GET    /api/v1/employees?level=&active=
GET    /api/v1/employees/:id/appraisal?year=    full yearly/monthly/period rollup
GET    /api/v1/employees/:id/periods?year=
POST   /api/v1/periods                           { employeeId, year, periodIndex }  (auto labels/dates)
GET    /api/v1/periods/:id
POST   /api/v1/periods/:id/evaluations           creates a drawing + KRA line items; server scores it
PATCH  /api/v1/evaluations/:id
DELETE /api/v1/evaluations/:id                    (soft delete)
POST   /api/v1/periods/:id/secondary             RFI Prep (Junior) / Error Discussion (Senior)
POST   /api/v1/score/preview                      stateless live-score calculator
GET    /api/v1/rubric/active
POST   /api/v1/rubric/versions                    clone-and-edit -> new version (Admin)
PATCH  /api/v1/rubric/versions/:id/activate        (Admin)
GET    /api/v1/reports/yearly?year=
GET    /api/v1/exports/employee/:id.xlsx?year=    regenerate the workbook
```

---

## Team Operations Platform (v2 modules)

Beyond appraisals, the app now covers broader team operations. Access is **role-scoped**: a
**Junior (Team Member)** sees only their own data; **Senior (Manager)** and **Admin** see the team;
**salary/employment data is Admin-only**. The `Employee.reportingManager` link + `employmentStatus`
back these workflows.

| Module | Endpoints | Who |
|---|---|---|
| **Leave & Permission** | `GET/POST /leave`, `PATCH /leave/:id`, `/leave/:id/cancel`, `/leave/:id/decision`, `GET /leave/balance` | File own; managers approve |
| **Feedback & sign-off** | `GET/POST /feedback`, `GET /feedback/:id`, `PATCH /feedback/:id` (edit), `/response`, `/sign` | Manager records; employee responds; **two-party sign-off**; append-only audit (`FeedbackEvent`) |
| **Employment & salary** | `GET /employment/events`, `/employment/summary`, `POST /employment/events`, `DELETE …/:id` | **Admin only** |
| **Project stages + variance** | `GET/POST /stages`, `PATCH/DELETE /stages/:id`, `GET /stages/variance` | View all; managers set estimates. Timesheet entries link a `stageId` → actual-vs-estimate |
| **Sales pipeline** | `GET/POST /sales`, `PATCH/DELETE /sales/:id`, `GET /sales/summary` | Admin + Senior (delete Admin-only) |

**Leave policy (configurable in `leave.module.ts`, assumed defaults):** 18 annual days granted up
front; 2 permissions/month (24/yr) at ≤2h each; no carry-over (resets each fiscal year); half-days
allowed. **Security hardening:** timeline entries are owner/manager-only to edit; reports/exports are
role-scoped; login is rate-limited against password brute-force.

---

## Scoring model (summary)

Full detail with the verified band tables is in [`DOMAIN_SPEC.md`](DOMAIN_SPEC.md).

- **Per shop drawing:** `score = Σ(bandPercent × weightage)`.
  - Junior KRAs (Σ 0.90): QC1 .55, QC2 .20, Presentation .05, Timeline .10.
  - Senior KRAs (Σ 1.00): External Error .45, RFI-Not-Captured .45, Timeline .10.
- **Timeline** = `max(0, detailing − estimate)` minutes, banded 0 / ≤2h / ≤4h / ≤6h / ≤8h / >8h.
- **Rollup:** drawings → period average → **yearly = mean(period averages)** (matches the workbook, which
  averages period values directly).
- **Yearly total** (data-driven per role, faithful to the sheet):
  - Junior `= yearlyShop + 0.10 × yearlyRFI` → out of **100%**.
  - Senior `= 0.80 × yearlyShop + 0.10 × yearlyErrorDiscussion` → out of **90%**.

> The Junior-100% / Senior-90% asymmetry is preserved from the source sheet but stored as a per-role
> `RoleScoreFormula` row, so the business owner can correct it without code changes.

---

## Project layout

```
packages/scoring/src/
  rubric.ts      DEFAULT_RUBRIC (bands/weights/formulas) — verified from the workbook
  engine.ts      bandPercent, computeDrawingScore, rollupPeriod, computeAppraisal
  engine.test.ts 60 tests
apps/api/
  prisma/schema.prisma   versioned rubric + transactional tables (soft-delete, audit stamps)
  prisma/seed.ts         metrics, rubric, projects, employees, sample data (uses the engine)
  src/scoring/           DB↔engine bridge + /score/preview
  src/{auth,employees,projects,periods,rubric,reports}/
apps/web/src/
  pages/                 Login, Dashboard, Employees, EmployeeAppraisal, LogEvaluation, Rubric, Reports
  components/            ScoreGauge, ScorePill, LevelBadge, KraBreakdownTable, PeriodAccordion, …
```

---

## Notes & extensibility

- New detailer levels / metrics / secondary tracks are **data rows** (`metrics`, `role_kra_weights`,
  `role_score_formulas`), not code changes — the engine iterates the rubric.
- Rubric changes create a **new version**; deletions are soft (`deletedAt`).
- A source-workbook copy/paste formula bug (a Senior `External Error` cell referencing the next row) is
  **not** reproduced — the engine scores each metric against its own value. See `DOMAIN_SPEC.md` §3.
