import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ClipboardList,
  MessageSquare,
  Target,
  User2,
} from 'lucide-react';
import { ASKER_GRADE_SHORT, ASKER_PARAMETERS } from '@detailer/scoring';
import {
  AskerApi,
  EmployeesApi,
  FeedbackApi,
  GoalsApi,
  LeaveApi,
  apiError,
} from '@/lib/api';
import type {
  AskerGrade,
  AskerParameter,
  AskerReview,
  EmploymentStatus,
  GoalStatus,
  LeaveType,
} from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import { currentFiscalYear, fiscalYearOptions, pct } from '@/lib/utils';
import { LEVEL_LABEL } from '@/lib/levels';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  KpiCard,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { LevelBadge } from '@/components/score';
import { cn } from '@/lib/utils';
import { EmployeeAppraisalPage } from '@/pages/EmployeeAppraisalPage';

// ---------------------------------------------------------------------------
// Small shared display helpers — duplicated from EmployeeProfilePage so this
// self-service page stays self-contained (the originals are not exported).
// ---------------------------------------------------------------------------

/** Render an ISO/yyyy-mm-dd date as "12 Jun 2026". Em dash for empty/invalid. */
function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Initials for the avatar, e.g. "Asha R Kumar" -> "AK". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ---- Status / label maps (reused across sections) ----

const EMP_STATUS_LABEL: Record<EmploymentStatus, string> = {
  PROBATION: 'Probation',
  CONFIRMED: 'Confirmed',
  NOTICE: 'Notice period',
  EXITED: 'Exited',
};

const LEAVE_TYPE_LABEL: Record<LeaveType, string> = {
  CASUAL: 'Casual',
  SICK: 'Sick',
  EARNED: 'Earned',
  UNPAID: 'Unpaid (LOP)',
  ANNUAL: 'Annual',
  PERMISSION: 'Permission',
};
const LEAVE_TYPE_BADGE: Record<LeaveType, string> = {
  CASUAL: 'bg-blue-100 text-blue-700',
  SICK: 'bg-amber-100 text-amber-700',
  EARNED: 'bg-brand-50 text-brand-700',
  UNPAID: 'bg-slate-100 text-slate-500',
  ANNUAL: 'bg-brand-50 text-brand-700',
  PERMISSION: 'bg-violet-100 text-violet-700',
};

const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  DELAYED: 'Delayed',
  DONE: 'Done',
};

const ASKER_GRADE_BADGE: Record<AskerGrade, string> = {
  A: 'bg-score-good-bg text-score-good',
  B_PERFORMANCE: 'bg-blue-100 text-blue-700',
  B_COMMITMENT: 'bg-amber-100 text-amber-700',
  C: 'bg-score-bad-bg text-score-bad',
};

const ASKER_PARAM_LABEL: Record<AskerParameter, string> = {
  attitude: 'Attitude',
  skills: 'Skills',
  knowledge: 'Knowledge',
  execution: 'Execution',
  results: 'Results',
};

function AskerGradeBadge({ grade, label }: { grade: AskerGrade; label?: string }) {
  return <Badge className={ASKER_GRADE_BADGE[grade]}>{label ?? ASKER_GRADE_SHORT[grade]}</Badge>;
}

// ---------------------------------------------------------------------------
// Tabs — same set as EmployeeProfilePage minus the admin-only Employment & Pay.
// ---------------------------------------------------------------------------

type TabKey = 'overview' | 'performance' | 'leave' | 'goals' | 'feedback';

interface TabDef {
  key: TabKey;
  label: string;
  icon: typeof User2;
}

const TABS: TabDef[] = [
  { key: 'overview', label: 'Overview', icon: User2 },
  { key: 'performance', label: 'Performance', icon: ClipboardList },
  { key: 'leave', label: 'Leave & Permission', icon: CalendarDays },
  { key: 'goals', label: 'Goals & KRA', icon: Target },
  { key: 'feedback', label: 'Feedback', icon: MessageSquare },
];

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Administrator',
  SENIOR: 'Senior Detailer',
  JUNIOR: 'Junior Detailer',
};

// ===========================================================================
// Page
// ===========================================================================

export function MyDashboardPage() {
  const { user } = useAuth();
  const employeeId = user?.employeeId ?? '';
  const displayName = user?.displayName ?? '';
  const [tab, setTab] = useState<TabKey>('overview');
  const [year, setYear] = useState(currentFiscalYear());

  // Login not linked to an employee record — nothing to show, fire no queries.
  if (!employeeId) {
    return (
      <div className="space-y-6">
        <EmptyState
          title="Your login isn't linked to an employee record yet"
          hint="Ask an administrator to link your account so your performance, leave and goals show up here."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DashboardHeader
        employeeId={employeeId}
        displayName={displayName}
        role={user?.role ?? ''}
        year={year}
        onYearChange={setYear}
      />

      {/* Tab strip — local state, mirrors EmployeeProfilePage. */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors',
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700',
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && <OverviewTab id={employeeId} year={year} />}
      {tab === 'performance' && <PerformanceTab id={employeeId} />}
      {tab === 'leave' && <LeaveTab id={employeeId} year={year} />}
      {tab === 'goals' && <GoalsTab id={employeeId} />}
      {tab === 'feedback' && <FeedbackTab id={employeeId} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Header — greeting + level badge / code / join date + year selector.
// ---------------------------------------------------------------------------

function DashboardHeader({
  employeeId,
  displayName,
  role,
  year,
  onYearChange,
}: {
  employeeId: string;
  displayName: string;
  role: string;
  year: number;
  onYearChange: (y: number) => void;
}) {
  // Self-access is allowed by the API; degrade gracefully if it fails.
  const { data: employee, isError } = useQuery({
    queryKey: ['employee', employeeId],
    queryFn: () => EmployeesApi.get(employeeId),
    enabled: !!employeeId,
  });

  const roleLabel = ROLE_LABEL[role] ?? role;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-5">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xl font-semibold text-brand-700">
            {initials(displayName || employee?.fullName || '?')}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-slate-800">
                Welcome back, {displayName || employee?.fullName || 'there'}
              </h1>
              {employee && <LevelBadge level={employee.detailerLevel} />}
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {roleLabel}
              {employee ? ` · ${employee.employeeCode}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
              {employee && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" /> Joined{' '}
                  {fmtDate(employee.joinDate)}
                </span>
              )}
              {isError && <span className="text-xs text-slate-400">Profile details unavailable</span>}
            </div>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-400">Fiscal year</label>
          <Select className="w-36" value={year} onChange={(e) => onYearChange(Number(e.target.value))}>
            {fiscalYearOptions().map((y) => (
              <option key={y} value={y}>
                FY {y}–{y + 1}
              </option>
            ))}
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Overview tab — KPI row + Quick facts.
// ---------------------------------------------------------------------------

function OverviewTab({ id, year }: { id: string; year: number }) {
  const employee = useQuery({
    queryKey: ['employee', id],
    queryFn: () => EmployeesApi.get(id),
    enabled: !!id,
  });
  const appraisal = useQuery({
    queryKey: ['appraisal', id, year],
    queryFn: () => EmployeesApi.appraisal(id, year),
    enabled: !!id,
  });
  const balance = useQuery({
    queryKey: ['leave-balance', id, year],
    queryFn: () => LeaveApi.balance(id, year),
    enabled: !!id,
  });
  const goals = useQuery({
    queryKey: ['goals', id],
    queryFn: () => GoalsApi.list({ employeeId: id }),
    enabled: !!id,
  });
  const asker = useQuery({
    queryKey: ['asker', 'employee', id],
    queryFn: () => AskerApi.list(id),
    enabled: !!id,
  });

  const yearlyPct = appraisal.data ? pct(appraisal.data.yearly.total) : null;

  const leaveRemaining =
    balance.data !== undefined
      ? balance.data.sick.remaining + balance.data.earned.remaining
      : null;

  const openGoals = goals.data ? goals.data.filter((g) => g.status !== 'DONE').length : null;

  const latestAsker = useMemo(() => {
    const rows = asker.data ?? [];
    if (rows.length === 0) return null;
    return [...rows].sort(
      (a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime(),
    )[0];
  }, [asker.data]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={`Yearly performance · FY ${year}`}
          value={appraisal.isLoading ? '…' : (yearlyPct ?? '—')}
          hint={
            appraisal.isError
              ? 'Could not load'
              : appraisal.data
                ? `of ${pct(appraisal.data.yearly.max)} target`
                : undefined
          }
        />
        <KpiCard
          label="Leave remaining"
          value={balance.isLoading ? '…' : leaveRemaining !== null ? `${leaveRemaining} d` : '—'}
          hint={
            balance.isError
              ? 'Could not load'
              : balance.data
                ? `SL ${balance.data.sick.remaining} · EL ${balance.data.earned.remaining}`
                : undefined
          }
        />
        <KpiCard
          label="Open goals"
          value={goals.isLoading ? '…' : openGoals !== null ? openGoals : '—'}
          hint={
            goals.isError ? 'Could not load' : goals.data ? `${goals.data.length} total` : undefined
          }
        />
        <KpiCard
          label="Latest ASKER grade"
          value={
            asker.isLoading ? (
              '…'
            ) : latestAsker ? (
              <AskerGradeBadge
                grade={latestAsker.grade}
                label={`${latestAsker.total}/25 · ${ASKER_GRADE_SHORT[latestAsker.grade]}`}
              />
            ) : (
              '—'
            )
          }
          hint={
            asker.isError
              ? 'Could not load'
              : latestAsker
                ? fmtDate(latestAsker.reviewDate)
                : 'No reviews yet'
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quick facts</CardTitle>
        </CardHeader>
        <CardContent>
          {employee.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : employee.isError ? (
            <EmptyState title="Could not load your profile" hint={apiError(employee.error)} />
          ) : employee.data ? (
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <Fact label="Employee code" value={employee.data.employeeCode} />
              <Fact label="Level" value={LEVEL_LABEL[employee.data.detailerLevel]} />
              <Fact label="Join date" value={fmtDate(employee.data.joinDate)} />
              <Fact
                label="Employment status"
                value={
                  employee.data.employmentStatus
                    ? EMP_STATUS_LABEL[employee.data.employmentStatus]
                    : '—'
                }
              />
              <Fact
                label="Reporting manager"
                value={employee.data.reportingManager?.displayName ?? '—'}
              />
              <Fact label="Email" value={employee.data.email ?? employee.data.user?.email ?? '—'} />
            </dl>
          ) : (
            <EmptyState title="No profile details" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-700">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Performance tab — embed the appraisal scorecard (scoped via prop) + ASKER history.
// ---------------------------------------------------------------------------

function PerformanceTab({ id }: { id: string }) {
  return (
    <div className="space-y-8">
      {/* Full appraisal scorecard — scoped to the logged-in user via the prop. */}
      <EmployeeAppraisalPage employeeId={id} />

      {/* Per-year ASKER review history beneath the appraisal. */}
      <AskerHistory id={id} />
    </div>
  );
}

function AskerHistory({ id }: { id: string }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['asker', 'employee', id],
    queryFn: () => AskerApi.list(id),
    enabled: !!id,
  });

  const reviews = useMemo(
    () =>
      [...(data ?? [])].sort(
        (a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime(),
      ),
    [data],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-5 w-5 text-brand-600" /> ASKER reviews
        </CardTitle>
        <p className="mt-0.5 text-sm text-slate-400">
          Attitude · Skills · Knowledge · Execution · Results — performance history.
        </p>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState title="Could not load ASKER reviews" hint={apiError(error)} />
        ) : reviews.length === 0 ? (
          <EmptyState
            title="No ASKER reviews yet"
            hint="Your performance reviews will appear here."
          />
        ) : (
          <div className="space-y-4">
            {reviews.map((r) => (
              <AskerReviewCard key={r.id} review={r} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AskerReviewCard({ review }: { review: AskerReview }) {
  const scores: { param: AskerParameter; value: number }[] = [
    { param: 'attitude', value: review.attitude },
    { param: 'skills', value: review.skills },
    { param: 'knowledge', value: review.knowledge },
    { param: 'execution', value: review.execution },
    { param: 'results', value: review.results },
  ];

  const feedbackLines = ASKER_PARAMETERS.map((p) => ({ param: p, text: review.feedback?.[p] }))
    .filter((l): l is { param: AskerParameter; text: string } => !!(l.text && l.text.trim()));
  const notes = review.notes && review.notes.trim() ? review.notes.trim() : null;

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-700">{fmtDate(review.reviewDate)}</span>
          {review.periodLabel && <span className="text-xs text-slate-400">{review.periodLabel}</span>}
          {review.department && <span className="text-xs text-slate-400">· {review.department}</span>}
        </div>
        <AskerGradeBadge grade={review.grade} label={`${review.total}/25 · ${review.gradeLabel}`} />
      </div>

      {/* 5 parameter scores */}
      <div className="mt-3 grid grid-cols-5 gap-2 text-center">
        {scores.map((s) => (
          <div key={s.param} className="rounded-md bg-slate-50 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wide text-slate-400">
              {ASKER_PARAM_LABEL[s.param]}
            </p>
            <p className="tabnum text-base font-semibold text-slate-700">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Per-parameter feedback + notes */}
      {(feedbackLines.length > 0 || notes) && (
        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
          {feedbackLines.map((l) => (
            <p key={l.param} className="text-xs text-slate-600">
              <span className="font-semibold text-slate-700">{ASKER_PARAM_LABEL[l.param]}</span>
              {' — '}
              {l.text}
            </p>
          ))}
          {notes && (
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-600">Notes</span>
              {' — '}
              {notes}
            </p>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-slate-400">Reviewed by {review.managerName}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leave & Permission tab
// ---------------------------------------------------------------------------

function LeaveTab({ id, year }: { id: string; year: number }) {
  const balance = useQuery({
    queryKey: ['leave-balance', id, year],
    queryFn: () => LeaveApi.balance(id, year),
    enabled: !!id,
  });
  const requests = useQuery({
    queryKey: ['leave', id, year],
    queryFn: () => LeaveApi.list({ employeeId: id, year }),
    enabled: !!id,
  });

  const sorted = useMemo(
    () =>
      [...(requests.data ?? [])].sort(
        (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime(),
      ),
    [requests.data],
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Balance · {year}</CardTitle>
        </CardHeader>
        <CardContent>
          {balance.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : balance.isError ? (
            <EmptyState title="Could not load leave balance" hint={apiError(balance.error)} />
          ) : balance.data ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <LeaveTile
                  label="Sick (SL)"
                  value={`${balance.data.sick.remaining} of ${balance.data.sick.entitlement} left`}
                  hint={`${balance.data.sick.used} used · ${balance.data.sick.pending} pending`}
                  valueClass="text-amber-700"
                />
                <LeaveTile
                  label="Earned (EL)"
                  value={`${balance.data.earned.remaining} of ${balance.data.earned.entitlement} left`}
                  hint={
                    balance.data.earned.carryForward
                      ? `${balance.data.earned.used} used · +${balance.data.earned.carryForward} carried forward`
                      : `${balance.data.earned.used} used · ${balance.data.earned.pending} pending`
                  }
                  valueClass="text-brand-700"
                />
                <LeaveTile
                  label="Permission (this month)"
                  value={`${balance.data.permission.remainingThisMonth} h left`}
                  hint={`${balance.data.permission.hoursUsedThisMonth} h used of ${balance.data.permission.hoursPerMonth} h/mo`}
                  valueClass="text-violet-700"
                />
              </div>
              {balance.data.prorated && (
                <p className="mt-3 text-xs text-slate-400">
                  Entitlement prorated to {Math.round(balance.data.prorationFactor * 100)}% of the
                  year based on date of joining.
                </p>
              )}
            </>
          ) : (
            <EmptyState title="No leave balance" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Requests · {year}</CardTitle>
        </CardHeader>
        <CardContent>
          {requests.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : requests.isError ? (
            <EmptyState title="Could not load leave requests" hint={apiError(requests.error)} />
          ) : sorted.length === 0 ? (
            <EmptyState title="No leave requests this year" hint="Pick another year from the header." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Type</Th>
                  <Th>Dates</Th>
                  <Th>Amount</Th>
                  <Th>Reason</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <Td>
                      <Badge className={LEAVE_TYPE_BADGE[r.type]}>{LEAVE_TYPE_LABEL[r.type]}</Badge>
                    </Td>
                    <Td className="whitespace-nowrap text-slate-500">
                      {fmtDate(r.startDate)}
                      {r.endDate && r.endDate !== r.startDate ? (
                        <>
                          <span className="text-slate-300"> – </span>
                          {fmtDate(r.endDate)}
                        </>
                      ) : null}
                    </Td>
                    <Td className="tabnum whitespace-nowrap text-slate-600">
                      {r.type === 'PERMISSION' ? `${r.hours} h` : `${r.days} d`}
                    </Td>
                    <Td className="max-w-[16rem] text-slate-500">
                      {r.reason ? (
                        <span className="line-clamp-2">{r.reason}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </Td>
                    <Td>
                      <StatusBadge status={r.status} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LeaveTile({
  label,
  value,
  hint,
  valueClass,
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className={cn('tabnum mt-1 text-2xl font-bold', valueClass ?? 'text-slate-800')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Goals & KRA tab
// ---------------------------------------------------------------------------

function GoalsTab({ id }: { id: string }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['goals', id],
    queryFn: () => GoalsApi.list({ employeeId: id }),
    enabled: !!id,
  });

  const sorted = useMemo(
    () =>
      [...(data ?? [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [data],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="h-5 w-5 text-brand-600" /> Goals & KRA
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState title="Could not load goals" hint={apiError(error)} />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No goals set"
            hint="Goals and KRAs assigned to you will appear here."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Goal</Th>
                <Th>Period</Th>
                <Th className="text-right">Target hours</Th>
                <Th>Due date</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <Td>
                    <p className="font-medium text-slate-700">{g.title}</p>
                    {g.description && (
                      <p className="mt-0.5 max-w-md truncate text-xs text-slate-400">
                        {g.description}
                      </p>
                    )}
                  </Td>
                  <Td className="text-slate-500">{g.periodLabel ?? '—'}</Td>
                  <Td className="tabnum text-right text-slate-600">
                    {g.targetHours ?? <span className="text-slate-300">—</span>}
                  </Td>
                  <Td className="whitespace-nowrap text-slate-500">{fmtDate(g.dueDate)}</Td>
                  <Td>
                    <StatusBadge status={g.status} />
                    <span className="sr-only">{GOAL_STATUS_LABEL[g.status]}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Feedback tab
// ---------------------------------------------------------------------------

function FeedbackTab({ id }: { id: string }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['feedback', id],
    queryFn: () => FeedbackApi.list(id),
    enabled: !!id,
  });

  const sorted = useMemo(
    () =>
      [...(data ?? [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [data],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquare className="h-5 w-5 text-brand-600" /> Feedback
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState title="Could not load feedback" hint={apiError(error)} />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No feedback yet"
            hint="Your monthly feedback conversations will appear here."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Topic</Th>
                <Th>Manager</Th>
                <Th>Sign-off</Th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <Td className="whitespace-nowrap text-slate-500">{fmtDate(f.date)}</Td>
                  <Td>
                    <p className="font-medium text-slate-700">{f.topic}</p>
                    {f.managerNotes && (
                      <p className="mt-0.5 max-w-md truncate text-xs text-slate-400">
                        {f.managerNotes}
                      </p>
                    )}
                  </Td>
                  <Td className="text-slate-500">{f.managerName}</Td>
                  <Td>
                    <StatusBadge status={f.fullySigned ? 'DONE' : 'PENDING'} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
