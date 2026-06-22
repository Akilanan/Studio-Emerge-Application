import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { EmployeesApi, HolidaysApi, LeaveApi, apiError } from '@/lib/api';
import type { Employee, Holiday, LeaveBalance, LeaveBucket, LeaveRequest, LeaveStatus, LeaveType } from '@/lib/types';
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
  Label,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';
import { LeaveTabs } from '@/components/LeaveTabs';

// Permission lives on its own page now; this page handles day-based leave only.
// Casual/Sick/Earned (12/12/12) + Unpaid (LOP). ANNUAL/PERMISSION are legacy and not selectable.
// Real Studio Emerge Leave Card uses Sick (SL) + Earned (EL) + LOP. Casual is legacy/dormant.
const LEAVE_TYPES: LeaveType[] = ['SICK', 'EARNED', 'UNPAID'];
const TYPE_LABEL: Record<LeaveType, string> = {
  CASUAL: 'Casual',
  SICK: 'Sick',
  EARNED: 'Earned',
  UNPAID: 'Unpaid (LOP)',
  ANNUAL: 'Annual',
  PERMISSION: 'Permission',
};
const TYPE_BADGE: Record<LeaveType, string> = {
  CASUAL: 'bg-blue-100 text-blue-700',
  SICK: 'bg-amber-100 text-amber-700',
  EARNED: 'bg-brand-50 text-brand-700',
  UNPAID: 'bg-slate-100 text-slate-500',
  ANNUAL: 'bg-brand-50 text-brand-700',
  PERMISSION: 'bg-brand-50 text-brand-700',
};
const STATUS_LABEL: Record<LeaveStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
const STATUS_BADGE: Record<LeaveStatus, string> = {
  PENDING: 'bg-score-warn-bg text-score-warn',
  APPROVED: 'bg-score-good-bg text-score-good',
  REJECTED: 'bg-score-bad-bg text-score-bad',
  CANCELLED: 'bg-slate-100 text-slate-500',
};

const PERMISSION_MAX_HOURS = 2;

/** A small list of selectable calendar years around the current one. */
function leaveYearOptions(span = 3): number[] {
  const base = new Date().getUTCFullYear();
  return Array.from({ length: span }, (_, i) => base - (span - 1) + i);
}

/** Render an ISO date (yyyy-mm-dd or full ISO) as "12 Jun 2026". */
function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Days vs hours summary for a request row. */
function amountLabel(r: LeaveRequest): string {
  if (r.type === 'PERMISSION') return `${r.hours} h`;
  return `${r.days} d`;
}

export function LeavePage() {
  const qc = useQueryClient();
  const { user, canEdit, isAdmin } = useAuth();
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [requestOpen, setRequestOpen] = useState(false);
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null);

  const { data: requests, isLoading } = useQuery({
    queryKey: ['leave', year],
    queryFn: () => LeaveApi.list({ year }),
  });

  // Permission lives on its own page; this page shows day-based leave only.
  const leaveRequests = useMemo(() => (requests ?? []).filter((r) => r.type !== 'PERMISSION'), [requests]);

  const { data: balance } = useQuery({
    queryKey: ['leave-balance', user?.employeeId, year],
    queryFn: () => LeaveApi.balance(user!.employeeId!, year),
    enabled: !!user?.employeeId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['leave'] });
    qc.invalidateQueries({ queryKey: ['leave-balance'] });
  };

  const decide = useMutation({
    mutationFn: (v: { id: string; status: 'APPROVED' | 'REJECTED'; decisionNote?: string }) =>
      LeaveApi.decide(v.id, v.status, v.decisionNote),
    onSuccess: (_r, v) => {
      invalidate();
      setRejecting(null);
      toast.success(v.status === 'APPROVED' ? 'Request approved' : 'Request rejected');
    },
    onError: (e) => toast.error('Could not update request', apiError(e)),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => LeaveApi.cancel(id),
    onSuccess: () => {
      invalidate();
      toast.success('Request cancelled');
    },
    onError: (e) => toast.error('Could not cancel request', apiError(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Leave</h1>
          <p className="text-sm text-slate-400">Request casual, sick, earned or unpaid leave — full day, forenoon or afternoon — and track approvals.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setRequestOpen(true)}>
            <CalendarPlus className="h-4 w-4" /> Request leave
          </Button>
          <Select className="w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {leaveYearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
      </div>

      <LeaveTabs />

      {user?.employeeId && <BalanceCard balance={balance} />}

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : leaveRequests.length === 0 ? (
            <EmptyState
              title="No leave for this year"
              hint="Use “Request leave” to file one, or pick another year."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  {canEdit && <Th>Employee</Th>}
                  <Th>Type</Th>
                  <Th>Dates</Th>
                  <Th>Amount</Th>
                  <Th>Reason</Th>
                  <Th>Status</Th>
                  <Th>Reviewed by</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {leaveRequests.map((r) => {
                  const isMine = !!user?.employeeId && r.employeeId === user.employeeId;
                  const canDecide = canEdit && r.status === 'PENDING';
                  const canCancel = isMine && r.status === 'PENDING';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      {canEdit && (
                        <Td>
                          <div className="font-medium text-slate-700">
                            {r.employeeName ?? <span className="text-slate-300">—</span>}
                            {isMine && <span className="ml-1 text-xs text-slate-400">(you)</span>}
                          </div>
                        </Td>
                      )}
                      <Td>
                        <Badge className={TYPE_BADGE[r.type]}>{TYPE_LABEL[r.type]}</Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-slate-500">
                        {fmtDate(r.startDate)}
                        {r.endDate && r.endDate !== r.startDate ? <span className="text-slate-300"> – </span> : null}
                        {r.endDate && r.endDate !== r.startDate ? fmtDate(r.endDate) : null}
                      </Td>
                      <Td className="tabnum whitespace-nowrap text-slate-600">{amountLabel(r)}</Td>
                      <Td className="max-w-[16rem] text-slate-500">
                        {r.reason ? <span className="line-clamp-2">{r.reason}</span> : <span className="text-slate-300">—</span>}
                      </Td>
                      <Td>
                        <Badge className={STATUS_BADGE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                      </Td>
                      <Td className="text-slate-500">
                        {r.reviewedBy ? (
                          <span title={r.decisionNote ?? undefined}>{r.reviewedBy}</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </Td>
                      <Td className="text-right">
                        <div className="flex justify-end gap-1">
                          {canDecide && (
                            <>
                              <Button
                                variant="ghost"
                                className="h-8 text-score-good"
                                loading={decide.isPending && decide.variables?.id === r.id && decide.variables?.status === 'APPROVED'}
                                onClick={() => decide.mutate({ id: r.id, status: 'APPROVED' })}
                              >
                                <Check className="h-4 w-4" /> Approve
                              </Button>
                              <Button variant="ghost" className="h-8 text-score-bad" onClick={() => setRejecting(r)}>
                                <X className="h-4 w-4" /> Reject
                              </Button>
                            </>
                          )}
                          {canCancel && (
                            <Button
                              variant="ghost"
                              className="h-8"
                              loading={cancel.isPending && cancel.variables === r.id}
                              onClick={() => cancel.mutate(r.id)}
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <HolidayCard isAdmin={isAdmin} />

      <RequestDialog open={requestOpen} onClose={() => setRequestOpen(false)} year={year} onCreated={invalidate} />
      <RejectDialog
        request={rejecting}
        loading={decide.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={(note) => rejecting && decide.mutate({ id: rejecting.id, status: 'REJECTED', decisionNote: note || undefined })}
      />
    </div>
  );
}

function BalanceCard({ balance }: { balance: LeaveBalance | undefined }) {
  if (!balance) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">My balance</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        </CardContent>
      </Card>
    );
  }
  const elHint = balance.earned.carryForward
    ? `${balance.earned.used} used · +${balance.earned.carryForward} carried forward`
    : `${balance.earned.used} used · ${balance.earned.pending} pending`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">My balance · {balance.year}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <BucketStat label="Sick (SL)" bucket={balance.sick} valueClass="text-amber-700" />
          <BucketStat label="Earned (EL)" bucket={balance.earned} valueClass="text-brand-700" hint={elHint} />
          <Stat label="LOP (unpaid)" value={`${balance.unpaid.used} taken`} hint="No annual balance" valueClass="text-slate-600" />
        </div>
        {balance.prorated && (
          <p className="mt-3 text-xs text-slate-400">
            Entitlement prorated to {Math.round(balance.prorationFactor * 100)}% of the year based on date of joining.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** One balance tile: "Sick — 9 of 12 left" with a "3 used · 0 pending" hint. */
function BucketStat({ label, bucket, valueClass, hint }: { label: string; bucket: LeaveBucket; valueClass?: string; hint?: string }) {
  return (
    <Stat
      label={label}
      value={`${bucket.remaining} of ${bucket.entitlement} left`}
      hint={hint ?? `${bucket.used} used · ${bucket.pending} pending`}
      valueClass={valueClass}
    />
  );
}

function Stat({ label, value, hint, valueClass }: { label: string; value: string; hint?: string; valueClass?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`tabnum mt-1 text-2xl font-bold ${valueClass ?? 'text-slate-800'}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

type DayPart = 'FULL' | 'FORENOON' | 'AFTERNOON';

interface RequestForm {
  employeeId: string;
  type: LeaveType;
  dayPart: DayPart;
  startDate: string;
  endDate: string;
  days: string;
  hours: string;
  reason: string;
}

function RequestDialog({
  open,
  onClose,
  year,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  onCreated: () => void;
}) {
  const { canEdit } = useAuth();
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const empty: RequestForm = { employeeId: '', type: 'SICK', dayPart: 'FULL', startDate: today, endDate: today, days: '1', hours: '1', reason: '' };
  const [form, setForm] = useState<RequestForm>(empty);
  const [error, setError] = useState<string | null>(null);

  // Managers may file on behalf of an employee; the picker is only loaded for them.
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
    enabled: open && canEdit,
  });

  const isPermission = form.type === 'PERMISSION';

  const create = useMutation({
    mutationFn: () =>
      LeaveApi.create({
        employeeId: canEdit && form.employeeId ? form.employeeId : undefined,
        type: form.type,
        startDate: form.startDate,
        // A half-day (forenoon/afternoon) is a single date; only a FULL-day request spans a range.
        endDate: isPermission || form.dayPart !== 'FULL' ? form.startDate : form.endDate,
        days: isPermission ? undefined : form.dayPart === 'FULL' ? Number(form.days) : 0.5,
        hours: isPermission ? Number(form.hours) : undefined,
        dayPart: form.dayPart,
        reason: form.reason.trim() || undefined,
      }),
    onSuccess: () => {
      onCreated();
      close();
      toast.success('Request submitted', 'It is now pending approval.');
    },
    onError: (err) => setError(apiError(err)),
  });

  const set = <K extends keyof RequestForm>(k: K, v: RequestForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const close = () => {
    setForm(empty);
    setError(null);
    onClose();
  };

  const hoursNum = Number(form.hours);
  const daysNum = Number(form.days);
  const invalid =
    !form.startDate ||
    (isPermission
      ? !(hoursNum > 0 && hoursNum <= PERMISSION_MAX_HOURS)
      : form.dayPart !== 'FULL'
        ? false
        : !form.endDate || form.endDate < form.startDate || !(daysNum > 0));

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><CalendarPlus className="h-5 w-5 text-brand-600" /> Request leave</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canEdit && (
          <div>
            <Label>On behalf of (optional)</Label>
            <Select value={form.employeeId} onChange={(e) => set('employeeId', e.target.value)}>
              <option value="">— myself —</option>
              {employees.map((e: Employee) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </Select>
            <p className="mt-1 text-xs text-slate-400">Leave blank to file for yourself.</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Type</Label>
            <Select value={form.type} onChange={(e) => set('type', e.target.value as LeaveType)}>
              {LEAVE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
          </div>
          {isPermission ? (
            <div>
              <Label>Hours (max {PERMISSION_MAX_HOURS})</Label>
              <Input
                type="number"
                min={0.5}
                max={PERMISSION_MAX_HOURS}
                step={0.5}
                value={form.hours}
                onChange={(e) => set('hours', e.target.value)}
              />
            </div>
          ) : (
            <div>
              <Label>Duration</Label>
              <Select value={form.dayPart} onChange={(e) => set('dayPart', e.target.value as DayPart)}>
                <option value="FULL">Full day(s)</option>
                <option value="FORENOON">Forenoon (½ — 1st half)</option>
                <option value="AFTERNOON">Afternoon (½ — 2nd half)</option>
              </Select>
            </div>
          )}
        </div>

        {!isPermission && form.dayPart === 'FULL' && (
          <div>
            <Label>Days (supports half-days)</Label>
            <Input type="number" min={0.5} step={0.5} value={form.days} onChange={(e) => set('days', e.target.value)} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{isPermission || form.dayPart !== 'FULL' ? 'Date' : 'Start date'}</Label>
            <Input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </div>
          {!isPermission && form.dayPart === 'FULL' && (
            <div>
              <Label>End date</Label>
              <Input type="date" value={form.endDate} min={form.startDate} onChange={(e) => set('endDate', e.target.value)} />
            </div>
          )}
        </div>

        <div>
          <Label>Reason (optional)</Label>
          <textarea
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            rows={3}
            value={form.reason}
            onChange={(e) => set('reason', e.target.value)}
            placeholder="Add context for the approver…"
          />
        </div>

        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={() => create.mutate()} loading={create.isPending} disabled={invalid}>
            Submit request
          </Button>
        </div>
        <p className="text-xs text-slate-400">Filing against the {year} balance year.</p>
      </CardContent>
    </Dialog>
  );
}

function RejectDialog({
  request,
  loading,
  onClose,
  onConfirm,
}: {
  request: LeaveRequest | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  if (!request) return null;
  const close = () => {
    setNote('');
    onClose();
  };
  return (
    <Dialog open={!!request} onClose={close} className="max-w-md">
      <CardHeader>
        <CardTitle>Reject request{request.employeeName ? ` — ${request.employeeName}` : ''}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Note (optional)</Label>
          <textarea
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why is this being rejected?"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="danger" loading={loading} onClick={() => onConfirm(note)}>
            Reject request
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

// ---- Holiday calendar -------------------------------------------------------

interface HolidayForm {
  date: string;
  name: string;
}

function HolidayCard({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Holiday | null>(null);

  const { data: holidays, isLoading } = useQuery({
    queryKey: ['holidays', year],
    queryFn: () => HolidaysApi.list(year),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['holidays', year] });

  const remove = useMutation({
    mutationFn: (id: string) => HolidaysApi.remove(id),
    onSuccess: () => {
      invalidate();
      setRemoving(null);
      toast.success('Holiday removed');
    },
    onError: (e) => toast.error('Could not remove holiday', apiError(e)),
  });

  const rows = holidays ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-base">Holiday calendar · {year}</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Add holiday
            </Button>
          )}
          <Select className="w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {leaveYearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
      </CardHeader>
      <CardContent className="pt-1">
        {isLoading ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No holidays for this year"
            hint={isAdmin ? 'Use “Add holiday” to add one, or pick another year.' : 'Pick another year, or check back later.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Weekday</Th>
                <Th>Name</Th>
                {isAdmin && <Th></Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <Td className="whitespace-nowrap text-slate-500">{fmtDate(h.date)}</Td>
                  <Td className="whitespace-nowrap text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      {h.weekday}
                      {h.weekend && <Badge className="bg-slate-100 text-slate-500">Weekend</Badge>}
                    </span>
                  </Td>
                  <Td className="font-medium text-slate-700">{h.name}</Td>
                  {isAdmin && (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" className="h-8" onClick={() => setEditing(h)}>
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button
                          variant="ghost"
                          className="h-8 text-score-bad"
                          loading={remove.isPending && remove.variables === h.id}
                          onClick={() => setRemoving(h)}
                        >
                          <Trash2 className="h-4 w-4" /> Delete
                        </Button>
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>

      {isAdmin && (
        <>
          <HolidayDialog open={adding} year={year} onClose={() => setAdding(false)} onSaved={invalidate} />
          <HolidayDialog
            open={!!editing}
            year={year}
            holiday={editing}
            onClose={() => setEditing(null)}
            onSaved={invalidate}
          />
          <ConfirmDialog
            open={!!removing}
            title="Delete holiday?"
            description={removing ? `“${removing.name}” on ${fmtDate(removing.date)} will be removed.` : undefined}
            confirmLabel="Delete"
            loading={remove.isPending}
            onConfirm={() => removing && remove.mutate(removing.id)}
            onClose={() => setRemoving(null)}
          />
        </>
      )}
    </Card>
  );
}

function HolidayDialog({
  open,
  year,
  holiday,
  onClose,
  onSaved,
}: {
  open: boolean;
  year: number;
  holiday?: Holiday | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!holiday;
  const [form, setForm] = useState<HolidayForm>({ date: '', name: '' });
  const [error, setError] = useState<string | null>(null);
  // Re-seed the form whenever the dialog opens (for the row being edited, or a blank add form).
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = open ? holiday?.id ?? 'new' : null;
  if (seedKey !== seededFor) {
    setSeededFor(seedKey);
    setForm({ date: holiday?.date?.slice(0, 10) ?? '', name: holiday?.name ?? '' });
    setError(null);
  }

  const save = useMutation({
    mutationFn: () =>
      isEdit
        ? HolidaysApi.update(holiday!.id, { date: form.date, name: form.name.trim() })
        : HolidaysApi.create({ date: form.date, name: form.name.trim(), year }),
    onSuccess: () => {
      onSaved();
      onClose();
      toast.success(isEdit ? 'Holiday updated' : 'Holiday added');
    },
    onError: (e) => setError(apiError(e)),
  });

  const set = <K extends keyof HolidayForm>(k: K, v: HolidayForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const invalid = !form.date || !form.name.trim();

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md">
      <CardHeader>
        <CardTitle>{isEdit ? 'Edit holiday' : 'Add holiday'}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Date</Label>
          <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
        </div>
        <div>
          <Label>Name</Label>
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Republic Day" />
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={invalid}>
            {isEdit ? 'Save changes' : 'Add holiday'}
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
