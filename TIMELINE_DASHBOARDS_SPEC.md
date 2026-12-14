# Timeline dashboards — public demo specification

> **Privacy note:** This public portfolio version uses synthetic sample entries only. It must not contain employer timesheets, employee names, client/project identifiers, private notes, or real work-hour records.

## Purpose

The timeline dashboards demonstrate how a time-entry dataset can power team-level and per-person views. The implementation supports two logical teams:

- **Architecture:** project type, project, stage, revision, and work-type breakdowns.
- **Detailing:** client category, project, building, level, revision, and work-description breakdowns.

## Public demo data

The frontend loads small JSON fixtures from `apps/web/public/data/`:

| File | Purpose |
|---|---|
| `architecture_timeline.json` | Synthetic Architecture timeline records |
| `detailing_timeline.json` | Synthetic Detailing timeline records |
| `reference.json` | Synthetic filter options for both teams |
| `summary_stats.json` | Aggregates calculated from the synthetic fixtures only |

The demo fixtures are intentionally small. They illustrate the data shape, not company capacity, utilisation, productivity, or employee performance.

## Timeline record shape

A timeline entry uses the following common fields:

```json
{
  "month": "January",
  "date": "2026-01-05",
  "name": "Demo Member 01",
  "time_in": "09:00",
  "time_out": "12:30",
  "projects": "Sample Project A",
  "project_type": "Architecture",
  "desc_of_work": "Drawing updates",
  "rev": "R0",
  "hours": 3.5
}
```

Architecture-only fields include `stages`, `type_of_work`, and `notes`. Detailing-only fields include `client`, `building_no`, `level`, and `note`. Database-backed entries may also include an `id`, `source`, `active`, and structured stage/line-item identifiers.

## Dashboard behavior

- Team and member filters narrow the displayed records.
- Date and month filters can be combined with project and work-type filters.
- Aggregations are calculated from the visible records.
- Per-member views show project mix, work-type mix, and time-entry history.
- Architecture views include stage, project-type, work-type, and revision breakdowns.
- Detailing views include client category, project, level, description, and revision breakdowns.

## Data handling requirements

1. Use only synthetic records in public fixtures and screenshots.
2. Never commit real employee names, personal contact details, client names, project names, work notes, or raw timesheet exports.
3. Do not infer or publish productivity rankings from demonstration data.
4. Keep employer exports and source workbooks outside the public repository.
5. Recalculate `summary_stats.json` from the public synthetic fixtures whenever those fixtures change.

The current React data layer loads static fixtures and merges them with database-backed entries returned by the API. Static demo records should never be used as production timesheets.
