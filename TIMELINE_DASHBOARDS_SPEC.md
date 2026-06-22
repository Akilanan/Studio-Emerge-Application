# Timeline Dashboards — Build Spec

> Add **two new dashboards** to this app (the Detailer Appraisal Tracker monorepo):
> one for the **Architecture** team and one for the **Detailing** team. They visualise the
> 2026 daily time‑tracking timelines that were previously kept in Excel. Build the **full set**
> of views. You choose how to wire the data in (static JSON import in `apps/web`, or seed it into
> Postgres via `apps/api` + new endpoints) — pick whatever fits the existing codebase best and is
> clean. The raw, parsed data is already provided as JSON so you do **not** need to read any `.xlsx`.

---

## 1. Data files (already generated — use these, do not parse Excel)

All under `./data/` in the repo root:

| File | Contents |
|------|----------|
| `data/architecture_timeline.json` | 1,572 time‑entry records for the Architecture team |
| `data/detailing_timeline.json`    | 1,855 time‑entry records for the Detailing team |
| `data/reference.json`             | Dropdown/enum reference lists (teams, projects, clients, stages, levels, work types) for both |
| `data/summary_stats.json`         | Pre‑aggregated hour totals by every dimension — useful for sanity‑checking your charts |

Each timeline record is one logged work block. **`hours` is the decimal duration** (already computed
from the Excel "Diff. in Time" column). Sum `hours` for any total. Records span **Jan 2 → Jun 11 2026**.

### Architecture record schema (`architecture_timeline.json`)
```json
{
  "month": "January",            // sheet/month name
  "date": "2026-01-02",          // ISO date
  "name": "Nithya Sri",          // team member
  "time_in": "09:30",            // HH:MM (may be null)
  "time_out": "13:00",           // HH:MM (may be null)
  "project_type": "Architecture",// Architecture | Interiors | Master Plan | Detailing | null
  "projects": "RNH",             // project code, may be null
  "stages": "CD",                // CO | SD | DD | CD | CA | null
  "rev": "R0",                   // R0..R4 | null
  "type_of_work": "2D",          // 2D | 3D | null
  "desc_of_work": "Interior",    // work category (see reference.json)
  "notes": "Third Floor Interior Detail Guest Bedroom", // free text, may be null
  "hours": 3.5                   // decimal hours
}
```

### Detailing record schema (`detailing_timeline.json`)
```json
{
  "month": "January",
  "date": "2026-01-02",
  "name": "Tinesh",
  "time_in": "08:35",
  "time_out": "12:45",
  "client": "EOC",               // LCI | EOC | CM | Brandon | MATT | OC | Arthur | ... (see reference.json)
  "project_type": "-",           // 2D | BIM | Checklist | Estimation | Rebar Estimation | Rebar Detailing | "-"
  "projects": "-",               // project name, "-" when not project work
  "building_no": "-",            // BLDG 1..8 / A..F / "-"
  "rev": "-",                    // R0..R15 / "-"
  "level": "-",                  // Basement | Level - 1..10 | Roof | "-"
  "desc_of_work": "Office Work", // work category (see reference.json)
  "note": "PSS Meeting",         // free text, may be null
  "hours": 4.167
}
```
> **Data convention:** in Detailing, `"-"` means "not applicable" (e.g. office/admin time). **`client: "EOC"`
> is internal/non‑billable office time**; **`client: "LCI"` is the main billable client.** Treat `"-"` and
> `null` as "unassigned" in groupings, and give billable‑vs‑internal a first‑class view.

---

## 2. Verified totals (your charts must reproduce these — see `summary_stats.json`)

**Architecture** — 1,572 records · **3,367.0 h** · Jan 2–Jun 11 2026 · team of 5
- Hours by person: Chandru 917.7 · Nithya Sri 913.9 · Vikasini 860.2 · Anusubha 627.0 · Raghav 48.2
- By project type: Architecture 2,713.5 · Interiors 479.3 · Detailing 162.1
- By stage: CD 1,925.2 · CO 873.3 · SD 7.8 · (blank) 560.6
- 2D vs 3D: 2D 1,891.6 · 3D 826.4
- Busiest project: RNH 992.1 h

**Detailing** — 1,855 records · **3,768.2 h** · Jan 2–Jun 10 2026 · team of 10
- Hours by person: Tinesh 960.1 · Janagan 949.2 · Vasuki 923.0 · Karthika 459.1 · Prabakaran 153.0 · …
- By client: LCI 2,707.8 (billable) · EOC 642.1 (internal) · Arthur 279.3 · MATT 85.0 · …
- By project type: 2D 2,634.4 · BIM 360.1 · Rebar Detailing 274.9 · …
- Busiest project: Glen at heather farms 917.9 h
- Top work: Top of Foundation 739 · Top of Slab 396 · Walls & Columns 322 · QC items …

---

## 3. Build the full set of views (both dashboards)

A shared dashboard shell with these views; each dashboard pulls from its own JSON + reference set.

**KPI header (cards):** total hours, total entries, active team members, # active projects, avg
hours/person/day, date range. Add a **billable vs internal** card for Detailing (LCI vs EOC/`-`).

**Charts & tables (build all):**
1. **Hours by team member** — bar chart, sortable; click a member to filter the whole dashboard.
2. **Hours over time** — line/area chart by day and by month (toggle). Stacked-by-person option.
3. **Hours by project** (Arch: `projects`; Detailing: `projects` + `client`) — bar/treemap, top‑N + "other".
4. **Work‑type breakdown** — `desc_of_work` donut/bar (these are the biggest analytical signal).
5. **Architecture‑specific:** stage mix (CO/SD/DD/CD/CA) and **2D vs 3D** split; revision (R0–R4) distribution; project‑type split (Architecture/Interiors/Master Plan/Detailing).
6. **Detailing‑specific:** **billable (LCI) vs internal (EOC)** utilisation; client breakdown; building/level matrix (level × hours); revision spread (R0–R15); **QC vs production** (work types beginning with `QC`/`QC-` vs the rest); **RFI activity** (work types containing `RFI`).
7. **Per‑person drilldown** — pick a member → their projects, work‑type mix, daily hours, latest notes.
8. **Detailed entries table** — virtualised/paginated, all columns, full‑text search over notes, column sorting, and **CSV export**.

**Global controls (apply to all charts):** month filter (multi‑select), date‑range picker, team‑member
filter, project filter, work‑type filter, and (Detailing) client filter. Filters compose.

**UX:** match the existing app — React 18 + Vite + Tailwind + TanStack Query + **Recharts** (already a
dependency). Reuse existing UI primitives in `apps/web/src/components/ui.tsx`, the card/score components,
and the `Layout`. Empty/loading/error states. Responsive. Respect the existing auth/roles
(Manager + Admin can view all; reuse `JwtAuthGuard` if you go the API route).

---

## 4. Navigation / routing

- Add a top‑level nav entry **"Timelines"** with two sub‑routes:
  - `/timelines/architecture` → Architecture dashboard
  - `/timelines/detailing` → Detailing dashboard
- Keep the existing Dashboard/Employees/Reports/Rubric pages intact. Add a switcher (tabs or a segmented
  control) at the top of the Timelines section to flip between Architecture and Detailing.

## 5. Data wiring — your call
- **Simplest:** import the JSON in `apps/web` (e.g. `apps/web/src/data/…` or fetched from `/public`),
  compute aggregations client‑side with small selector helpers + `useMemo`. Good for a fast, faithful build.
- **Fuller:** add Prisma models (`TimelineEntry` with a `team` discriminator), a seed that loads these JSON
  files, and `GET /api/v1/timelines/:team?...filters` endpoints; query with TanStack Query.
- Either is acceptable — keep it clean, typed, and tested. Don't break existing scoring/appraisal features.

## 6. Verification (do before you call it done)
- Reproduce the totals in §2 exactly (e.g. Architecture total = **3,367.0 h**; Detailing LCI = **2,707.8 h**).
- Type‑check + build `apps/web` (and `apps/api` if used) with no errors; existing `npm test` still green.
- Both routes render with real numbers, all filters work, CSV export works, no console errors.
