import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, User } from 'lucide-react';
import { EmployeesApi, ProjectsApi, StagesApi, TasksApi, apiError } from '@/lib/api';
import type { Task, TaskBoard, TaskStatus } from '@/lib/types';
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
  Label,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

/** Board columns, in display order. */
const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'TODO', label: 'To Do' },
  { status: 'IN_PROGRESS', label: 'In Progress' },
  { status: 'BLOCKED', label: 'Blocked' },
  { status: 'DONE', label: 'Done' },
];

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'DONE', label: 'Done' },
];

/** Format an "hours" number compactly (e.g. 12, 12.5). */
const hrs = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Format a yyyy-mm-dd (or ISO) date for the card. */
function fmtDate(value: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface TaskForm {
  title: string;
  description: string;
  stageId: string;
  assigneeEmployeeId: string;
  estimatedHours: string;
  dueDate: string;
  status: TaskStatus;
}
const EMPTY_FORM: TaskForm = {
  title: '',
  description: '',
  stageId: '',
  assigneeEmployeeId: '',
  estimatedHours: '',
  dueDate: '',
  status: 'TODO',
};

const EMPTY_BOARD: TaskBoard = { TODO: [], IN_PROGRESS: [], BLOCKED: [], DONE: [] };

export function ResourcingPage() {
  const qc = useQueryClient();
  const { canEdit, isAdmin } = useAuth();

  const [projectId, setProjectId] = useState<string>('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TaskForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);

  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => ProjectsApi.list(),
  });

  // Default to the first project once loaded.
  useEffect(() => {
    if (!projectId && projects && projects.length > 0) setProjectId(projects[0]!.id);
  }, [projects, projectId]);

  const { data: board, isLoading: boardLoading } = useQuery({
    queryKey: ['task-board', projectId],
    queryFn: () => TasksApi.board(projectId),
    enabled: !!projectId,
  });

  const { data: stages = [] } = useQuery({
    queryKey: ['stages', projectId],
    queryFn: () => StagesApi.list(projectId),
    enabled: !!projectId,
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['task-board', projectId] });

  const create = useMutation({
    mutationFn: (body: {
      projectId: string;
      title: string;
      description?: string;
      stageId?: string;
      assigneeEmployeeId?: string;
      estimatedHours?: number;
      status?: TaskStatus;
      dueDate?: string;
    }) => TasksApi.create(body),
    onSuccess: () => {
      closeDialog();
      invalidate();
      toast.success('Task created');
    },
    onError: (err) => setFormError(apiError(err)),
  });

  const assign = useMutation({
    mutationFn: (vars: { id: string; assigneeEmployeeId: string | null }) =>
      TasksApi.assign(vars.id, vars.assigneeEmployeeId),
    onSuccess: () => {
      invalidate();
      toast.success('Task reassigned');
    },
    onError: (err) => toast.error('Could not reassign task', apiError(err)),
  });

  const update = useMutation({
    mutationFn: (vars: { id: string; status: TaskStatus }) => TasksApi.update(vars.id, { status: vars.status }),
    onSuccess: () => {
      invalidate();
      toast.success('Task moved');
    },
    onError: (err) => toast.error('Could not move task', apiError(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => TasksApi.remove(id),
    onSuccess: () => {
      setDeleting(null);
      invalidate();
      toast.success('Task deleted');
    },
    onError: (err) => toast.error('Could not delete task', apiError(err)),
  });

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setForm(EMPTY_FORM);
    setFormError(null);
  };

  const submit = () => {
    setFormError(null);
    const title = form.title.trim();
    if (!title) {
      setFormError('Task title is required.');
      return;
    }
    const estimatedHours = form.estimatedHours.trim() === '' ? undefined : Number(form.estimatedHours);
    if (estimatedHours !== undefined && !Number.isFinite(estimatedHours)) {
      setFormError('Estimated hours must be a number.');
      return;
    }
    create.mutate({
      projectId,
      title,
      description: form.description.trim() || undefined,
      stageId: form.stageId || undefined,
      assigneeEmployeeId: form.assigneeEmployeeId || undefined,
      estimatedHours,
      status: form.status,
      dueDate: form.dueDate || undefined,
    });
  };

  const data = board ?? EMPTY_BOARD;
  const totalTasks = useMemo(
    () => COLUMNS.reduce((sum, c) => sum + (data[c.status]?.length ?? 0), 0),
    [data],
  );
  const isLoading = projectsLoading || (!!projectId && boardLoading);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resourcing"
        subtitle="Assign and re-balance work across the team"
        actions={
          <>
            <Select
              className="w-56"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={!projects || projects.length === 0}
            >
              {projects?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            {canEdit && (
              <Button onClick={openAdd} disabled={!projectId}>
                <Plus className="h-4 w-4" /> New task
              </Button>
            )}
          </>
        }
      />

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {COLUMNS.map((c) => (
            <div key={c.status} className="space-y-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ))}
        </div>
      ) : !projectId ? (
        <EmptyState title="No projects" hint="Create a project before assigning tasks." />
      ) : totalTasks === 0 ? (
        <EmptyState
          title="No tasks yet"
          hint={
            canEdit
              ? 'Create a task to start assigning and balancing work across the team.'
              : 'A manager can create and assign tasks here.'
          }
          action={canEdit ? <Button onClick={openAdd}><Plus className="h-4 w-4" /> New task</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {COLUMNS.map((col) => {
            const tasks = data[col.status] ?? [];
            return (
              <div key={col.status} className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={col.status} />
                  </div>
                  <span className="tabnum text-xs font-medium text-slate-400">{tasks.length}</span>
                </div>
                <div className="flex flex-col gap-3">
                  {tasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-6 text-center text-xs text-slate-400">
                      No tasks
                    </div>
                  ) : (
                    tasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        canEdit={canEdit}
                        isAdmin={isAdmin}
                        employees={employees}
                        onAssign={(employeeId) => assign.mutate({ id: task.id, assigneeEmployeeId: employeeId })}
                        onStatus={(status) => update.mutate({ id: task.id, status })}
                        onDelete={() => setDeleting(task)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New task dialog */}
      <Dialog open={dialogOpen} onClose={closeDialog}>
        <CardHeader>
          <CardTitle>New task</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label>Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Detail connection plates"
                autoFocus
              />
            </div>
            <div>
              <Label>Description</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Optional notes"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Stage</Label>
                <Select value={form.stageId} onChange={(e) => setForm((f) => ({ ...f, stageId: e.target.value }))}>
                  <option value="">— none —</option>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Assignee</Label>
                <Select
                  value={form.assigneeEmployeeId}
                  onChange={(e) => setForm((f) => ({ ...f, assigneeEmployeeId: e.target.value }))}
                >
                  <option value="">— unassigned —</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Estimated hours</Label>
                <Input
                  type="number"
                  step="any"
                  value={form.estimatedHours}
                  onChange={(e) => setForm((f) => ({ ...f, estimatedHours: e.target.value }))}
                  placeholder="0"
                />
              </div>
              <div>
                <Label>Due date</Label>
                <Input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label>Status</Label>
              <Select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
            <FieldError>{formError}</FieldError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeDialog}>
              Cancel
            </Button>
            <Button onClick={submit} loading={create.isPending}>
              Create task
            </Button>
          </div>
        </CardContent>
      </Dialog>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete "${deleting?.title ?? ''}"?`}
        description="This permanently removes the task. This cannot be undone."
        confirmLabel="Delete task"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function TaskCard({
  task,
  canEdit,
  isAdmin,
  employees,
  onAssign,
  onStatus,
  onDelete,
}: {
  task: Task;
  canEdit: boolean;
  isAdmin: boolean;
  employees: { id: string; fullName: string }[];
  onAssign: (employeeId: string | null) => void;
  onStatus: (status: TaskStatus) => void;
  onDelete: () => void;
}) {
  const due = fmtDate(task.dueDate);
  return (
    <Card className="p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug text-slate-800">{task.title}</p>
        {canEdit && isAdmin && (
          <Button variant="ghost" className="h-7 w-7 p-0 text-score-bad hover:bg-red-50" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
        <User className="h-3.5 w-3.5 text-slate-400" />
        <span className={task.assigneeName ? 'text-slate-600' : 'text-slate-400'}>
          {task.assigneeName ?? 'Unassigned'}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-3 text-xs text-slate-400">
        <span className="tabnum">
          {hrs(task.estimatedHours)}/{hrs(task.actualHours)}h
        </span>
        {due && <span>Due {due}</span>}
      </div>

      {canEdit && (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          <Select
            className="py-1 text-xs"
            value={task.assigneeEmployeeId ?? ''}
            onChange={(e) => onAssign(e.target.value || null)}
          >
            <option value="">— unassigned —</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName}
              </option>
            ))}
          </Select>
          <Select
            className="py-1 text-xs"
            value={task.status}
            onChange={(e) => onStatus(e.target.value as TaskStatus)}
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
      )}
    </Card>
  );
}
