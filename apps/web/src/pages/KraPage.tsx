import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Rows3, Timer, Trash2, Upload } from 'lucide-react';
import { ProjectsApi, StagesApi, TimelinesApi, apiError } from '@/lib/api';
import type { KraGoalStatus, KraLineItem, KraReport, KraStage } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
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
  KpiCard,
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

/** Format an "hours" number to at most 2 decimals (e.g. 12, 12.5, 12.33). */
const hrs = (v: number) => String(Math.round(v * 100) / 100);
/** Signed hours for the variance column (e.g. +4, -2.5). */
const signedHrs = (v: number) => `${v > 0 ? '+' : ''}${hrs(v)}`;
/** percentConsumed comes from the API already as a percent number (e.g. 83.3 = 83.3%). */
const fmtPct = (v: number | null) => (v === null ? '—' : `${hrs(v)}%`);

/** Small badge for the auto-derived goal status (logged hours vs the estimated-hours goal). */
function statusBadge(status: KraGoalStatus) {
  switch (status) {
    case 'ON_TRACK':
      return <Badge className="bg-score-good-bg text-score-good">On track</Badge>;
    case 'AT_RISK':
      return <Badge className="bg-amber-100 text-amber-700">At risk</Badge>;
    case 'DELAYED':
      return <Badge className="bg-score-bad-bg text-score-bad">Delayed</Badge>;
    case 'NO_GOAL':
    default:
      return <Badge className="bg-slate-100 text-slate-500">No goal</Badge>;
  }
}

type Team = 'architecture' | 'detailing';

interface LineItemForm {
  name: string;
  floor: string;
  estimatedHours: string;
}
const EMPTY_LINE_ITEM_FORM: LineItemForm = { name: '', floor: '', estimatedHours: '' };

interface LogForm {
  lineItemId: string;
  team: Team;
  date: string;
  hours: string;
  note: string;
}
const today = () => new Date().toISOString().slice(0, 10);
const emptyLogForm = (): LogForm => ({ lineItemId: '', team: 'architecture', date: today(), hours: '', note: '' });

interface TemplateRow {
  name: string;
  estimatedHours: string;
}

export function KraPage() {
  const qc = useQueryClient();
  const { user, canEdit } = useAuth();

  const [projectId, setProjectId] = useState<string>('');

  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => ProjectsApi.list(),
  });

  // Default to the first project once loaded.
  useEffect(() => {
    if (!projectId && projects && projects.length > 0) setProjectId(projects[0]!.id);
  }, [projects, projectId]);

  const { data: kra, isLoading: kraLoading } = useQuery({
    queryKey: ['kra', projectId],
    queryFn: () => StagesApi.kra(projectId),
    enabled: !!projectId,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['kra', projectId] });

  const isLoading = projectsLoading || (!!projectId && kraLoading);

  // ---- Log hours dialog (all signed-in users) ----
  const [logOpen, setLogOpen] = useState(false);
  const [logForm, setLogForm] = useState<LogForm>(emptyLogForm);
  const [logError, setLogError] = useState<string | null>(null);

  // All line items across the project's stages, flattened for the dropdown.
  const lineItemOptions = useMemo(() => {
    if (!kra) return [] as { id: string; label: string }[];
    const out: { id: string; label: string }[] = [];
    for (const stage of kra.stages) {
      for (const li of stage.lineItems) {
        const floor = li.floor ? `${li.floor} ` : '';
        out.push({ id: li.id, label: `${stage.name} · ${floor}${li.name}` });
      }
    }
    return out;
  }, [kra]);

  const openLog = () => {
    setLogForm({ ...emptyLogForm(), lineItemId: lineItemOptions[0]?.id ?? '' });
    setLogError(null);
    setLogOpen(true);
  };
  const closeLog = () => {
    setLogOpen(false);
    setLogForm(emptyLogForm());
    setLogError(null);
  };

  const logHours = useMutation({
    mutationFn: (vars: { team: Team; date: string; name: string; hours: number; lineItemId: string; descOfWork?: string }) =>
      TimelinesApi.createEntry(vars.team, {
        date: vars.date,
        name: vars.name,
        hours: vars.hours,
        lineItemId: vars.lineItemId,
        descOfWork: vars.descOfWork,
      }),
    onSuccess: () => {
      closeLog();
      invalidate();
      toast.success('Hours logged');
    },
    onError: (err) => setLogError(apiError(err)),
  });

  const submitLog = () => {
    setLogError(null);
    if (!logForm.lineItemId) {
      setLogError('Select a drawing to log against.');
      return;
    }
    if (!user) {
      setLogError('You must be signed in to log hours.');
      return;
    }
    const hours = Number(logForm.hours);
    if (!logForm.hours.trim() || !Number.isFinite(hours) || hours <= 0) {
      setLogError('Enter a positive number of hours.');
      return;
    }
    if (!logForm.date) {
      setLogError('A date is required.');
      return;
    }
    const note = logForm.note.trim();
    logHours.mutate({
      team: logForm.team,
      date: logForm.date,
      name: user.displayName,
      hours,
      lineItemId: logForm.lineItemId,
      descOfWork: note || undefined,
    });
  };

  // ---- Add / edit drawing (managers) ----
  const [lineDialogOpen, setLineDialogOpen] = useState(false);
  const [lineStageId, setLineStageId] = useState<string>(''); // target stage for "add"
  const [editingLine, setEditingLine] = useState<KraLineItem | null>(null);
  const [lineForm, setLineForm] = useState<LineItemForm>(EMPTY_LINE_ITEM_FORM);
  const [lineError, setLineError] = useState<string | null>(null);

  const openAddLine = (stage: KraStage) => {
    setEditingLine(null);
    setLineStageId(stage.stageId);
    setLineForm(EMPTY_LINE_ITEM_FORM);
    setLineError(null);
    setLineDialogOpen(true);
  };
  const openEditLine = (stage: KraStage, li: KraLineItem) => {
    setEditingLine(li);
    setLineStageId(stage.stageId);
    setLineForm({
      name: li.name,
      floor: li.floor ?? '',
      estimatedHours: String(li.estimatedHours),
    });
    setLineError(null);
    setLineDialogOpen(true);
  };
  const closeLineDialog = () => {
    setLineDialogOpen(false);
    setEditingLine(null);
    setLineStageId('');
    setLineForm(EMPTY_LINE_ITEM_FORM);
    setLineError(null);
  };

  const createLine = useMutation({
    mutationFn: (body: { stageId: string; name: string; floor?: string | null; estimatedHours?: number }) =>
      StagesApi.createLineItem(body),
    onSuccess: () => {
      closeLineDialog();
      invalidate();
      toast.success('Drawing added');
    },
    onError: (err) => setLineError(apiError(err)),
  });
  const updateLine = useMutation({
    mutationFn: (vars: { id: string; body: Partial<{ name: string; floor: string | null; estimatedHours: number }> }) =>
      StagesApi.updateLineItem(vars.id, vars.body),
    onSuccess: () => {
      closeLineDialog();
      invalidate();
      toast.success('Drawing updated');
    },
    onError: (err) => setLineError(apiError(err)),
  });

  const submitLine = () => {
    setLineError(null);
    const name = lineForm.name.trim();
    if (!name) {
      setLineError('Drawing name is required.');
      return;
    }
    const floor = lineForm.floor.trim() === '' ? null : lineForm.floor.trim();
    const estimatedHours = lineForm.estimatedHours.trim() === '' ? undefined : Number(lineForm.estimatedHours);
    if (estimatedHours !== undefined && !Number.isFinite(estimatedHours)) {
      setLineError('Goal hours must be a number.');
      return;
    }
    if (editingLine) {
      updateLine.mutate({ id: editingLine.id, body: { name, floor, estimatedHours } });
    } else {
      createLine.mutate({ stageId: lineStageId, name, floor, estimatedHours });
    }
  };

  // ---- Delete drawing (managers) ----
  const [deletingLine, setDeletingLine] = useState<KraLineItem | null>(null);
  const removeLine = useMutation({
    mutationFn: (id: string) => StagesApi.removeLineItem(id),
    onSuccess: () => {
      setDeletingLine(null);
      invalidate();
      toast.success('Drawing deleted');
    },
    onError: (err) => toast.error('Could not delete drawing', apiError(err)),
  });

  // ---- Generate floors (managers) ----
  const [genOpen, setGenOpen] = useState(false);
  const [genStageId, setGenStageId] = useState<string>('');
  const [genFloors, setGenFloors] = useState<string>('');
  const [genTemplates, setGenTemplates] = useState<TemplateRow[]>([{ name: '', estimatedHours: '' }]);
  const [genError, setGenError] = useState<string | null>(null);

  const openGenerate = (stage: KraStage) => {
    setGenStageId(stage.stageId);
    setGenFloors('');
    setGenTemplates([{ name: '', estimatedHours: '' }]);
    setGenError(null);
    setGenOpen(true);
  };
  const closeGenerate = () => {
    setGenOpen(false);
    setGenStageId('');
    setGenFloors('');
    setGenTemplates([{ name: '', estimatedHours: '' }]);
    setGenError(null);
  };

  const generate = useMutation({
    mutationFn: (body: { stageId: string; floors?: string[]; templates: { name: string; estimatedHours?: number }[] }) =>
      StagesApi.generateLineItems(body),
    onSuccess: (res) => {
      closeGenerate();
      invalidate();
      toast.success(`Generated ${res.created} drawing${res.created === 1 ? '' : 's'}`, `${res.skipped} skipped (already exist)`);
      if (res.drift.length > 0) {
        const detail = res.drift
          .map((d) => `${d.floor ? `${d.floor} ` : ''}${d.name}: ${hrs(d.existing)}h vs template ${hrs(d.template)}h`)
          .join('; ');
        toast.info(`${res.drift.length} goal mismatch${res.drift.length === 1 ? '' : 'es'}`, detail);
      }
    },
    onError: (err) => setGenError(apiError(err)),
  });

  // Bulk-import goals from an Excel workbook (e.g. the detailer scorecard's estHrs column).
  const importRef = useRef<HTMLInputElement>(null);
  const importExcel = useMutation({
    mutationFn: (file: File) => StagesApi.importLineItems(file),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['kra'] });
      toast.success(
        `Imported ${res.lineItemsCreated + res.lineItemsUpdated} goal${res.lineItemsCreated + res.lineItemsUpdated === 1 ? '' : 's'}`,
        `${res.lineItemsCreated} created · ${res.lineItemsUpdated} updated · ${res.projects} project${res.projects === 1 ? '' : 's'} (${res.rowsParsed} rows)`,
      );
    },
    onError: (err) => toast.error('Import failed', apiError(err)),
  });
  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) importExcel.mutate(file);
    e.target.value = ''; // allow re-importing the same file
  };

  const submitGenerate = () => {
    setGenError(null);
    const floors = genFloors
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const templates: { name: string; estimatedHours?: number }[] = [];
    for (const t of genTemplates) {
      const name = t.name.trim();
      if (!name) continue;
      const est = t.estimatedHours.trim() === '' ? undefined : Number(t.estimatedHours);
      if (est !== undefined && !Number.isFinite(est)) {
        setGenError(`Goal hours for "${name}" must be a number.`);
        return;
      }
      templates.push({ name, estimatedHours: est });
    }
    if (templates.length === 0) {
      setGenError('Add at least one drawing template (name required).');
      return;
    }
    generate.mutate({ stageId: genStageId, floors: floors.length > 0 ? floors : undefined, templates });
  };

  const lineSaving = createLine.isPending || updateLine.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goals & KRA"
        subtitle="Per drawing: estimated hours are the goal, logged hours are the KRA (actual)."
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
            <Button onClick={openLog} disabled={!projectId || lineItemOptions.length === 0}>
              <Timer className="h-4 w-4" /> Log hours
            </Button>
            {canEdit && (
              <>
                <input
                  ref={importRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={onPickFile}
                />
                <Button
                  variant="secondary"
                  onClick={() => importRef.current?.click()}
                  loading={importExcel.isPending}
                  title="Import goals (estimated hours per drawing) from an Excel workbook, e.g. the detailer scorecard"
                >
                  <Upload className="h-4 w-4" /> Import from Excel
                </Button>
              </>
            )}
          </>
        }
      />

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !projectId ? (
        <EmptyState title="No projects" hint="Create a project before tracking goals and KRA." />
      ) : !kra ? (
        <EmptyState title="No data" hint="This project has no goals/KRA data yet." />
      ) : (
        <>
          {/* ---- Summary KPIs ---- */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Goal hours" value={`${hrs(kra.totals.estimatedHours)}h`} hint="Sum of stage estimates" />
            <KpiCard label="Logged hours" value={`${hrs(kra.totals.actualHours)}h`} hint="In-app logged actuals" />
            <KpiCard
              label="Variance"
              value={signedHrs(kra.totals.variance)}
              accent={kra.totals.variance > 0 ? 'text-score-bad' : 'text-score-good'}
              hint="Logged − goal"
            />
            <KpiCard label="Unattributed" value={`${hrs(kra.totals.unattributedHours)}h`} hint="Logged to a stage, no drawing" />
          </div>
          <p className="-mt-3 text-xs text-slate-400">
            Actuals = in-app logged hours; the 2026 history baseline is not counted here.
          </p>

          {/* ---- Per-stage cards ---- */}
          {kra.stages.length === 0 ? (
            <EmptyState title="No stages yet" hint="A manager can add stages on the Stages page first." />
          ) : (
            kra.stages.map((stage) => (
              <StageCard
                key={stage.stageId}
                stage={stage}
                canEdit={canEdit}
                onAddLine={() => openAddLine(stage)}
                onGenerate={() => openGenerate(stage)}
                onEditLine={(li) => openEditLine(stage, li)}
                onDeleteLine={(li) => setDeletingLine(li)}
              />
            ))
          )}
        </>
      )}

      {/* ---- Log hours dialog ---- */}
      <Dialog open={logOpen} onClose={closeLog}>
        <CardHeader>
          <CardTitle>Log hours</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label>Drawing</Label>
              <Select
                value={logForm.lineItemId}
                onChange={(e) => setLogForm((f) => ({ ...f, lineItemId: e.target.value }))}
              >
                {lineItemOptions.length === 0 && <option value="">No drawings available</option>}
                {lineItemOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Team</Label>
                <Select value={logForm.team} onChange={(e) => setLogForm((f) => ({ ...f, team: e.target.value as Team }))}>
                  <option value="architecture">Architecture</option>
                  <option value="detailing">Detailing</option>
                </Select>
              </div>
              <div>
                <Label>Date</Label>
                <Input type="date" value={logForm.date} onChange={(e) => setLogForm((f) => ({ ...f, date: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>Hours</Label>
              <Input
                type="number"
                step="any"
                min="0"
                value={logForm.hours}
                onChange={(e) => setLogForm((f) => ({ ...f, hours: e.target.value }))}
                placeholder="0"
                autoFocus
              />
            </div>
            <div>
              <Label>Note (optional)</Label>
              <Input
                value={logForm.note}
                onChange={(e) => setLogForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="What did you work on?"
              />
            </div>
            <FieldError>{logError}</FieldError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeLog}>
              Cancel
            </Button>
            <Button onClick={submitLog} loading={logHours.isPending}>
              <Timer className="h-4 w-4" /> Log hours
            </Button>
          </div>
        </CardContent>
      </Dialog>

      {/* ---- Add / edit drawing dialog ---- */}
      <Dialog open={lineDialogOpen} onClose={closeLineDialog}>
        <CardHeader>
          <CardTitle>{editingLine ? 'Edit drawing' : 'Add drawing'}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label>Drawing name</Label>
              <Input
                value={lineForm.name}
                onChange={(e) => setLineForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Floor plan"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Floor (optional)</Label>
                <Input
                  value={lineForm.floor}
                  onChange={(e) => setLineForm((f) => ({ ...f, floor: e.target.value }))}
                  placeholder="e.g. L1"
                />
              </div>
              <div>
                <Label>Goal hours</Label>
                <Input
                  type="number"
                  step="any"
                  value={lineForm.estimatedHours}
                  onChange={(e) => setLineForm((f) => ({ ...f, estimatedHours: e.target.value }))}
                  placeholder="0"
                />
              </div>
            </div>
            <FieldError>{lineError}</FieldError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeLineDialog}>
              Cancel
            </Button>
            <Button onClick={submitLine} loading={lineSaving}>
              {editingLine ? 'Save changes' : 'Add drawing'}
            </Button>
          </div>
        </CardContent>
      </Dialog>

      {/* ---- Generate floors dialog ---- */}
      <Dialog open={genOpen} onClose={closeGenerate} className="max-w-xl">
        <CardHeader>
          <CardTitle>Generate floors</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label>Floors (comma-separated)</Label>
              <Input
                value={genFloors}
                onChange={(e) => setGenFloors(e.target.value)}
                placeholder="L1, L2, L3"
              />
              <p className="mt-1 text-xs text-slate-400">
                Leave blank to create one of each template with no floor.
              </p>
            </div>
            <div>
              <Label>Drawing templates</Label>
              <div className="space-y-2">
                {genTemplates.map((t, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input
                      className="flex-1"
                      value={t.name}
                      onChange={(e) =>
                        setGenTemplates((rows) => rows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))
                      }
                      placeholder="Drawing name"
                    />
                    <Input
                      className="w-28"
                      type="number"
                      step="any"
                      value={t.estimatedHours}
                      onChange={(e) =>
                        setGenTemplates((rows) =>
                          rows.map((r, j) => (j === i ? { ...r, estimatedHours: e.target.value } : r)),
                        )
                      }
                      placeholder="Goal h"
                    />
                    <Button
                      variant="ghost"
                      className="text-score-bad hover:bg-red-50"
                      onClick={() => setGenTemplates((rows) => (rows.length > 1 ? rows.filter((_, j) => j !== i) : rows))}
                      disabled={genTemplates.length === 1}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                variant="ghost"
                className="mt-2"
                onClick={() => setGenTemplates((rows) => [...rows, { name: '', estimatedHours: '' }])}
              >
                <Plus className="h-4 w-4" /> Add template
              </Button>
            </div>
            <FieldError>{genError}</FieldError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeGenerate}>
              Cancel
            </Button>
            <Button onClick={submitGenerate} loading={generate.isPending}>
              <Rows3 className="h-4 w-4" /> Generate
            </Button>
          </div>
        </CardContent>
      </Dialog>

      {/* ---- Delete drawing confirm ---- */}
      <ConfirmDialog
        open={!!deletingLine}
        title="Delete drawing"
        description={
          deletingLine
            ? `Delete "${deletingLine.floor ? `${deletingLine.floor} ` : ''}${deletingLine.name}"? Logged hours linked to it will no longer count toward this drawing.`
            : undefined
        }
        confirmLabel="Delete"
        loading={removeLine.isPending}
        onConfirm={() => deletingLine && removeLine.mutate(deletingLine.id)}
        onClose={() => setDeletingLine(null)}
      />
    </div>
  );
}

/** One stage = one Card: header (goal vs logged + bar + reconciliation hint) then a line-item table. */
function StageCard({
  stage,
  canEdit,
  onAddLine,
  onGenerate,
  onEditLine,
  onDeleteLine,
}: {
  stage: KraStage;
  canEdit: boolean;
  onAddLine: () => void;
  onGenerate: () => void;
  onEditLine: (li: KraLineItem) => void;
  onDeleteLine: (li: KraLineItem) => void;
}) {
  const reconciles = stage.lineItemGoalSum === stage.estimatedHours;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CardTitle>{stage.name}</CardTitle>
              {statusBadge(stage.status)}
              {stage.over && <Badge className="bg-red-100 text-red-700">Over budget</Badge>}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              <span className="tabnum">{hrs(stage.estimatedHours)}h</span> goal ·{' '}
              <span className="tabnum">{hrs(stage.actualHours)}h</span> logged
            </p>
            {!reconciles && (
              <p className="mt-0.5 text-xs text-amber-600">
                Line-item goals sum to {hrs(stage.lineItemGoalSum)}h vs stage estimate {hrs(stage.estimatedHours)}h
              </p>
            )}
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={onGenerate}>
                <Rows3 className="h-4 w-4" /> Generate floors
              </Button>
              <Button onClick={onAddLine}>
                <Plus className="h-4 w-4" /> Add drawing
              </Button>
            </div>
          )}
        </div>
        <div className="mt-3">
          <ConsumedBar percent={stage.percentConsumed} />
        </div>
      </CardHeader>
      <CardContent>
        {stage.lineItems.length === 0 ? (
          <EmptyState
            title="No drawings yet"
            hint={canEdit ? 'Add a drawing or generate floors to set goals.' : 'A manager can add drawings here.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Floor</Th>
                <Th>Drawing</Th>
                <Th className="text-right">Goal h</Th>
                <Th className="text-right">Logged h</Th>
                <Th className="text-right">Variance</Th>
                <Th className="w-40">%</Th>
                <Th>Status</Th>
                {canEdit && <Th></Th>}
              </tr>
            </thead>
            <tbody>
              {stage.lineItems.map((li) => (
                <tr key={li.id} className="hover:bg-slate-50">
                  <Td className="text-slate-500">{li.floor ?? '—'}</Td>
                  <Td className="font-medium text-slate-700">{li.name}</Td>
                  <Td className="tabnum text-right text-slate-500">{hrs(li.estimatedHours)}</Td>
                  <Td className="tabnum text-right text-slate-500">{hrs(li.actualHours)}</Td>
                  <Td className={`tabnum text-right font-medium ${li.over ? 'text-score-bad' : 'text-score-good'}`}>
                    {signedHrs(li.variance)}
                  </Td>
                  <Td>
                    <ConsumedBar percent={li.percentConsumed} />
                  </Td>
                  <Td>{statusBadge(li.status)}</Td>
                  {canEdit && (
                    <Td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" onClick={() => onEditLine(li)}>
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button variant="ghost" className="text-score-bad hover:bg-red-50" onClick={() => onDeleteLine(li)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
              {stage.unattributedHours > 0 && (
                <tr className="bg-slate-50/60">
                  <Td className="text-slate-400">—</Td>
                  <Td className="italic text-slate-400">Unattributed (no drawing)</Td>
                  <Td className="tabnum text-right text-slate-400">—</Td>
                  <Td className="tabnum text-right text-slate-400">{hrs(stage.unattributedHours)}</Td>
                  <Td className="text-right text-slate-400">—</Td>
                  <Td></Td>
                  <Td></Td>
                  {canEdit && <Td></Td>}
                </tr>
              )}
            </tbody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Thin progress bar for % consumed. Turns red when over 100%, otherwise brand-colored. */
function ConsumedBar({ percent }: { percent: number | null }) {
  const over = percent !== null && percent > 100;
  const width = percent === null ? 0 : Math.min(percent, 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${over ? 'bg-score-bad' : 'bg-brand-500'}`} style={{ width: `${width}%` }} />
      </div>
      <span className={`tabnum w-12 shrink-0 text-right text-xs ${over ? 'text-score-bad' : 'text-slate-500'}`}>
        {fmtPct(percent)}
      </span>
    </div>
  );
}
