import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Plus, Trash2 } from 'lucide-react';
import { EmployeesApi, EmploymentApi, apiError } from '@/lib/api';
import type { EmploymentEvent, EmploymentEventType, EmploymentStatus } from '@/lib/types';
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

const EVENT_TYPES: EmploymentEventType[] = [
  'PROBATION_START',
  'PROBATION_END',
  'CONFIRMATION',
  'SALARY_REVISION',
  'APPRAISAL',
  'PROMOTION',
  'ROLE_CHANGE',
  'NOTICE',
  'EXIT',
  'OTHER',
];

const EVENT_TYPE_LABEL: Record<EmploymentEventType, string> = {
  PROBATION_START: 'Probation start',
  PROBATION_END: 'Probation end',
  CONFIRMATION: 'Confirmation',
  SALARY_REVISION: 'Salary revision',
  APPRAISAL: 'Performance',
  PROMOTION: 'Promotion',
  ROLE_CHANGE: 'Role change',
  NOTICE: 'Notice',
  EXIT: 'Exit',
  OTHER: 'Other',
};

// Lifecycle-affecting events: creating one of these updates the employee's status (server-side).
const LIFECYCLE_TYPES = new Set<EmploymentEventType>(['PROBATION_START', 'CONFIRMATION', 'NOTICE', 'EXIT']);

const STATUS_LABEL: Record<EmploymentStatus, string> = {
  PROBATION: 'Probation',
  CONFIRMED: 'Confirmed',
  NOTICE: 'Notice',
  EXITED: 'Exited',
};
const STATUS_BADGE: Record<EmploymentStatus, string> = {
  PROBATION: 'bg-amber-100 text-amber-700',
  CONFIRMED: 'bg-score-good-bg text-score-good',
  NOTICE: 'bg-orange-100 text-orange-700',
  EXITED: 'bg-slate-100 text-slate-500',
};

function eventTypeLabel(type: EmploymentEventType): string {
  return EVENT_TYPE_LABEL[type] ?? type;
}

/** Format an ISO/yyyy-mm-dd date string for display. Em dash for empty. */
function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Format an amount + currency. ₹ symbol for INR. Em dash when no amount. */
function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const cur = currency ?? 'INR';
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(amount);
  if (cur === 'INR') return `₹${formatted}`;
  return `${formatted} ${cur}`;
}

export function EmploymentPage() {
  const [employeeId, setEmployeeId] = useState<string>('');
  const [addOpen, setAddOpen] = useState(false);
  const [confirmEvent, setConfirmEvent] = useState<EmploymentEvent | null>(null);
  const qc = useQueryClient();

  const { data: employees = [], isLoading: employeesLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
  });

  // Default to the first employee once the list arrives.
  useEffect(() => {
    if (!employeeId && employees.length > 0) setEmployeeId(employees[0].id);
  }, [employeeId, employees]);

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['employment-summary', employeeId],
    queryFn: () => EmploymentApi.summary(employeeId),
    enabled: !!employeeId,
  });

  const { data: events = [], isLoading: eventsLoading } = useQuery({
    queryKey: ['employment-events', employeeId],
    queryFn: () => EmploymentApi.events(employeeId),
    enabled: !!employeeId,
  });

  const sortedEvents = useMemo(
    () =>
      [...events].sort(
        (a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime(),
      ),
    [events],
  );

  const remove = useMutation({
    mutationFn: (id: string) => EmploymentApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employment-events', employeeId] });
      qc.invalidateQueries({ queryKey: ['employment-summary', employeeId] });
      setConfirmEvent(null);
      toast.success('Event deleted');
    },
    onError: (e) => toast.error('Could not delete event', apiError(e)),
  });

  const status = summary?.employmentStatus;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Employment &amp; Salary</h1>
          <p className="text-sm text-slate-400">
            HR timeline of probation, confirmation, salary revisions and exits per employee.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)} disabled={!employeeId}>
          <Plus className="h-4 w-4" /> Add event
        </Button>
      </div>

      <Card>
        <CardContent className="pt-5">
          <Label>Employee</Label>
          {employeesLoading ? (
            <Skeleton className="h-10 w-full max-w-sm" />
          ) : (
            <Select
              className="max-w-sm"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode})
                </option>
              ))}
            </Select>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Current status</CardTitle>
        </CardHeader>
        <CardContent>
          {summaryLoading || !summary ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-5 w-64" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Status</p>
                <div className="mt-1.5">
                  {status ? (
                    <Badge className={STATUS_BADGE[status]}>{STATUS_LABEL[status]}</Badge>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Join date</p>
                <p className="mt-1.5 text-sm text-slate-700">{formatDate(summary.joinDate)}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Current salary</p>
                <p className="mt-1.5 text-sm text-slate-700">
                  {summary.currentSalary && summary.currentSalary.amount !== null ? (
                    <>
                      {formatMoney(summary.currentSalary.amount, summary.currentSalary.currency)}{' '}
                      <span className="text-slate-400">since {formatDate(summary.currentSalary.since)}</span>
                    </>
                  ) : (
                    <span className="text-slate-400">No salary on record</span>
                  )}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          {eventsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : sortedEvents.length === 0 ? (
            <EmptyState
              title="No employment events yet"
              hint="Add a probation, confirmation, salary revision or other event to build this employee's timeline."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Type</Th>
                  <Th>Title</Th>
                  <Th>Amount</Th>
                  <Th>Notes</Th>
                  <Th>Recorded by</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {sortedEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <Td className="whitespace-nowrap text-slate-600">{formatDate(ev.effectiveDate)}</Td>
                    <Td>
                      <Badge className="bg-brand-50 text-brand-700">{eventTypeLabel(ev.type)}</Badge>
                    </Td>
                    <Td className="text-slate-700">{ev.title || <span className="text-slate-300">—</span>}</Td>
                    <Td className="whitespace-nowrap text-slate-700">{formatMoney(ev.amount, ev.currency)}</Td>
                    <Td className="max-w-xs text-slate-500">
                      {ev.notes || <span className="text-slate-300">—</span>}
                    </Td>
                    <Td className="text-slate-400">{ev.recordedBy || <span className="text-slate-300">—</span>}</Td>
                    <Td className="text-right">
                      <Button
                        variant="ghost"
                        className="h-8 text-score-bad"
                        onClick={() => setConfirmEvent(ev)}
                        aria-label="Delete event"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AddEventDialog
        open={addOpen}
        employeeId={employeeId}
        onClose={() => setAddOpen(false)}
        onCreated={() => {
          qc.invalidateQueries({ queryKey: ['employment-events', employeeId] });
          qc.invalidateQueries({ queryKey: ['employment-summary', employeeId] });
        }}
      />

      <ConfirmDialog
        open={!!confirmEvent}
        title="Delete this event?"
        description={
          confirmEvent
            ? `Removes the ${eventTypeLabel(confirmEvent.type).toLowerCase()} dated ${formatDate(confirmEvent.effectiveDate)}. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete event"
        loading={remove.isPending}
        onConfirm={() => confirmEvent && remove.mutate(confirmEvent.id)}
        onClose={() => setConfirmEvent(null)}
      />
    </div>
  );
}

interface EventForm {
  type: EmploymentEventType;
  effectiveDate: string;
  amount: string;
  currency: string;
  title: string;
  notes: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function AddEventDialog({
  open,
  employeeId,
  onClose,
  onCreated,
}: {
  open: boolean;
  employeeId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const emptyForm = (): EventForm => ({
    type: 'SALARY_REVISION',
    effectiveDate: todayIso(),
    amount: '',
    currency: 'INR',
    title: '',
    notes: '',
  });
  const [form, setForm] = useState<EventForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const create = useMutation({
    mutationFn: () => {
      const amount = form.amount.trim() === '' ? undefined : Number(form.amount);
      return EmploymentApi.create({
        employeeId,
        type: form.type,
        effectiveDate: form.effectiveDate,
        amount: amount !== undefined && Number.isFinite(amount) ? amount : undefined,
        currency: amount !== undefined ? form.currency || 'INR' : undefined,
        title: form.title.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      onCreated();
      setForm(emptyForm());
      setError(null);
      onClose();
      toast.success('Event added', LIFECYCLE_TYPES.has(form.type) ? 'Employee status updated.' : undefined);
    },
    onError: (err) => setError(apiError(err)),
  });

  // Show amount prominently for salary revisions, but allow it for any type.
  const amountHighlighted = form.type === 'SALARY_REVISION';

  const close = () => {
    setForm(emptyForm());
    setError(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarPlus className="h-5 w-5 text-brand-600" /> Add employment event
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Type</Label>
            <Select value={form.type} onChange={(e) => set('type', e.target.value as EmploymentEventType)}>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Effective date</Label>
            <Input type="date" value={form.effectiveDate} onChange={(e) => set('effectiveDate', e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>
              Amount {amountHighlighted ? '' : <span className="text-slate-400">(optional)</span>}
            </Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              value={form.amount}
              onChange={(e) => set('amount', e.target.value)}
              placeholder={amountHighlighted ? 'e.g. 45000' : 'Optional'}
            />
          </div>
          <div>
            <Label>Currency</Label>
            <Input value={form.currency} onChange={(e) => set('currency', e.target.value.toUpperCase().slice(0, 3))} placeholder="INR" />
          </div>
        </div>

        <div>
          <Label>Title</Label>
          <Input
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="e.g. Annual increment, Promotion to Senior"
          />
        </div>

        <div>
          <Label>Notes</Label>
          <textarea
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            rows={3}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Optional context for this event"
          />
        </div>

        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Creating a <span className="font-medium text-slate-600">Probation start</span>,{' '}
          <span className="font-medium text-slate-600">Confirmation</span>,{' '}
          <span className="font-medium text-slate-600">Notice</span> or{' '}
          <span className="font-medium text-slate-600">Exit</span> event automatically updates the employee's
          lifecycle status.
        </p>

        <FieldError>{error}</FieldError>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={!employeeId || !form.effectiveDate}
          >
            Add event
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
