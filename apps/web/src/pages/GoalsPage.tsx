import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Target, Trash2 } from 'lucide-react';
import { EmployeesApi, GoalsApi, ProjectsApi, StagesApi, apiError } from '@/lib/api';
import type { Goal, GoalStatus } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  FieldError,
  Input,
  KpiCard,
  Label,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

const GOAL_STATUSES: GoalStatus[] = ['ON_TRACK', 'AT_RISK', 'DELAYED', 'DONE'];
const STATUS_LABEL: Record<GoalStatus, string> = {
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  DELAYED: 'Delayed',
  DONE: 'Done',
};

/** Format an ISO/yyyy-mm-dd date string for display. Em dash for empty. */
function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Format an "hours" number compactly (e.g. 12, 12.5). Em dash for null. */
function formatHours(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function GoalsPage() {
  const qc = useQueryClient();
  const { canEdit } = useAuth();

  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<Goal | null>(null);

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['goals-summary'],
    queryFn: () => GoalsApi.summary(),
  });

  const { data: goals = [], isLoading: goalsLoading } = useQuery({
    queryKey: ['goals'],
    queryFn: () => GoalsApi.list(),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['goals'] });
    qc.invalidateQueries({ queryKey: ['goals-summary'] });
  };

  const update = useMutation({
    mutationFn: (vars: { id: string; status: GoalStatus }) =>
      GoalsApi.update(vars.id, { status: vars.status }),
    onSuccess: () => {
      invalidate();
      toast.success('Goal updated');
    },
    onError: (e) => toast.error('Could not update goal', apiError(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => GoalsApi.remove(id),
    onSuccess: () => {
      setDeleting(null);
      invalidate();
      toast.success('Goal deleted');
    },
    onError: (e) => toast.error('Could not delete goal', apiError(e)),
  });

  const sortedGoals = useMemo(
    () =>
      [...goals].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [goals],
  );

  return (
    <div>
      <PageHeader
        title="Goals"
        subtitle="Targets set by managers for the team"
        actions={
          canEdit ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New goal
            </Button>
          ) : undefined
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summaryLoading || !summary ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
        ) : (
          <>
            <KpiCard label="Total" value={summary.total} />
            <KpiCard label="On track" value={summary.onTrack} accent="text-emerald-600" />
            <KpiCard label="At risk" value={summary.atRisk} accent="text-amber-600" />
            <KpiCard label="Delayed" value={summary.delayed} accent="text-red-600" />
            <KpiCard label="Done" value={summary.done} />
          </>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Goals</CardTitle>
        </CardHeader>
        <CardContent>
          {goalsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : sortedGoals.length === 0 ? (
            <EmptyState
              title="No goals yet"
              hint={
                canEdit
                  ? 'Set a goal for a team member to start tracking targets and progress.'
                  : 'Goals set for you by your manager will appear here.'
              }
              action={
                canEdit ? (
                  <Button onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" /> New goal
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Employee</Th>
                  <Th>Title</Th>
                  <Th>Period</Th>
                  <Th className="text-right">Goal time</Th>
                  <Th>Due date</Th>
                  <Th>Status</Th>
                  {canEdit && <Th></Th>}
                </tr>
              </thead>
              <tbody>
                {sortedGoals.map((goal) => (
                  <tr key={goal.id} className="hover:bg-slate-50">
                    <Td className="font-medium text-slate-700">
                      {goal.employeeName || <span className="text-slate-300">—</span>}
                    </Td>
                    <Td className="text-slate-700">{goal.title}</Td>
                    <Td className="text-slate-500">
                      {goal.periodLabel || <span className="text-slate-300">—</span>}
                    </Td>
                    <Td className="tabnum text-right text-slate-500">
                      {goal.targetHours === null || goal.targetHours === undefined
                        ? '—'
                        : `${formatHours(goal.targetHours)}h`}
                    </Td>
                    <Td className="whitespace-nowrap text-slate-600">{formatDate(goal.dueDate)}</Td>
                    <Td>
                      {canEdit ? (
                        <Select
                          className="w-32"
                          value={goal.status}
                          disabled={update.isPending}
                          onChange={(e) => update.mutate({ id: goal.id, status: e.target.value as GoalStatus })}
                        >
                          {GOAL_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <StatusBadge status={goal.status} />
                      )}
                    </Td>
                    {canEdit && (
                      <Td className="text-right">
                        <Button
                          variant="ghost"
                          className="h-8 text-score-bad hover:bg-red-50"
                          onClick={() => setDeleting(goal)}
                          aria-label="Delete goal"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canEdit && (
        <CreateGoalDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={invalidate}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Delete this goal?"
        description={
          deleting
            ? `Removes "${deleting.title}"${deleting.employeeName ? ` for ${deleting.employeeName}` : ''}. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete goal"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

interface GoalForm {
  forEmployeeId: string;
  title: string;
  description: string;
  periodLabel: string;
  targetHours: string;
  projectId: string;
  stageId: string;
  dueDate: string;
}

const EMPTY_FORM: GoalForm = {
  forEmployeeId: '',
  title: '',
  description: '',
  periodLabel: '',
  targetHours: '',
  projectId: '',
  stageId: '',
  dueDate: '',
};

function CreateGoalDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState<GoalForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const { data: employees = [], isLoading: employeesLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
  });

  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => ProjectsApi.list(),
  });

  const { data: stages = [], isLoading: stagesLoading } = useQuery({
    queryKey: ['stages', form.projectId],
    queryFn: () => StagesApi.list(form.projectId),
    enabled: !!form.projectId,
  });

  const set = <K extends keyof GoalForm>(k: K, v: GoalForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Changing the project clears any previously selected stage.
  const onProjectChange = (projectId: string) =>
    setForm((f) => ({ ...f, projectId, stageId: '' }));

  // Selecting a stage auto-fills the goal time from that stage's estimated hours
  // (still editable as a manual override). Clearing the stage leaves targetHours as-is.
  const onStageChange = (stageId: string) =>
    setForm((f) => {
      const stage = stages.find((s) => s.id === stageId);
      return {
        ...f,
        stageId,
        targetHours: stage ? String(stage.estimatedHours) : f.targetHours,
      };
    });

  const stageSelected = !!form.stageId;

  const close = () => {
    setForm(EMPTY_FORM);
    setError(null);
    onClose();
  };

  const create = useMutation({
    mutationFn: () => {
      const targetHours = form.targetHours.trim() === '' ? undefined : Number(form.targetHours);
      return GoalsApi.create({
        forEmployeeId: form.forEmployeeId,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        periodLabel: form.periodLabel.trim() || undefined,
        targetHours: targetHours !== undefined && Number.isFinite(targetHours) ? targetHours : undefined,
        projectId: form.projectId || undefined,
        stageId: form.stageId || undefined,
        dueDate: form.dueDate || undefined,
      });
    },
    onSuccess: () => {
      onCreated();
      setForm(EMPTY_FORM);
      setError(null);
      onClose();
      toast.success('Goal created');
    },
    onError: (err) => setError(apiError(err)),
  });

  const submit = () => {
    setError(null);
    if (!form.forEmployeeId) {
      setError('Select an employee.');
      return;
    }
    if (!form.title.trim()) {
      setError('Title is required.');
      return;
    }
    if (form.targetHours.trim() !== '' && !Number.isFinite(Number(form.targetHours))) {
      setError('Target hours must be a number.');
      return;
    }
    create.mutate();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5 text-brand-600" /> New goal
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Employee</Label>
          {employeesLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <Select value={form.forEmployeeId} onChange={(e) => set('forEmployeeId', e.target.value)}>
              <option value="" disabled>
                Select an employee…
              </option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode})
                </option>
              ))}
            </Select>
          )}
        </div>

        <div>
          <Label>Title</Label>
          <Input
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="e.g. Reduce rework on shop drawings"
            autoFocus
          />
        </div>

        <div>
          <Label>Description</Label>
          <textarea
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            rows={3}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Optional details about this goal"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>
              Project <span className="text-slate-400">(optional)</span>
            </Label>
            {projectsLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Select value={form.projectId} onChange={(e) => onProjectChange(e.target.value)}>
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label>
              Stage <span className="text-slate-400">(optional)</span>
            </Label>
            {form.projectId && stagesLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Select
                value={form.stageId}
                onChange={(e) => onStageChange(e.target.value)}
                disabled={!form.projectId}
              >
                <option value="">{form.projectId ? 'No stage' : 'Select a project first…'}</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {formatHours(s.estimatedHours)}h
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Period</Label>
            <Input
              value={form.periodLabel}
              onChange={(e) => set('periodLabel', e.target.value)}
              placeholder="e.g. Q1 FY26"
            />
          </div>
          <div>
            <Label>
              Goal time <span className="text-slate-400">(optional)</span>
            </Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={form.targetHours}
              onChange={(e) => set('targetHours', e.target.value)}
              placeholder="e.g. 40"
            />
            {stageSelected && (
              <p className="mt-1 text-xs text-slate-400">Goal time = estimated time for this stage</p>
            )}
          </div>
        </div>

        <div>
          <Label>
            Due date <span className="text-slate-400">(optional)</span>
          </Label>
          <Input type="date" value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </div>

        <FieldError>{error}</FieldError>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Create goal
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
