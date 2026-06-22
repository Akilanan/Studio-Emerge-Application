import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ProjectsApi, StagesApi, apiError } from '@/lib/api';
import type { StageVarianceRow } from '@/lib/types';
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
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { toast } from '@/components/ui/toaster';

/** Format an "hours" number compactly (e.g. 12, 12.5). */
const hrs = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
/** Signed hours for the variance column (e.g. +4, -2.5). */
const signedHrs = (v: number) => `${v > 0 ? '+' : ''}${hrs(v)}`;
/** percentConsumed comes from the API already as a percent number (e.g. 83.3 = 83.3%). */
const fmtPct = (v: number | null) => (v === null ? '—' : `${hrs(v)}%`);

interface StageForm {
  name: string;
  sequence: string;
  estimatedHours: string;
}
const EMPTY_FORM: StageForm = { name: '', sequence: '', estimatedHours: '' };

export function StagesPage() {
  const qc = useQueryClient();
  const { canEdit, isAdmin } = useAuth();

  const [projectId, setProjectId] = useState<string>('');

  // Add / edit dialog
  const [editing, setEditing] = useState<StageVarianceRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<StageForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirm dialog
  const [deleting, setDeleting] = useState<StageVarianceRow | null>(null);

  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => ProjectsApi.list(),
  });

  // Default to the first project once loaded.
  useEffect(() => {
    if (!projectId && projects && projects.length > 0) setProjectId(projects[0]!.id);
  }, [projects, projectId]);

  const { data: variance, isLoading: varianceLoading } = useQuery({
    queryKey: ['stage-variance', projectId],
    queryFn: () => StagesApi.variance(projectId),
    enabled: !!projectId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['stage-variance', projectId] });
    qc.invalidateQueries({ queryKey: ['stages', projectId] });
  };

  const create = useMutation({
    mutationFn: (body: { name: string; sequence?: number; estimatedHours?: number }) =>
      StagesApi.create({ projectId, ...body }),
    onSuccess: () => {
      closeDialog();
      invalidate();
      toast.success('Stage added');
    },
    onError: (err) => setFormError(apiError(err)),
  });

  const update = useMutation({
    mutationFn: (vars: { id: string; body: Partial<{ name: string; sequence: number; estimatedHours: number }> }) =>
      StagesApi.update(vars.id, vars.body),
    onSuccess: () => {
      closeDialog();
      invalidate();
      toast.success('Stage updated');
    },
    onError: (err) => setFormError(apiError(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => StagesApi.remove(id),
    onSuccess: () => {
      setDeleting(null);
      invalidate();
      toast.success('Stage deleted');
    },
    onError: (err) => toast.error('Could not delete stage', apiError(err)),
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, sequence: String((variance?.stages.length ?? 0) + 1) });
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: StageVarianceRow) => {
    setEditing(row);
    setForm({
      name: row.name,
      sequence: String(row.sequence),
      estimatedHours: String(row.estimatedHours),
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
  };

  const submit = () => {
    setFormError(null);
    const name = form.name.trim();
    if (!name) {
      setFormError('Stage name is required.');
      return;
    }
    const sequence = form.sequence.trim() === '' ? undefined : Number(form.sequence);
    const estimatedHours = form.estimatedHours.trim() === '' ? undefined : Number(form.estimatedHours);
    if (sequence !== undefined && !Number.isFinite(sequence)) {
      setFormError('Sequence must be a number.');
      return;
    }
    if (estimatedHours !== undefined && !Number.isFinite(estimatedHours)) {
      setFormError('Estimated hours must be a number.');
      return;
    }

    if (editing) {
      update.mutate({ id: editing.stageId, body: { name, sequence, estimatedHours } });
    } else {
      create.mutate({ name, sequence, estimatedHours });
    }
  };

  const rows = useMemo(() => variance?.stages ?? [], [variance]);
  const isLoading = projectsLoading || (!!projectId && varianceLoading);
  const saving = create.isPending || update.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Project Stages &amp; Variance</h1>
          <p className="text-sm text-slate-400">
            Estimated vs. actual hours per stage · timesheet entries linked to a stage roll up as actual hours
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
              <Plus className="h-4 w-4" /> Add stage
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{variance ? variance.projectName : 'Stages'}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !projectId ? (
            <EmptyState title="No projects" hint="Create a project before adding stages." />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No stages yet"
              hint={
                canEdit
                  ? 'Add a stage to start tracking estimated vs. actual hours. Timesheet entries linked to a stage count as actual hours.'
                  : 'A manager can add stages here. Timesheet entries linked to a stage count as actual hours.'
              }
              action={canEdit ? <Button onClick={openAdd}><Plus className="h-4 w-4" /> Add stage</Button> : undefined}
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Stage</Th>
                  <Th className="text-right">Estimated h</Th>
                  <Th className="text-right">Actual h</Th>
                  <Th className="text-right">Variance</Th>
                  <Th className="w-48">% consumed</Th>
                  {canEdit && <Th></Th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.stageId} className="hover:bg-slate-50">
                    <Td className="font-medium text-slate-700">{row.name}</Td>
                    <Td className="tabnum text-right text-slate-500">{hrs(row.estimatedHours)}</Td>
                    <Td className="tabnum text-right text-slate-500">{hrs(row.actualHours)}</Td>
                    <Td className={`tabnum text-right font-medium ${row.over ? 'text-score-bad' : 'text-score-good'}`}>
                      {signedHrs(row.variance)}
                    </Td>
                    <Td>
                      <ConsumedBar percent={row.percentConsumed} />
                    </Td>
                    {canEdit && (
                      <Td className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" onClick={() => openEdit(row)}>
                            <Pencil className="h-4 w-4" /> Edit
                          </Button>
                          {isAdmin && (
                            <Button variant="ghost" className="text-score-bad hover:bg-red-50" onClick={() => setDeleting(row)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </Td>
                    )}
                  </tr>
                ))}
                {variance && (
                  <tr className="bg-slate-50/60 font-semibold">
                    <Td className="font-semibold text-slate-800">Totals</Td>
                    <Td className="tabnum text-right text-slate-700">{hrs(variance.totals.estimatedHours)}</Td>
                    <Td className="tabnum text-right text-slate-700">{hrs(variance.totals.actualHours)}</Td>
                    <Td
                      className={`tabnum text-right ${
                        variance.totals.variance > 0 ? 'text-score-bad' : 'text-score-good'
                      }`}
                    >
                      {signedHrs(variance.totals.variance)}
                    </Td>
                    <Td>
                      <ConsumedBar percent={variance.totals.percentConsumed} />
                    </Td>
                    {canEdit && <Td></Td>}
                  </tr>
                )}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Add / edit dialog */}
      <Dialog open={dialogOpen} onClose={closeDialog}>
        <CardHeader>
          <CardTitle>{editing ? 'Edit stage' : 'Add stage'}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label>Stage name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Modeling"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Sequence</Label>
                <Input
                  type="number"
                  step="1"
                  value={form.sequence}
                  onChange={(e) => setForm((f) => ({ ...f, sequence: e.target.value }))}
                  placeholder="1"
                />
              </div>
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
            </div>
            <FieldError>{formError}</FieldError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeDialog}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              {editing ? 'Save changes' : 'Add stage'}
            </Button>
          </div>
        </CardContent>
      </Dialog>

      {/* Delete confirm dialog */}
      <Dialog open={!!deleting} onClose={() => setDeleting(null)}>
        <CardHeader>
          <CardTitle>Delete stage</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-slate-500">
            Delete <strong className="text-slate-700">{deleting?.name}</strong>? This cannot be undone. Timesheet entries
            linked to this stage will no longer count toward a stage&apos;s actual hours.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.stageId)}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        </CardContent>
      </Dialog>
    </div>
  );
}

/** Thin progress bar for % consumed. Turns red when over 100%, otherwise brand-colored. */
function ConsumedBar({ percent }: { percent: number | null }) {
  const over = percent !== null && percent > 100;
  const width = percent === null ? 0 : Math.min(percent, 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${over ? 'bg-score-bad' : 'bg-brand-500'}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className={`tabnum w-12 shrink-0 text-right text-xs ${over ? 'text-score-bad' : 'text-slate-500'}`}>
        {fmtPct(percent)}
      </span>
    </div>
  );
}
