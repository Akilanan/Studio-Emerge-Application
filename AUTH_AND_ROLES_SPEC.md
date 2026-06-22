# Auth, Roles & Dashboard Improvements — Build Spec (v2)

> **⚠️ SUPERSEDED (2026) — historical build spec, not current behavior.** Shipped auth is
> **username + password only**: no PIN, no email login. Only a single bootstrap `admin` is seeded;
> any `senior`/`junior` demo accounts are intentionally removed by `apps/api/prisma/seed.ts`. Other
> users are provisioned in-app on the Users screen. See `README.md` (Roles & permissions / Quick start)
> and `apps/api/src/auth/` for the authoritative, current model. The notes below are kept for history.

> Builds on `TIMELINE_DASHBOARDS_SPEC.md`. Replace the current role model
> (Admin/Manager/Reviewer/Detailer) and **email login** with a clean **username-based**
> 3-role system, add in-app user management, and add employee drill-downs. Enforce
> permissions **server-side** (NestJS `RolesGuard` + route guards), not just by hiding UI.

## 1. The four functional areas
1. **Log Evaluation** (shop-drawing evaluations / KRA entry)
2. **Timelines** — the Architecture and Detailing dashboards
3. **Reports**
4. **Rubric**

## 2. Roles & permissions (exact)

| Capability | Admin | Senior | Junior |
|---|---|---|---|
| Log Evaluation | view + edit | view + **edit** | **view only** |
| Timelines (Arch + Detailing) | view + edit | view + **edit** | **view only** |
| Reports | view + edit/generate/export | view + edit/generate/export | **view only** (may still export/download what they can see) |
| Rubric | view + edit + version/activate | view + **edit** | **view only** |
| User management (create/edit/delete users, set passwords) | **yes** | no | no |
| Employee / project management | **yes** | no | no |
| Everything else in the app | **yes** | hidden | hidden |

- **Admin** = sees and edits everything, plus manages users and employees/projects.
- **Senior** = view **and edit** the four areas only. No user management.
- **Junior** = view the same four areas, **no editing** anywhere (no create/save/edit/delete; read-only forms; disabled save buttons). No user management.
- Hide nav items a role can't access **and** block the API for them (return 403). UI-hiding alone is not enough.

## 3. Authentication changes
- **Switch from email login to username login.** Login form = **username + password** (no email field).
- **Remove the old seeded email logins** (`admin@detailer.local`, `reviewer@detailer.local`, etc.) and any email shown on the dashboard/profile as the login identity.
- Keep JWT + bcrypt. `User` has `username` (unique), `passwordHash`, `role` (`ADMIN` | `SENIOR` | `JUNIOR`), `displayName`, `active`. (Email may remain as an optional profile field but is **not** used to log in.)
- **Seed three default accounts** and surface the credentials in the UI (an admin-only "Logins" note) and in the README so they can be changed:
  - `admin` / `Admin@123`
  - `senior` / `Senior@123`
  - `junior` / `Junior@123`
  - (These are changeable defaults — force/allow password change.)
- **Admin user management page**: list users; create/edit/deactivate/delete; assign role; set/reset password. **Multiple users per role allowed** (admin can add more Seniors and Juniors).
- Migrate the existing role enum/guards cleanly to the 3 roles; update `@Roles(...)` decorators, the web `AuthContext`, route guards, and any role checks. Don't leave dead Manager/Reviewer/Detailer code paths.

## 4. Dashboard: Architecture & Detailing, with employee drill-down
- The Admin (and Senior/Junior per their view rights) sees **Architecture and Detailing separately** (the two timeline dashboards).
- **Clicking a team member anywhere (either dashboard) opens a full Employee Detail view** showing *everything* about that person:
  - profile/header (name, role/team, totals),
  - all their timeline entries (searchable table),
  - hours by project/client, by work-type, by day/month (charts),
  - for **Detailing** people, also their existing **appraisal/scorecard** (reuse the existing EmployeeAppraisal view),
  - quick filters (month/date range).
- Reachable from both dashboards; respects the viewer's edit/read permission.

## 5. Polish ("make the app better, think smartly")
- Role-aware navigation (clean, only show what the role can use); friendly login page; clear "logged in as <role>" indicator with logout.
- Loading/empty/error states; responsive; consistent with existing Tailwind UI components.
- Keep **all** existing scoring/appraisal features and the new timeline dashboards fully working.

## 6. Verify before done
- Each of admin/senior/junior can log in with username+password; sees exactly the pages and edit/read rights in §2; **API returns 403** for disallowed actions (test, don't just hide).
- Old email logins are gone; no email is used to authenticate.
- Admin can create a new Senior and a new Junior and they work.
- Employee drill-down opens from both dashboards and shows the full detail.
- Type-check + build pass (web + api); existing `npm test` (scoring) still green; no console errors.
