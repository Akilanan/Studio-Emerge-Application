import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, TrendingUp } from 'lucide-react';
import { SalesTabs } from '@/components/SalesTabs';
import { SalesApi, UsersApi, apiError } from '@/lib/api';
import type { AppUser, SalesOpportunity, SalesStage, SalesSummary } from '@/lib/types';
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
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

const STAGES: SalesStage[] = ['NEW', 'QUALIFIED', 'QUOTED', 'WON', 'LOST'];
const STAGE_LABEL: Record<SalesStage, string> = {
  NEW: 'New',
  QUALIFIED: 'Qualified',
  QUOTED: 'Quoted',
  WON: 'Won',
  LOST: 'Lost',
};
const STAGE_BADGE: Record<SalesStage, string> = {
  NEW: 'bg-slate-100 text-slate-600',
  QUALIFIED: 'bg-brand-50 text-brand-700',
  QUOTED: 'bg-score-warn-bg text-score-warn',
  WON: 'bg-score-good-bg text-score-good',
  LOST: 'bg-score-bad-bg text-score-bad',
};

const CURRENCY_SYMBOL: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'د.إ' };
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

/** Format a value as its currency (default INR / ₹) with thousands separators; "—" when null. */
function formatMoney(value: number | null | undefined, currency?: string | null): string {
  if (value === null || value === undefined) return '—';
  const code = currency || 'INR';
  const symbol = CURRENCY_SYMBOL[code] ?? `${code} `;
  return `${symbol}${value.toLocaleString('en-IN')}`;
}

interface SalesForm {
  title: string;
  client: string;
  contactName: string;
  contactEmail: string;
  estimatedValue: string;
  currency: string;
  stage: SalesStage;
  ownerId: string;
  expectedCloseDate: string;
  lostReason: string;
  notes: string;
}

const EMPTY_FORM: SalesForm = {
  title: '',
  client: '',
  contactName: '',
  contactEmail: '',
  estimatedValue: '',
  currency: 'INR',
  stage: 'NEW',
  ownerId: '',
  expectedCloseDate: '',
  lostReason: '',
  notes: '',
};

function fromOpportunity(o: SalesOpportunity): SalesForm {
  return {
    title: o.title,
    client: o.client ?? '',
    contactName: o.contactName ?? '',
    contactEmail: o.contactEmail ?? '',
    estimatedValue: o.estimatedValue === null ? '' : String(o.estimatedValue),
    currency: o.currency ?? 'INR',
    stage: o.stage,
    ownerId: o.ownerId ?? '',
    expectedCloseDate: o.expectedCloseDate ? o.expectedCloseDate.slice(0, 10) : '',
    lostReason: o.lostReason ?? '',
    notes: o.notes ?? '',
  };
}

/** Turn a form into an API body (empty strings -> null). */
function toBody(form: SalesForm) {
  const trimmedValue = form.estimatedValue.trim();
  return {
    title: form.title.trim(),
    client: form.client.trim() || null,
    contactName: form.contactName.trim() || null,
    contactEmail: form.contactEmail.trim() || null,
    estimatedValue: trimmedValue === '' ? null : Number(trimmedValue),
    currency: form.currency || null,
    stage: form.stage,
    ownerId: form.ownerId || null,
    expectedCloseDate: form.expectedCloseDate || null,
    lostReason: form.stage === 'LOST' ? form.lostReason.trim() || null : null,
    notes: form.notes.trim() || null,
  };
}

export function SalesPage() {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<SalesOpportunity | null>(null);

  const { data: opps, isLoading } = useQuery({ queryKey: ['sales'], queryFn: () => SalesApi.list() });
  const { data: summary } = useQuery({ queryKey: ['sales-summary'], queryFn: () => SalesApi.summary() });
  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: () => UsersApi.list() });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['sales'] });
    qc.invalidateQueries({ queryKey: ['sales-summary'] });
  };

  const grouped = useMemo(() => {
    const map: Record<SalesStage, SalesOpportunity[]> = { NEW: [], QUALIFIED: [], QUOTED: [], WON: [], LOST: [] };
    for (const o of opps ?? []) map[o.stage].push(o);
    return map;
  }, [opps]);

  const hasData = (opps?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-800">Sales Tracker</h1>
        <p className="text-sm text-slate-400">Track opportunities from first contact through to won or lost.</p>
      </div>
      <SalesTabs />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> New opportunity
        </Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Open pipeline value" value={formatMoney(summary?.openPipelineValue ?? 0)} />
        <KpiCard label="Open opportunities" value={String(summary?.openCount ?? 0)} />
        <KpiCard
          label="Won"
          value={String(summary?.won.count ?? 0)}
          hint={summary ? formatMoney(summary.won.value) : undefined}
          valueClass="text-score-good"
        />
        <KpiCard label="Win rate" value={formatWinRate(summary)} />
      </div>

      {/* Pipeline */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {STAGES.map((s) => (
            <Card key={s}>
              <CardContent className="space-y-2 pt-5">
                {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : !hasData ? (
        <Card>
          <CardContent className="pt-5">
            <EmptyState
              title="No opportunities yet"
              hint="Add your first opportunity to start tracking the pipeline."
              action={<Button onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" /> New opportunity</Button>}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {STAGES.map((stage) => {
            const list = grouped[stage];
            const total = list.reduce((s, o) => s + (o.estimatedValue ?? 0), 0);
            return (
              <div key={stage} className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <Badge className={STAGE_BADGE[stage]}>{STAGE_LABEL[stage]}</Badge>
                  <span className="text-xs text-slate-400">
                    {list.length} · {formatMoney(total)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-2 px-2 pb-2">
                  {list.length === 0 ? (
                    <p className="px-1 py-3 text-center text-xs text-slate-300">No opportunities</p>
                  ) : (
                    list.map((o) => (
                      <button
                        key={o.id}
                        onClick={() => setEditing(o)}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50/40"
                      >
                        <p className="truncate text-sm font-medium text-slate-700">{o.title}</p>
                        {o.client && <p className="truncate text-xs text-slate-400">{o.client}</p>}
                        <p className="tabnum mt-1.5 text-sm font-semibold text-slate-800">
                          {formatMoney(o.estimatedValue, o.currency)}
                        </p>
                        {o.meetingDate && (
                          <p className="tabnum mt-1 text-xs text-slate-400">
                            Meeting: {formatDate(o.meetingDate)}
                          </p>
                        )}
                        {(o.statusNote ?? o.notes) && (
                          <p className="mt-1 text-xs text-slate-500">
                            <span className="font-semibold text-slate-400">Remarks: </span>
                            <span className="whitespace-pre-wrap">{o.statusNote ?? o.notes}</span>
                          </p>
                        )}
                        <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                          <span className="truncate">{o.ownerName ?? '—'}</span>
                          <span className="shrink-0 pl-2">{formatDate(o.expectedCloseDate)}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SalesDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        users={users}
        onSaved={invalidate}
      />
      <SalesDialog
        open={!!editing}
        opportunity={editing}
        onClose={() => setEditing(null)}
        users={users}
        onSaved={invalidate}
        canDelete={isAdmin}
      />
    </div>
  );
}

function formatWinRate(summary: SalesSummary | undefined): string {
  // API returns winRate as a percent (e.g. 66.7), not a 0..1 fraction.
  if (!summary || summary.winRate === null) return '—';
  return `${summary.winRate}%`;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

function KpiCard({ label, value, hint, valueClass }: { label: string; value: string; hint?: string; valueClass?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
        <p className={cn('tabnum mt-1 text-2xl font-bold', valueClass ?? 'text-slate-800')}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function SalesDialog({
  open,
  opportunity,
  onClose,
  users,
  onSaved,
  canDelete = false,
}: {
  open: boolean;
  opportunity?: SalesOpportunity | null;
  onClose: () => void;
  users: AppUser[];
  onSaved: () => void;
  canDelete?: boolean;
}) {
  const isEdit = !!opportunity;
  const [form, setForm] = useState<SalesForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Re-seed the form whenever a different record (or the add dialog) opens.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = opportunity?.id ?? (open ? '__new__' : null);
  if (open && seedKey !== seededFor) {
    setForm(opportunity ? fromOpportunity(opportunity) : EMPTY_FORM);
    setError(null);
    setSeededFor(seedKey);
  }

  const close = () => {
    setSeededFor(null);
    setConfirmDelete(false);
    onClose();
  };

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof toBody>) =>
      isEdit ? SalesApi.update(opportunity!.id, body) : SalesApi.create(body),
    onSuccess: () => {
      onSaved();
      toast.success(isEdit ? 'Opportunity updated' : 'Opportunity created');
      close();
    },
    onError: (err) => setError(apiError(err)),
  });

  const remove = useMutation({
    mutationFn: () => SalesApi.remove(opportunity!.id),
    onSuccess: () => {
      onSaved();
      toast.success('Opportunity deleted');
      close();
    },
    onError: (err) => {
      setConfirmDelete(false);
      toast.error('Could not delete opportunity', apiError(err));
    },
  });

  const set = <K extends keyof SalesForm>(k: K, v: SalesForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <>
      <Dialog open={open} onClose={close}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-brand-600" />
            {isEdit ? 'Edit opportunity' : 'New opportunity'}
          </CardTitle>
        </CardHeader>
        <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
          <div>
            <Label>Title</Label>
            <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Tower B detailing package" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Client</Label>
              <Input value={form.client} onChange={(e) => set('client', e.target.value)} placeholder="Company" />
            </div>
            <div>
              <Label>Owner</Label>
              <Select value={form.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
                <option value="">— unassigned —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Contact name</Label>
              <Input value={form.contactName} onChange={(e) => set('contactName', e.target.value)} placeholder="Person" />
            </div>
            <div>
              <Label>Contact email</Label>
              <Input type="email" value={form.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} placeholder="name@company.com" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label>Estimated value</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.estimatedValue}
                onChange={(e) => set('estimatedValue', e.target.value)}
                placeholder="0"
              />
            </div>
            <div>
              <Label>Currency</Label>
              <Select value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Stage</Label>
              <Select value={form.stage} onChange={(e) => set('stage', e.target.value as SalesStage)}>
                {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
              </Select>
            </div>
            <div>
              <Label>Expected close date</Label>
              <Input type="date" value={form.expectedCloseDate} onChange={(e) => set('expectedCloseDate', e.target.value)} />
            </div>
          </div>
          {form.stage === 'LOST' && (
            <div>
              <Label>Lost reason</Label>
              <Input value={form.lostReason} onChange={(e) => set('lostReason', e.target.value)} placeholder="Why was this lost?" />
            </div>
          )}
          <div>
            <Label>Notes</Label>
            <Input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional notes" />
          </div>
          <FieldError>{error}</FieldError>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div>
              {isEdit && canDelete && (
                <Button variant="ghost" className="text-score-bad" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button
                onClick={() => save.mutate(toBody(form))}
                loading={save.isPending}
                disabled={form.title.trim().length < 2}
              >
                {isEdit ? 'Save changes' : 'Create opportunity'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete "${opportunity?.title ?? ''}"?`}
        description="This permanently removes the opportunity. This cannot be undone."
        confirmLabel="Delete opportunity"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
