import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASKER_GRADE_LABELS,
  ASKER_GRADE_SHORT,
  ASKER_PARAMETERS,
  averageSubCriteria,
  gradeAsker,
} from '@detailer/scoring';
import { FeedbackTabs } from '@/components/FeedbackTabs';
import { AskerApi, EmployeesApi, apiError, type AskerInput } from '@/lib/api';
import type { AskerGrade, AskerParameter, AskerReview, Employee } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  FieldError,
  Input,
  Label,
  PageHeader,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/ui/confirm';

/** Shared textarea styling — the UI kit ships an Input but no textarea. */
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';

/** Human label for each ASKER parameter. */
const PARAM_LABEL: Record<AskerParameter, string> = {
  attitude: 'Attitude',
  skills: 'Skills',
  knowledge: 'Knowledge',
  execution: 'Execution',
  results: 'Results',
};

/** Badge colour map for each grade (mirrors the spec). */
const GRADE_BADGE: Record<AskerGrade, string> = {
  A: 'bg-score-good-bg text-score-good',
  B_PERFORMANCE: 'bg-blue-100 text-blue-700',
  B_COMMITMENT: 'bg-amber-100 text-amber-700',
  C: 'bg-score-bad-bg text-score-bad',
};

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Today as YYYY-MM-DD (for the reviewDate default). */
function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function GradeBadge({ grade, label }: { grade: AskerGrade; label?: string }) {
  return <Badge className={GRADE_BADGE[grade]}>{label ?? ASKER_GRADE_SHORT[grade]}</Badge>;
}

/** True when a review carries any per-parameter or overall feedback worth showing. */
function hasFeedback(r: AskerReview): boolean {
  if (r.notes && r.notes.trim()) return true;
  return ASKER_PARAMETERS.some((p) => {
    const f = r.feedback?.[p];
    return !!(f && f.trim());
  });
}

/** Renders one review's per-parameter feedback notes plus its overall notes. */
function ReviewFeedback({ review }: { review: AskerReview }) {
  const lines = ASKER_PARAMETERS.map((p) => ({ param: p, text: review.feedback?.[p] }))
    .filter((l): l is { param: AskerParameter; text: string } => !!(l.text && l.text.trim()));
  const notes = review.notes && review.notes.trim() ? review.notes.trim() : null;
  if (lines.length === 0 && !notes) {
    return <p className="text-xs italic text-slate-400">No written feedback.</p>;
  }
  return (
    <div className="space-y-1.5">
      {lines.map((l) => (
        <p key={l.param} className="text-xs text-slate-600">
          <span className="font-semibold text-slate-700">{PARAM_LABEL[l.param]}</span>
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
  );
}

export function AskerPage() {
  const qc = useQueryClient();
  const { canEdit } = useAuth();
  const [newOpen, setNewOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [editing, setEditing] = useState<AskerReview | null>(null);
  const [deleting, setDeleting] = useState<AskerReview | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [year, setYear] = useState<number>(new Date().getFullYear());

  const { data: reviews, isLoading } = useQuery({
    queryKey: ['asker'],
    queryFn: () => AskerApi.list(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['asker'] });

  // Latest review per employee (max reviewDate), plus the full history for the expander.
  const { latest, byEmployee } = useMemo(() => {
    const groups = new Map<string, AskerReview[]>();
    for (const r of reviews ?? []) {
      const arr = groups.get(r.employeeId);
      if (arr) arr.push(r);
      else groups.set(r.employeeId, [r]);
    }
    const latestRows: AskerReview[] = [];
    for (const [, rows] of groups) {
      const sorted = [...rows].sort(
        (a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime(),
      );
      latestRows.push(sorted[0]);
      groups.set(sorted[0].employeeId, sorted);
    }
    latestRows.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
    return { latest: latestRows, byEmployee: groups };
  }, [reviews]);

  // Years that appear in the data (plus the current year), newest first, for the selector.
  const yearOptions = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear()]);
    for (const r of reviews ?? []) {
      const y = new Date(r.reviewDate).getFullYear();
      if (!Number.isNaN(y)) years.add(y);
    }
    return [...years].sort((a, b) => b - a);
  }, [reviews]);

  const remove = useMutation({
    mutationFn: (id: string) => AskerApi.remove(id),
    onSuccess: () => {
      invalidate();
      setDeleting(null);
      toast.success('Performance review deleted');
    },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="ASKER Performance"
        subtitle="Rate your team on Attitude · Skills · Knowledge · Execution · Results"
        actions={
          canEdit ? (
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" /> New performance review
            </Button>
          ) : undefined
        }
      />
      <FeedbackTabs />

      <ScoringGuide open={guideOpen} onToggle={() => setGuideOpen((o) => !o)} />

      <Card>
        <CardHeader className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-brand-600" /> Know Your Team
          </CardTitle>
          <div className="flex items-center gap-2">
            <Label className="mb-0 text-xs text-slate-500">Feedback year</Label>
            <Select
              className="w-28"
              value={String(year)}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : latest.length === 0 ? (
            <EmptyState
              title="No performance reviews yet"
              hint={
                canEdit
                  ? 'Start with the “New performance review” button to rate a team member.'
                  : 'Performance reviews shared with you will appear here.'
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th className="w-12">Sr No</Th>
                  <Th>Team Member</Th>
                  <Th>Department</Th>
                  <Th className="text-center">A</Th>
                  <Th className="text-center">S</Th>
                  <Th className="text-center">K</Th>
                  <Th className="text-center">E</Th>
                  <Th className="text-center">R</Th>
                  <Th className="text-center">Total</Th>
                  <Th>Final Grade</Th>
                  {canEdit && <Th className="text-right">Actions</Th>}
                </tr>
              </thead>
              <tbody>
                {latest.map((row, i) => {
                  const history = byEmployee.get(row.employeeId) ?? [row];
                  const expanded = historyFor === row.employeeId;
                  const earlier = history.slice(1);
                  return (
                    <AskerRows
                      key={row.id}
                      row={row}
                      index={i}
                      earlier={earlier}
                      expanded={expanded}
                      year={year}
                      onToggleHistory={() =>
                        setHistoryFor((cur) => (cur === row.employeeId ? null : row.employeeId))
                      }
                      canEdit={canEdit}
                      onEdit={() => setEditing(row)}
                      onDelete={() => setDeleting(row)}
                    />
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canEdit && (
        <AskerDialog
          open={newOpen}
          onClose={() => setNewOpen(false)}
          onSaved={invalidate}
        />
      )}
      {canEdit && editing && (
        <AskerDialog
          open
          review={editing}
          onClose={() => setEditing(null)}
          onSaved={invalidate}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete performance review?"
        description={
          deleting ? `This permanently removes the ${formatDate(deleting.reviewDate)} performance review for ${deleting.employeeName}.` : undefined
        }
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

/** The latest row for an employee, plus optional expanded earlier reviews. */
function AskerRows({
  row,
  index,
  earlier,
  expanded,
  year,
  onToggleHistory,
  canEdit,
  onEdit,
  onDelete,
}: {
  row: AskerReview;
  index: number;
  earlier: AskerReview[];
  expanded: boolean;
  year: number;
  onToggleHistory: () => void;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const colSpan = canEdit ? 11 : 10;
  return (
    <>
      <tr className="hover:bg-slate-50/60">
        <Td className="tabular-nums text-slate-400">{index + 1}</Td>
        <Td>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleHistory}
              className="text-slate-400 hover:text-slate-600"
              aria-label={expanded ? 'Hide feedback' : 'Show feedback'}
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-700">{row.employeeName}</p>
              <p className="truncate text-xs text-slate-400">
                {row.detailerLevel}
                {earlier.length > 0 && ` · ${earlier.length + 1} reviews`}
              </p>
            </div>
          </div>
        </Td>
        <Td className="text-slate-500">{row.department ?? '—'}</Td>
        <Td className="text-center tabular-nums">{row.attitude}</Td>
        <Td className="text-center tabular-nums">{row.skills}</Td>
        <Td className="text-center tabular-nums">{row.knowledge}</Td>
        <Td className="text-center tabular-nums">{row.execution}</Td>
        <Td className="text-center tabular-nums">{row.results}</Td>
        <Td className="text-center font-semibold tabular-nums">{row.total} / 25</Td>
        <Td>
          <GradeBadge grade={row.grade} />
        </Td>
        {canEdit && (
          <Td className="text-right">
            <div className="flex justify-end gap-1">
              <Button variant="ghost" className="h-8 px-2" onClick={onEdit} aria-label="Edit">
                <Pencil className="h-4 w-4" />
              </Button>
              <Button variant="ghost" className="h-8 px-2 text-score-bad" onClick={onDelete} aria-label="Delete">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </Td>
        )}
      </tr>
      {expanded &&
        earlier.map((h) => (
          <tr key={h.id} className="bg-slate-50/40">
            <Td />
            <Td className="text-xs text-slate-400">
              <span className="pl-6">Earlier · {formatDate(h.reviewDate)}{h.periodLabel ? ` · ${h.periodLabel}` : ''}</span>
            </Td>
            <Td className="text-slate-400">{h.department ?? '—'}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.attitude}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.skills}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.knowledge}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.execution}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.results}</Td>
            <Td className="text-center tabular-nums text-slate-500">{h.total} / 25</Td>
            <Td>
              <GradeBadge grade={h.grade} />
            </Td>
            {canEdit && <Td />}
          </tr>
        ))}
      {expanded && (
        <tr>
          <td colSpan={colSpan} className="border-t border-slate-100 bg-slate-50/40 px-3 py-3">
            <FeedbackLog employeeId={row.employeeId} employeeName={row.employeeName} year={year} />
          </td>
        </tr>
      )}
    </>
  );
}

/** Cumulative feedback log: every review for one employee within the selected year, newest
 * first, each listing its per-parameter feedback and overall notes. */
function FeedbackLog({
  employeeId,
  employeeName,
  year,
}: {
  employeeId: string;
  employeeName: string;
  year: number;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['asker', 'employee', employeeId],
    queryFn: () => AskerApi.list(employeeId),
  });

  const reviews = useMemo(() => {
    return (data ?? [])
      .filter((r) => new Date(r.reviewDate).getFullYear() === year)
      .sort((a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime());
  }, [data, year]);

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {employeeName} · feedback log {year}
        <span className="ml-2 font-normal normal-case text-slate-400">
          {reviews.length} review{reviews.length === 1 ? '' : 's'}
        </span>
      </p>
      {reviews.length === 0 ? (
        <p className="text-xs italic text-slate-400">No reviews recorded in {year}.</p>
      ) : (
        <ul className="space-y-2.5">
          {reviews.map((r) => (
            <li key={r.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">{formatDate(r.reviewDate)}</span>
                {r.periodLabel && (
                  <span className="text-xs text-slate-400">{r.periodLabel}</span>
                )}
                <GradeBadge grade={r.grade} label={`${r.total} / 25 · ${ASKER_GRADE_SHORT[r.grade]}`} />
                {!hasFeedback(r) && (
                  <span className="text-xs italic text-slate-400">No written feedback</span>
                )}
              </div>
              {hasFeedback(r) && <ReviewFeedback review={r} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Collapsible "Scoring guide" card listing the four grades and their criteria. */
function ScoringGuide({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const grades: { grade: AskerGrade; criteria: string }[] = [
    { grade: 'A', criteria: '≥ 4 on all parameters, or total ≥ 20 (with Attitude ≥ 4).' },
    { grade: 'B_PERFORMANCE', criteria: '≥ 4 on Skills / Knowledge / Execution / Results, but Attitude < 4.' },
    { grade: 'B_COMMITMENT', criteria: 'Attitude ≥ 4, but a gap on the performance parameters.' },
    { grade: 'C', criteria: 'Low performance and low commitment, or total < 15.' },
  ];
  return (
    <Card>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          Scoring guide
        </span>
        <span className="text-xs text-slate-400">How grades are assigned</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-5 py-4">
          <ul className="space-y-3">
            {grades.map(({ grade, criteria }) => (
              <li key={grade} className="flex items-start gap-3">
                <GradeBadge grade={grade} label={ASKER_GRADE_LABELS[grade]} />
                <p className="text-sm text-slate-500">{criteria}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** A draft sub-criterion row in the dialog. */
interface SubDraft {
  id: number;
  label: string;
  score: number;
}

/** Per-parameter editing state in the dialog. */
interface ParamState {
  direct: number;
  subs: SubDraft[];
  /** Free-text feedback shown beneath the parameter ("feedback under each ASKER cell"). */
  feedback: string;
}

/** The AskerInput keys that carry per-parameter feedback (all `string | undefined`). */
type AskerNoteKey = 'attitudeNote' | 'skillsNote' | 'knowledgeNote' | 'executionNote' | 'resultsNote';

/** Maps each parameter to its AskerInput note key. */
const PARAM_NOTE_KEY: Record<AskerParameter, AskerNoteKey> = {
  attitude: 'attitudeNote',
  skills: 'skillsNote',
  knowledge: 'knowledgeNote',
  execution: 'executionNote',
  results: 'resultsNote',
};

let subCounter = 0;

/** Create/edit dialog. Omit `review` to create. */
function AskerDialog({
  open,
  review,
  onClose,
  onSaved,
}: {
  open: boolean;
  review?: AskerReview;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!review;
  const [employeeId, setEmployeeId] = useState(review?.employeeId ?? '');
  const [department, setDepartment] = useState(review?.department ?? '');
  const [periodLabel, setPeriodLabel] = useState(review?.periodLabel ?? '');
  const [reviewDate, setReviewDate] = useState(review ? review.reviewDate.slice(0, 10) : today());
  const [notes, setNotes] = useState(review?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const buildInitialParams = (): Record<AskerParameter, ParamState> => {
    const out = {} as Record<AskerParameter, ParamState>;
    for (const p of ASKER_PARAMETERS) {
      const subs = (review?.subScores ?? [])
        .filter((s) => s.parameter === p)
        .map((s) => ({ id: ++subCounter, label: s.label, score: s.score }));
      out[p] = { direct: review ? review[p] : 3, subs, feedback: review?.feedback?.[p] ?? '' };
    }
    return out;
  };

  const [params, setParams] = useState<Record<AskerParameter, ParamState>>(buildInitialParams);

  // Re-seed the form whenever the dialog (re)opens or the target review changes.
  useEffect(() => {
    if (!open) return;
    setEmployeeId(review?.employeeId ?? '');
    setDepartment(review?.department ?? '');
    setPeriodLabel(review?.periodLabel ?? '');
    setReviewDate(review ? review.reviewDate.slice(0, 10) : today());
    setNotes(review?.notes ?? '');
    setParams(buildInitialParams());
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, review?.id]);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
    enabled: open && !isEdit,
  });

  // Effective score per parameter: average of sub-criteria when present, else the direct value.
  const effective = useMemo(() => {
    const out = {} as Record<AskerParameter, number>;
    for (const p of ASKER_PARAMETERS) {
      const st = params[p];
      const valid = st.subs.filter((s) => s.label.trim().length > 0);
      out[p] = valid.length ? averageSubCriteria(valid.map((s) => s.score)) : st.direct;
    }
    return out;
  }, [params]);

  const preview = useMemo(() => gradeAsker(effective), [effective]);

  const setDirect = (p: AskerParameter, value: number) =>
    setParams((prev) => ({ ...prev, [p]: { ...prev[p], direct: value } }));

  const setFeedback = (p: AskerParameter, value: string) =>
    setParams((prev) => ({ ...prev, [p]: { ...prev[p], feedback: value } }));

  const addSub = (p: AskerParameter) =>
    setParams((prev) => ({
      ...prev,
      [p]: { ...prev[p], subs: [...prev[p].subs, { id: ++subCounter, label: '', score: 3 }] },
    }));

  const updateSub = (p: AskerParameter, id: number, patch: Partial<SubDraft>) =>
    setParams((prev) => ({
      ...prev,
      [p]: { ...prev[p], subs: prev[p].subs.map((s) => (s.id === id ? { ...s, ...patch } : s)) },
    }));

  const removeSub = (p: AskerParameter, id: number) =>
    setParams((prev) => ({
      ...prev,
      [p]: { ...prev[p], subs: prev[p].subs.filter((s) => s.id !== id) },
    }));

  /** Build the AskerInput body: parameters with sub-criteria send subScores (and omit the
   * direct number); parameters without send the direct number — mirroring the server. */
  const buildBody = (): AskerInput => {
    const subScores: AskerInput['subScores'] = [];
    const body: AskerInput = {
      department: department.trim() || undefined,
      periodLabel: periodLabel.trim() || undefined,
      reviewDate: reviewDate || undefined,
      notes: notes.trim() || undefined,
    };
    for (const p of ASKER_PARAMETERS) {
      const st = params[p];
      const valid = st.subs.filter((s) => s.label.trim().length > 0);
      if (valid.length) {
        for (const s of valid) subScores.push({ parameter: p, label: s.label.trim(), score: s.score });
      } else {
        body[p] = st.direct;
      }
      const note = st.feedback.trim();
      body[PARAM_NOTE_KEY[p]] = note || undefined;
    }
    // On edit always send an authoritative array (an empty array triggers server-side
    // wholesale replacement = deletion of stale sub rows); on create only send when non-empty.
    if (isEdit) body.subScores = subScores;
    else if (subScores.length) body.subScores = subScores;
    return body;
  };

  const save = useMutation({
    mutationFn: () => {
      const body = buildBody();
      if (isEdit) return AskerApi.update(review!.id, body);
      return AskerApi.create({ ...body, employeeId });
    },
    onSuccess: () => {
      onSaved();
      onClose();
      toast.success(isEdit ? 'Performance review updated' : 'Performance review recorded');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    setError(null);
    onClose();
  };

  const canSubmit = isEdit || !!employeeId;

  return (
    <Dialog open={open} onClose={close} className="max-w-2xl">
      <CardHeader className="flex items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-brand-600" />
          {isEdit ? `Edit performance review — ${review!.employeeName}` : 'New performance review'}
        </CardTitle>
        <GradeBadge grade={preview.grade} label={`${preview.total} / 25 · ${ASKER_GRADE_SHORT[preview.grade]}`} />
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        {/* Meta fields */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Team member</Label>
            {isEdit ? (
              <Input value={review!.employeeName} disabled />
            ) : (
              <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">Select an employee…</option>
                {employees.map((emp: Employee) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} — {emp.detailerLevel}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label>Department</Label>
            <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Detailing" />
          </div>
          <div>
            <Label>Period</Label>
            <Input value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} placeholder="e.g. Q2 2026" />
          </div>
          <div>
            <Label>Review date</Label>
            <Input type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </div>
        </div>

        {/* Parameter scores */}
        <div className="space-y-3">
          {ASKER_PARAMETERS.map((p) => (
            <ParameterEditor
              key={p}
              parameter={p}
              state={params[p]}
              effective={effective[p]}
              onDirect={(v) => setDirect(p, v)}
              onFeedback={(v) => setFeedback(p, v)}
              onAddSub={() => addSub(p)}
              onUpdateSub={(id, patch) => updateSub(p, id, patch)}
              onRemoveSub={(id) => removeSub(p, id)}
            />
          ))}
        </div>

        {/* Live grade pill */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <span className="text-sm font-medium text-slate-600">
            Total <span className="tabular-nums font-semibold text-slate-800">{preview.total}</span> / 25
          </span>
          <GradeBadge grade={preview.grade} label={ASKER_GRADE_LABELS[preview.grade]} />
        </div>

        <div>
          <Label>Notes</Label>
          <textarea
            rows={3}
            className={TEXTAREA_CLASS}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Context, agreed actions, strengths to build on…"
          />
        </div>

        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!canSubmit}>
            {isEdit ? 'Save changes' : 'Record performance review'}
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

/** One parameter block: a 1–5 control plus an optional sub-criteria expander. */
function ParameterEditor({
  parameter,
  state,
  effective,
  onDirect,
  onFeedback,
  onAddSub,
  onUpdateSub,
  onRemoveSub,
}: {
  parameter: AskerParameter;
  state: ParamState;
  effective: number;
  onDirect: (value: number) => void;
  onFeedback: (value: string) => void;
  onAddSub: () => void;
  onUpdateSub: (id: number, patch: Partial<SubDraft>) => void;
  onRemoveSub: (id: number) => void;
}) {
  // Only label-validated sub-criteria count (mirror `effective`/`buildBody`), so a blank placeholder
  // row doesn't hide the direct 1–5 selector or pin the parameter at its default.
  const validSubs = state.subs.filter((s) => s.label.trim().length > 0);
  const derived = validSubs.length > 0;
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-3">
        <Label className="mb-0">{PARAM_LABEL[parameter]}</Label>
        <div className="flex items-center gap-2">
          {derived ? (
            <span className="flex items-center gap-1.5 text-sm text-slate-500">
              Overall rating
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold tabular-nums text-slate-700">
                {effective}
              </span>
            </span>
          ) : (
            <Select
              className="w-20"
              value={String(state.direct)}
              onChange={(e) => onDirect(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
          <Button variant="ghost" className="h-8 px-2 text-xs" onClick={onAddSub}>
            <Plus className="h-3.5 w-3.5" /> Sub-criteria
          </Button>
        </div>
      </div>

      {derived && (
        <p className="mt-1 text-xs text-slate-400">
          Score is the rounded average of {validSubs.length} sub-criteria.
        </p>
      )}

      {state.subs.length > 0 && (
        <ul className="mt-3 space-y-2">
          {state.subs.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <Input
                value={s.label}
                onChange={(e) => onUpdateSub(s.id, { label: e.target.value })}
                placeholder="Sub-criterion (e.g. Punctuality)"
              />
              <Select
                className="w-20 shrink-0"
                value={String(s.score)}
                onChange={(e) => onUpdateSub(s.id, { score: Number(e.target.value) })}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => onRemoveSub(s.id)}
                className="shrink-0 text-slate-300 transition-colors hover:text-score-bad"
                aria-label="Remove sub-criterion"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <Label className="mb-1 text-xs text-slate-500">Feedback</Label>
        <textarea
          rows={2}
          className={TEXTAREA_CLASS}
          value={state.feedback}
          onChange={(e) => onFeedback(e.target.value)}
          placeholder={`What drove the ${PARAM_LABEL[parameter]} score…`}
        />
      </div>
    </div>
  );
}
