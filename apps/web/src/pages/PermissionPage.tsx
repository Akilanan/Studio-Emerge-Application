import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, X } from 'lucide-react';
import { EmployeesApi, LeaveApi, apiError } from '@/lib/api';
import type { Employee, LeaveBalance, LeaveRequest } from '@/lib/types';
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
import { toast } from '@/components/ui/toaster';
import { LeaveTabs } from '@/components/LeaveTabs';

/** Fallback cap on hours per request when no balance is loaded yet. */
const DEFAULT_MAX_HOURS = 2;

/** A small list of selectable calendar years around the current one. */
function permissionYearOptions(span = 3): number[] {
  const base = new Date().getUTCFullYear();
  return Array.from({ length: span }, (_, i) => base - (span - 1) + i);
}

/** Render an ISO date (yyyy-mm-dd or full ISO) as "12 Jun 2026". */
function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function PermissionPage() {
  const qc = useQueryClient();
  const { user, canEdit } = useAuth();
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [requestOpen, setRequestOpen] = useState(false);
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null);

  const { data: requests, isLoading } = useQuery({
    queryKey: ['leave', year],
    queryFn: () => LeaveApi.list({ year }),
  });

  const { data: balance } = useQuery({
    queryKey: ['leave-balance', user?.employeeId, year],
    queryFn: () => LeaveApi.balance(user!.employeeId!, year),
    enabled: !!user?.employeeId,
  });

  // Permission is intra-day short time-off only: keep just those rows.
  const permissions = useMemo(
    () => (requests ?? []).filter((r) => r.type === 'PERMISSION'),
    [requests],
  );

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
      toast.success(v.status === 'APPROVED' ? 'Permission approved' : 'Permission rejected');
    },
    onError: (e) => toast.error('Could not update permission', apiError(e)),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => LeaveApi.cancel(id),
    onSuccess: () => {
      invalidate();
      toast.success('Permission cancelled');
    },
    onError: (e) => toast.error('Could not cancel permission', apiError(e)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Permission"
        subtitle="Short hourly time-off (separate from leave)."
        actions={
          <>
            <Button onClick={() => setRequestOpen(true)}>
              <Clock className="h-4 w-4" /> Request permission
            </Button>
            <Select className="w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {permissionYearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </>
        }
      />

      <LeaveTabs />

      {user?.employeeId && <BalanceKpis balance={balance} />}

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : permissions.length === 0 ? (
            <EmptyState
              title="No permissions for this year"
              hint="Use “Request permission” to file one, or pick another year."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  {canEdit && <Th>Employee</Th>}
                  <Th>Date</Th>
                  <Th>Hours</Th>
                  <Th>Reason</Th>
                  <Th>Status</Th>
                  <Th>Reviewed by</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {permissions.map((r) => {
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
                      <Td className="whitespace-nowrap text-slate-500">{fmtDate(r.startDate)}</Td>
                      <Td className="tabnum whitespace-nowrap text-slate-600">{r.hours} h</Td>
                      <Td className="max-w-[16rem] text-slate-500">
                        {r.reason ? <span className="line-clamp-2">{r.reason}</span> : <span className="text-slate-300">—</span>}
                      </Td>
                      <Td>
                        <StatusBadge status={r.status} />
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

      <RequestDialog
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        year={year}
        maxHoursEach={balance?.permission.maxHoursEach ?? DEFAULT_MAX_HOURS}
        remainingThisMonth={balance?.permission.remainingThisMonth ?? DEFAULT_MAX_HOURS}
        onCreated={invalidate}
      />
      <RejectDialog
        request={rejecting}
        loading={decide.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={(note) => rejecting && decide.mutate({ id: rejecting.id, status: 'REJECTED', decisionNote: note || undefined })}
      />
    </div>
  );
}

function BalanceKpis({ balance }: { balance: LeaveBalance | undefined }) {
  if (!balance) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
      </div>
    );
  }
  const { permission } = balance;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
      <KpiCard
        label="Remaining this month"
        value={`${permission.remainingThisMonth.toFixed(1)} of ${permission.hoursPerMonth} h`}
        hint="monthly permission cap"
        accent="text-brand-700"
      />
      <KpiCard label="Used this month" value={`${permission.hoursUsedThisMonth} h`} hint="hours taken this month" />
      <KpiCard label="Max per request" value={`${permission.maxHoursEach} h`} hint="cap on a single permission" />
    </div>
  );
}

interface RequestForm {
  employeeId: string;
  date: string;
  hours: string;
  reason: string;
}

function RequestDialog({
  open,
  onClose,
  year,
  maxHoursEach,
  remainingThisMonth,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  maxHoursEach: number;
  remainingThisMonth: number;
  onCreated: () => void;
}) {
  const { canEdit } = useAuth();
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const empty: RequestForm = { employeeId: '', date: today, hours: '1', reason: '' };
  const [form, setForm] = useState<RequestForm>(empty);
  const [error, setError] = useState<string | null>(null);

  // Managers may file on behalf of an employee; the picker is only loaded for them.
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
    enabled: open && canEdit,
  });

  const create = useMutation({
    mutationFn: () =>
      LeaveApi.create({
        employeeId: canEdit && form.employeeId ? form.employeeId : undefined,
        type: 'PERMISSION',
        startDate: form.date,
        endDate: form.date,
        hours: Number(form.hours),
        reason: form.reason.trim() || undefined,
      }),
    onSuccess: () => {
      onCreated();
      close();
      toast.success('Permission submitted', 'It is now pending approval.');
    },
    onError: (err) => setError(apiError(err)),
  });

  const set = <K extends keyof RequestForm>(k: K, v: RequestForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const close = () => {
    setForm(empty);
    setError(null);
    onClose();
  };

  // Cap a single request at the smaller of the per-request limit and what's left this month.
  const effectiveMax = Math.min(maxHoursEach, remainingThisMonth);
  const limitReached = remainingThisMonth <= 0;
  const hoursNum = Number(form.hours);
  const invalid = limitReached || !form.date || !(hoursNum > 0 && hoursNum <= effectiveMax);

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Clock className="h-5 w-5 text-brand-600" /> Request permission</CardTitle>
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
            <Label>Date</Label>
            <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
          </div>
          <div>
            <Label>Hours (max {effectiveMax})</Label>
            <Input
              type="number"
              min={0.5}
              max={effectiveMax}
              step={0.5}
              value={form.hours}
              onChange={(e) => set('hours', e.target.value)}
            />
          </div>
        </div>

        {limitReached ? (
          <p className="text-xs font-medium text-score-bad">Monthly permission limit reached (2 h)</p>
        ) : (
          <p className="text-xs text-slate-400">You have {remainingThisMonth} h of permission left this month.</p>
        )}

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
        <CardTitle>Reject permission{request.employeeName ? ` — ${request.employeeName}` : ''}</CardTitle>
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
            Reject permission
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
