import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, apiError, RubricApi } from '@/lib/api';
import type { DetailerLevel, MetricKey } from '@detailer/scoring';
import type { RubricBandView, RubricView, RubricWeightView } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import { pct } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  FieldError,
  Input,
  Label,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { RubricBandTable } from '@/components/RubricBandTable';
import { toast } from '@/components/ui/toaster';
import { DETAILER_LEVELS, LEVEL_LABEL } from '@/lib/levels';

const METRIC_ORDER: MetricKey[] = [
  'QC1', 'QC2', 'EXTERNAL_ERROR', 'RFI_NOT_CAPTURED', 'PRESENTATION',
  'RFI_PREPARATION', 'TIMELINE', 'ERROR_DISCUSSION', 'ARCH_QC2', 'ARCH_PRESENTATION',
];
const LEVELS = DETAILER_LEVELS;

// fraction (0..1) <-> percent (0..100)
const toPct = (v: number | null | undefined) => Math.round((v ?? 0) * 10000) / 100;
const toFrac = (v: number) => Math.round((Number.isFinite(v) ? v : 0) / 100 * 10000) / 10000;

interface DraftBand {
  metric: MetricKey;
  displayName: string;
  inputType: string;
  minValue: number | null;
  maxValue: number | null;
  scorePct: number;
}
interface DraftWeight { detailerLevel: DetailerLevel; metric: MetricKey; weightPct: number }
interface DraftFormula { detailerLevel: DetailerLevel; secondaryMetric: MetricKey | null; shopPct: number; secondaryPct: number }
interface NewMetric { key: string; displayName: string; inputType: 'COUNT' | 'HOURS' }
interface Draft { bands: DraftBand[]; weights: DraftWeight[]; formulas: DraftFormula[]; newMetrics: NewMetric[] }

/** Derive an UPPER_SNAKE_CASE metric key from a human display name. */
function deriveKey(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function RubricPage() {
  const qc = useQueryClient();
  const { canEdit } = useAuth();

  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: active, isLoading } = useQuery({ queryKey: ['rubric', 'active'], queryFn: () => RubricApi.active() });
  const { data: versions } = useQuery({ queryKey: ['rubric', 'versions'], queryFn: () => RubricApi.versions() });

  const save = useMutation({
    mutationFn: (versionLabel: string) => {
      if (!draft) throw new Error('Nothing to save');
      return api
        .post('/rubric/versions', {
          versionLabel,
          activate: true,
          metrics: draft.newMetrics,
          bands: draft.bands.map((b) => ({
            metric: b.metric,
            minValue: b.minValue ?? 0,
            maxValue: b.maxValue,
            scorePercent: toFrac(b.scorePct),
          })),
          weights: draft.weights.map((w) => ({
            detailerLevel: w.detailerLevel,
            metric: w.metric,
            weightage: toFrac(w.weightPct),
          })),
          formulas: draft.formulas.map((f) => ({
            detailerLevel: f.detailerLevel,
            secondaryMetric: f.secondaryMetric,
            shopWeight: toFrac(f.shopPct),
            secondaryWeight: toFrac(f.secondaryPct),
          })),
        })
        .then((r) => r.data);
    },
    onSuccess: () => {
      setSaveOpen(false);
      setDraft(null);
      qc.invalidateQueries({ queryKey: ['rubric'] });
      toast.success('Rubric saved', 'A new active version was created.');
    },
    onError: (err) => setSaveError(apiError(err)),
  });

  const activateVersion = useMutation({
    mutationFn: (id: string) => RubricApi.activate(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rubric'] }); toast.success('Version activated'); },
    onError: (err) => toast.error('Could not activate version', apiError(err)),
  });

  const bandsByMetric = useMemo(() => groupBands(active?.bands ?? []), [active]);

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!active) return null;

  const editing = draft !== null;

  const startEdit = () => {
    setDraft({
      bands: active.bands.map((b) => ({
        metric: b.metric,
        displayName: b.displayName,
        inputType: b.inputType,
        minValue: b.minValue,
        maxValue: b.maxValue,
        scorePct: toPct(b.scorePercent),
      })),
      weights: active.weights.map((w) => ({
        detailerLevel: w.detailerLevel,
        metric: w.metric,
        weightPct: toPct(w.weightage),
      })),
      formulas: active.formulas.map((f) => ({
        detailerLevel: f.detailerLevel,
        secondaryMetric: f.secondaryMetric,
        shopPct: toPct(f.shopWeight),
        secondaryPct: toPct(f.secondaryWeight),
      })),
      newMetrics: [],
    });
  };

  const openSave = () => {
    setSaveError(null);
    setNewLabel(bumpLabel(active.versionLabel));
    setSaveOpen(true);
  };

  const patchBand = (i: number, key: keyof DraftBand, value: number | null) =>
    setDraft((d) => (d ? { ...d, bands: d.bands.map((b, j) => (j === i ? { ...b, [key]: value } : b)) } : d));
  const patchWeight = (i: number, value: number) =>
    setDraft((d) => (d ? { ...d, weights: d.weights.map((w, j) => (j === i ? { ...w, weightPct: value } : w)) } : d));
  const patchFormula = (i: number, key: 'shopPct' | 'secondaryPct', value: number) =>
    setDraft((d) => (d ? { ...d, formulas: d.formulas.map((f, j) => (j === i ? { ...f, [key]: value } : f)) } : d));

  const addBand = (metric: MetricKey, displayName: string, inputType: string) =>
    setDraft((d) =>
      d
        ? { ...d, bands: [...d.bands, { metric, displayName, inputType, minValue: 0, maxValue: null, scorePct: 0 }] }
        : d,
    );
  const removeBand = (i: number) =>
    setDraft((d) => (d ? { ...d, bands: d.bands.filter((_, j) => j !== i) } : d));

  // Append a new custom metric inline (no dialog). Key is derived once at add-time and
  // kept stable as the join key across bands/weights/newMetrics; only displayName/inputType
  // are editable afterwards, so we never have to churn keys on rename.
  const addMetric = () => {
    setDraft((d) => {
      if (!d) return d;
      const used = new Set<string>([
        ...d.bands.map((b) => b.metric as string),
        ...d.weights.map((w) => w.metric as string),
        ...d.newMetrics.map((m) => m.key),
      ]);
      const displayName = 'New metric';
      const base = deriveKey(displayName) || 'METRIC';
      let key = base;
      for (let n = 2; used.has(key); n += 1) key = `${base}_${n}`;
      const inputType: 'COUNT' | 'HOURS' = 'COUNT';
      const starterBands: DraftBand[] = [
        { metric: key, displayName, inputType, minValue: 0, maxValue: 0, scorePct: 100 },
        { metric: key, displayName, inputType, minValue: 1, maxValue: null, scorePct: 0 },
      ];
      return {
        ...d,
        newMetrics: [...d.newMetrics, { key, displayName, inputType }],
        bands: [...d.bands, ...starterBands],
        weights: [...d.weights, ...LEVELS.map((lvl) => ({ detailerLevel: lvl, metric: key as MetricKey, weightPct: 0 }))],
      };
    });
  };

  // Add a KRA to ONE level: pick an existing metric (adds just a weight row) or '__new__'
  // (creates a new metric — global bands + a weight row scoped to this level only).
  const addKraToLevel = (level: DetailerLevel, choice: string) => {
    setDraft((d) => {
      if (!d) return d;
      if (choice !== '__new__') {
        if (d.weights.some((w) => w.detailerLevel === level && w.metric === choice)) return d; // already there
        return { ...d, weights: [...d.weights, { detailerLevel: level, metric: choice as MetricKey, weightPct: 0 }] };
      }
      const used = new Set<string>([
        ...d.bands.map((b) => b.metric as string),
        ...d.weights.map((w) => w.metric as string),
        ...d.newMetrics.map((m) => m.key),
      ]);
      const displayName = 'New KRA';
      const base = deriveKey(displayName) || 'KRA';
      let key = base;
      for (let n = 2; used.has(key); n += 1) key = `${base}_${n}`;
      const inputType: 'COUNT' | 'HOURS' = 'COUNT';
      const starterBands: DraftBand[] = [
        { metric: key, displayName, inputType, minValue: 0, maxValue: 0, scorePct: 100 },
        { metric: key, displayName, inputType, minValue: 1, maxValue: null, scorePct: 0 },
      ];
      return {
        ...d,
        newMetrics: [...d.newMetrics, { key, displayName, inputType }],
        bands: [...d.bands, ...starterBands],
        weights: [...d.weights, { detailerLevel: level, metric: key as MetricKey, weightPct: 0 }],
      };
    });
  };

  // Rename a custom metric (key stays fixed; we only sync the human label).
  const renameMetric = (key: string, displayName: string) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            bands: d.bands.map((b) => (b.metric === key ? { ...b, displayName } : b)),
            newMetrics: d.newMetrics.map((m) => (m.key === key ? { ...m, displayName } : m)),
          }
        : d,
    );

  // Toggle a custom metric's input type (key stays fixed; sync bands + newMetrics).
  const retypeMetric = (key: string, inputType: 'COUNT' | 'HOURS') =>
    setDraft((d) =>
      d
        ? {
            ...d,
            bands: d.bands.map((b) => (b.metric === key ? { ...b, inputType } : b)),
            newMetrics: d.newMetrics.map((m) => (m.key === key ? { ...m, inputType } : m)),
          }
        : d,
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Scoring Rubric</h1>
          <p className="text-sm text-slate-400">
            Active version <Badge className="bg-brand-100 text-brand-700">{active.versionLabel}</Badge>
            {editing && <span className="ml-2 text-amber-600">• editing draft</span>}
          </p>
        </div>
        {canEdit && !editing && (
          <Button onClick={startEdit}>
            <Pencil className="h-4 w-4" /> Edit values
          </Button>
        )}
        {editing && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setDraft(null)}>
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button onClick={openSave}>
              <CheckCircle2 className="h-4 w-4" /> Save as new version
            </Button>
          </div>
        )}
      </div>

      {editing && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-700">
          Edit any value below, then <strong>Save as new version</strong>. Past evaluations keep the version they were scored
          with — only new evaluations use the updated rubric.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Weightings + formulas */}
        <Card>
          <CardHeader><CardTitle>KRA weightings by level</CardTitle></CardHeader>
          <CardContent>
            {editing ? (
              <EditableWeights draft={draft!} onWeight={patchWeight} onFormula={patchFormula} onAddKra={addKraToLevel} onRename={renameMetric} />
            ) : (
              <>
                <WeightsTable active={active} />
                <div className="mt-4 space-y-2 text-xs text-slate-500">
                  {active.formulas.map((f) => (
                    <p key={f.detailerLevel}>
                      <span className="font-medium text-slate-600">{LEVEL_LABEL[f.detailerLevel]}</span> yearly ={' '}
                      shop × {f.shopWeight} + {f.secondaryMetric ?? 'secondary'} × {f.secondaryWeight}
                    </p>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Bands */}
        <Card>
          <CardHeader><CardTitle>Rubric bands</CardTitle></CardHeader>
          <CardContent className={editing ? 'space-y-5' : 'grid grid-cols-1 gap-5 sm:grid-cols-2'}>
            {editing ? (
              <>
                {groupDraftBands(draft!.bands).map((g) => (
                  <EditableBandTable
                    key={g.metric}
                    group={g}
                    isCustom={draft!.newMetrics.some((m) => m.key === g.metric)}
                    onPatch={patchBand}
                    onAdd={addBand}
                    onRemove={removeBand}
                    onRename={renameMetric}
                    onRetype={retypeMetric}
                  />
                ))}
                <Button variant="secondary" onClick={addMetric}>
                  <Plus className="h-4 w-4" /> Add metric
                </Button>
              </>
            ) : (
              Object.entries(bandsByMetric).map(([metric, bands]) => (
                <RubricBandTable
                  key={metric}
                  metricName={bands[0]?.displayName ?? metric}
                  inputType={bands[0]?.inputType ?? 'COUNT'}
                  bands={bands}
                />
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {versions && !editing && (
        <Card>
          <CardHeader><CardTitle>Versions</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <thead>
                <tr>
                  <Th>Label</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Evaluations scored</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <Td className="font-medium text-slate-700">{v.versionLabel}</Td>
                    <Td>
                      {v.isActive ? (
                        <Badge className="bg-score-good-bg text-score-good">Active</Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-500">Inactive</Badge>
                      )}
                    </Td>
                    <Td className="tabnum text-right text-slate-500">{v.evaluationsCount}</Td>
                    <Td className="text-right">
                      {canEdit && !v.isActive && (
                        <Button variant="ghost" onClick={() => activateVersion.mutate(v.id)} loading={activateVersion.isPending}>
                          Activate
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={saveOpen} onClose={() => setSaveOpen(false)}>
        <CardHeader><CardTitle>Save rubric changes</CardTitle></CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-slate-500">
            Your edits are saved as a new <strong>active</strong> rubric version. Give it a label:
          </p>
          <Label>Version label</Label>
          <Input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g. 2026-v2" />
          <FieldError>{saveError}</FieldError>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button onClick={() => newLabel && save.mutate(newLabel)} loading={save.isPending}>
              <CheckCircle2 className="h-4 w-4" /> Save &amp; activate
            </Button>
          </div>
        </CardContent>
      </Dialog>
    </div>
  );
}

// ---------- editable sub-components ----------

function NumCell({ value, onChange, suffix, allowEmpty }: { value: number | null; onChange: (v: number | null) => void; suffix?: string; allowEmpty?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Input
        type="number"
        step="any"
        className="w-20 py-1 text-right"
        value={value === null || value === undefined || Number.isNaN(value) ? '' : value}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') return onChange(allowEmpty ? null : 0);
          onChange(Number(raw));
        }}
      />
      {suffix && <span className="text-xs text-slate-400">{suffix}</span>}
    </span>
  );
}

interface DraftBandGroup { metric: MetricKey; displayName: string; inputType: string; items: Array<{ band: DraftBand; index: number }> }

function groupDraftBands(bands: DraftBand[]): DraftBandGroup[] {
  // METRIC_ORDER first, then any other metric keys in first-seen order — never drop custom metrics.
  const seen = new Set<string>(METRIC_ORDER as string[]);
  const order: MetricKey[] = [...METRIC_ORDER];
  for (const b of bands) if (!seen.has(b.metric as string)) { seen.add(b.metric as string); order.push(b.metric); }

  const out: DraftBandGroup[] = [];
  for (const metric of order) {
    const items = bands
      .map((band, index) => ({ band, index }))
      .filter((x) => x.band.metric === metric);
    if (items.length) out.push({ metric, displayName: items[0]!.band.displayName, inputType: items[0]!.band.inputType, items });
  }
  return out;
}

function EditableBandTable({
  group,
  isCustom,
  onPatch,
  onAdd,
  onRemove,
  onRename,
  onRetype,
}: {
  group: DraftBandGroup;
  isCustom: boolean;
  onPatch: (i: number, key: keyof DraftBand, v: number | null) => void;
  onAdd: (metric: MetricKey, displayName: string, inputType: string) => void;
  onRemove: (i: number) => void;
  onRename: (key: string, displayName: string) => void;
  onRetype: (key: string, inputType: 'COUNT' | 'HOURS') => void;
}) {
  const isHours = group.inputType === 'HOURS';
  return (
    <div>
      {isCustom ? (
        <div className="mb-1.5 flex items-center gap-2">
          <Input
            className="w-48 py-1 text-sm font-semibold"
            value={group.displayName}
            onChange={(e) => onRename(group.metric as string, e.target.value)}
            placeholder="Metric name"
          />
          <div className="inline-flex overflow-hidden rounded-md border border-slate-200 text-xs">
            <button
              type="button"
              className={`px-2 py-1 ${!isHours ? 'bg-brand-100 text-brand-700' : 'text-slate-500'}`}
              onClick={() => onRetype(group.metric as string, 'COUNT')}
            >
              Count
            </button>
            <button
              type="button"
              className={`px-2 py-1 ${isHours ? 'bg-brand-100 text-brand-700' : 'text-slate-500'}`}
              onClick={() => onRetype(group.metric as string, 'HOURS')}
            >
              Hours
            </button>
          </div>
        </div>
      ) : (
        <p className="mb-1.5 text-sm font-semibold text-slate-700">
          {group.displayName} <span className="text-xs font-normal text-slate-400">({isHours ? 'minutes delayed' : 'count'})</span>
        </p>
      )}
      <Table>
        <thead>
          <tr>
            <Th>Min</Th>
            <Th>Max (blank = ∞)</Th>
            <Th className="text-right">Score %</Th>
            <Th className="w-8"></Th>
          </tr>
        </thead>
        <tbody>
          {group.items.map(({ band, index }) => (
            <tr key={index}>
              <Td><NumCell value={band.minValue} onChange={(v) => onPatch(index, 'minValue', v)} /></Td>
              <Td><NumCell value={band.maxValue} allowEmpty onChange={(v) => onPatch(index, 'maxValue', v)} /></Td>
              <Td className="text-right"><NumCell value={band.scorePct} suffix="%" onChange={(v) => onPatch(index, 'scorePct', v ?? 0)} /></Td>
              <Td className="text-right">
                <Button
                  variant="ghost"
                  className="px-1.5 py-1 text-slate-400 hover:text-score-bad"
                  title="Remove band"
                  onClick={() => onRemove(index)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Button
        variant="ghost"
        className="mt-1.5 px-2 py-1 text-xs"
        onClick={() => onAdd(group.metric, group.displayName, group.inputType)}
      >
        <Plus className="h-3.5 w-3.5" /> Add band
      </Button>
    </div>
  );
}

function EditableWeights({
  draft,
  onWeight,
  onFormula,
  onAddKra,
  onRename,
}: {
  draft: Draft;
  onWeight: (i: number, v: number) => void;
  onFormula: (i: number, key: 'shopPct' | 'secondaryPct', v: number) => void;
  onAddKra: (level: DetailerLevel, choice: string) => void;
  onRename: (key: string, name: string) => void;
}) {
  // KRA label: prefer a metric's displayName (from bands or new aspects), else the bare key.
  const nameOf: Record<string, string> = {};
  for (const b of draft.bands) if (b.displayName) nameOf[b.metric as string] = b.displayName;
  for (const m of draft.newMetrics) nameOf[m.key] = m.displayName;
  // New (custom) metrics can be renamed inline; built-in KRAs keep a static label.
  const customKeys = new Set(draft.newMetrics.map((m) => m.key));
  // Every metric that exists in this draft (for the per-level "Add KRA" picker).
  const allMetrics: { key: string; label: string }[] = [];
  const seenMetric = new Set<string>();
  for (const b of draft.bands) {
    const k = b.metric as string;
    if (!seenMetric.has(k)) { seenMetric.add(k); allMetrics.push({ key: k, label: nameOf[k] ?? k }); }
  }
  for (const m of draft.newMetrics) {
    if (!seenMetric.has(m.key)) { seenMetric.add(m.key); allMetrics.push({ key: m.key, label: m.displayName }); }
  }
  return (
    <div className="space-y-5">
      {LEVELS.map((lvl) => {
        const items = draft.weights.map((w, index) => ({ w, index })).filter((x) => x.w.detailerLevel === lvl);
        if (items.length === 0) return null;
        const sum = items.reduce((s, x) => s + (Number.isFinite(x.w.weightPct) ? x.w.weightPct : 0), 0);
        const fIdx = draft.formulas.findIndex((f) => f.detailerLevel === lvl);
        const formula = fIdx >= 0 ? draft.formulas[fIdx] : undefined;
        return (
          <div key={lvl}>
            <div className="mb-1 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">{LEVEL_LABEL[lvl]}</p>
              <span className="text-xs text-slate-400">per-drawing Σ {Math.round(sum * 10) / 10}%</span>
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>KRA</Th>
                  <Th className="text-right">Weightage %</Th>
                </tr>
              </thead>
              <tbody>
                {items.map(({ w, index }) => (
                  <tr key={`${lvl}-${w.metric}`}>
                    <Td className="font-medium text-slate-700">
                      {customKeys.has(w.metric as string) ? (
                        <Input
                          className="w-40 py-1"
                          value={nameOf[w.metric as string] ?? ''}
                          placeholder="e.g. QC3"
                          onChange={(e) => onRename(w.metric as string, e.target.value)}
                        />
                      ) : (
                        nameOf[w.metric as string] ?? w.metric
                      )}
                    </Td>
                    <Td className="text-right">
                      <NumCell value={w.weightPct} suffix="%" onChange={(v) => onWeight(index, v ?? 0)} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {/* Add a KRA to THIS level — an existing metric, or a brand-new one (e.g. QC3). */}
            <Select
              className="mt-2 w-full text-sm"
              value=""
              onChange={(e) => {
                if (e.target.value) onAddKra(lvl, e.target.value);
              }}
            >
              <option value="">+ Add KRA…</option>
              {allMetrics
                .filter((m) => !items.some((x) => (x.w.metric as string) === m.key))
                .map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              <option value="__new__">➕ New metric (e.g. QC3)…</option>
            </Select>
            {formula && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Yearly = shop ×</span>
                <NumCell value={formula.shopPct} suffix="%" onChange={(v) => onFormula(fIdx, 'shopPct', v ?? 0)} />
                <span>+ {formula.secondaryMetric ?? 'secondary'} ×</span>
                <NumCell value={formula.secondaryPct} suffix="%" onChange={(v) => onFormula(fIdx, 'secondaryPct', v ?? 0)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- read-only helpers ----------

function groupBands(bands: RubricBandView[]): Record<string, RubricBandView[]> {
  const map: Record<string, RubricBandView[]> = {};
  for (const b of bands) (map[b.metric] ??= []).push(b);
  // METRIC_ORDER first, then any other metric keys in first-seen order — never drop custom metrics.
  const order: string[] = [...(METRIC_ORDER as string[])];
  const seen = new Set<string>(order);
  for (const b of bands) if (!seen.has(b.metric as string)) { seen.add(b.metric as string); order.push(b.metric as string); }
  const sorted: Record<string, RubricBandView[]> = {};
  for (const k of order) if (map[k]) sorted[k] = map[k];
  return sorted;
}

function WeightsTable({ active }: { active: RubricView }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Level</Th>
          <Th>KRA</Th>
          <Th className="text-right">Weightage</Th>
        </tr>
      </thead>
      <tbody>
        {LEVELS.flatMap((lvl) =>
          active.weights
            .filter((w: RubricWeightView) => w.detailerLevel === lvl)
            .map((w: RubricWeightView, i: number) => (
              <tr key={`${lvl}-${w.metric}`}>
                <Td className="text-slate-500">{i === 0 ? LEVEL_LABEL[lvl] : ''}</Td>
                <Td className="font-medium text-slate-700">{w.metric}</Td>
                <Td className="tabnum text-right">{pct(w.weightage)}</Td>
              </tr>
            )),
        )}
      </tbody>
    </Table>
  );
}

/** Suggest the next version label: bump a trailing number, else append -v2. */
function bumpLabel(label: string): string {
  const m = label.match(/^(.*?)(\d+)$/);
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  return `${label}-v2`;
}
