import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  MessageSquarePlus,
  Pencil,
  PenLine,
} from 'lucide-react';
import { FeedbackTabs } from '@/components/FeedbackTabs';
import { EmployeesApi, FeedbackApi, apiError } from '@/lib/api';
import type { Employee, FeedbackEvent, FeedbackRecord } from '@/lib/types';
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
  Skeleton,
  StatusBadge,
} from '@/components/ui';
import { toast } from '@/components/ui/toaster';

/** Shared textarea styling — the UI kit ships an Input but no textarea. */
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Year-month key (e.g. "2026-06") used to group records into months. */
function monthKey(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Display label for a month key, e.g. "June 2026". */
function monthLabel(key: string): string {
  if (key === 'unknown') return 'Undated';
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, (m ?? 1) - 1, 1);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
}

/** Current month name, e.g. "June". */
function currentMonthName(): string {
  return new Date().toLocaleDateString(undefined, { month: 'long' });
}

/** First day of the current month as YYYY-MM-01. */
function firstOfCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

const ACTION_LABEL: Record<string, string> = {
  CREATED: 'Created',
  EDITED: 'Edited',
  RESPONDED: 'Employee responded',
  MANAGER_SIGNED: 'Manager signed',
  EMPLOYEE_SIGNED: 'Employee signed',
};

function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action.charAt(0) + action.slice(1).toLowerCase().replace(/_/g, ' ');
}

export function FeedbackPage() {
  const qc = useQueryClient();
  const { canEdit } = useAuth();
  const [selectedId, setSelectedId] = useState<string>('');
  const [newOpen, setNewOpen] = useState(false);

  const { data: employees = [], isLoading: employeesLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
  });

  // Default-select the first employee once the list arrives.
  useEffect(() => {
    if (!selectedId && employees.length > 0) setSelectedId(employees[0].id);
  }, [selectedId, employees]);

  const selected = employees.find((e) => e.id === selectedId) ?? null;

  const { data: records, isLoading: recordsLoading } = useQuery({
    queryKey: ['feedback', selectedId],
    queryFn: () => FeedbackApi.list(selectedId),
    enabled: !!selectedId,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['feedback', selectedId] });

  // Group the selected employee's records by month, newest month first.
  const months = useMemo(() => {
    const groups = new Map<string, FeedbackRecord[]>();
    for (const r of records ?? []) {
      const key = monthKey(r.date);
      const arr = groups.get(key);
      if (arr) arr.push(r);
      else groups.set(key, [r]);
    }
    return [...groups.entries()]
      .map(([key, recs]) => ({
        key,
        label: monthLabel(key),
        records: recs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
      }))
      .sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  }, [records]);

  return (
    <div className="space-y-5">
      <PageHeader title="Feedback" subtitle="Monthly performance conversations" />
      <FeedbackTabs />

      <div className="grid gap-5 md:grid-cols-[260px_1fr]">
        {/* LEFT: employee list */}
        <Card className="h-fit md:sticky md:top-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm uppercase tracking-wide text-slate-400">Employees</CardTitle>
          </CardHeader>
          <CardContent className="px-2 pb-2">
            {employeesLoading ? (
              <div className="space-y-2 px-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : employees.length === 0 ? (
              <p className="px-2 py-4 text-sm text-slate-400">No employees found.</p>
            ) : (
              <ul className="space-y-0.5">
                {employees.map((emp) => (
                  <li key={emp.id}>
                    <EmployeeRow
                      employee={emp}
                      selected={emp.id === selectedId}
                      onSelect={() => setSelectedId(emp.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* RIGHT: selected employee's feedback, grouped by month */}
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-800">
                {selected ? selected.fullName : 'Select an employee'}
              </h2>
              {selected && <p className="text-sm text-slate-400">{selected.detailerLevel}</p>}
            </div>
            {canEdit && selected && (
              <Button onClick={() => setNewOpen(true)}>
                <MessageSquarePlus className="h-4 w-4" /> Give feedback — {currentMonthName()}
              </Button>
            )}
          </div>

          {!selectedId ? (
            <EmptyState title="Select an employee to view their feedback" />
          ) : recordsLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-44 w-full" />
              ))}
            </div>
          ) : months.length === 0 ? (
            <EmptyState
              title={`No feedback yet for ${selected?.fullName ?? 'this employee'}`}
              hint={
                canEdit
                  ? `Start a conversation with the “Give feedback — ${currentMonthName()}” button.`
                  : 'Feedback shared with you will appear here.'
              }
            />
          ) : (
            <div className="space-y-6">
              {months.map((group) => (
                <section key={group.key} className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                    {group.label}
                  </h3>
                  <div className="space-y-4">
                    {group.records.map((record) => (
                      <FeedbackCard key={record.id} record={record} onChanged={invalidate} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <NewFeedbackDialog
          open={newOpen}
          employee={selected}
          onClose={() => setNewOpen(false)}
          onCreated={invalidate}
        />
      )}
    </div>
  );
}

/** A clickable employee row in the left pane, with a lazy feedback-count badge. */
function EmployeeRow({
  employee,
  selected,
  onSelect,
}: {
  employee: Employee;
  selected: boolean;
  onSelect: () => void;
}) {
  // Reuses the same cache key as the detail pane, so opening an employee is free.
  const { data: records } = useQuery({
    queryKey: ['feedback', employee.id],
    queryFn: () => FeedbackApi.list(employee.id),
  });
  const count = records?.length;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
        selected ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm font-medium', selected ? 'text-brand-700' : 'text-slate-700')}>
          {employee.fullName}
        </p>
        <p className="truncate text-xs text-slate-400">{employee.detailerLevel}</p>
      </div>
      {count !== undefined && count > 0 && (
        <Badge className="shrink-0 bg-slate-100 text-slate-500">{count}</Badge>
      )}
    </button>
  );
}

function FeedbackCard({ record, onChanged }: { record: FeedbackRecord; onChanged: () => void }) {
  const { user, canEdit } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const [responseOpen, setResponseOpen] = useState(false);
  const [signParty, setSignParty] = useState<'manager' | 'employee' | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  const isSubject = !!user?.employeeId && user.employeeId === record.employeeId;
  const managerCanAct = canEdit && !record.fullySigned;

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <CardTitle className="text-base">{record.topic}</CardTitle>
          <p className="mt-0.5 text-sm text-slate-500">
            by {record.managerName}
            {' · '}
            {formatDate(record.date)}
          </p>
        </div>
        <StatusBadge
          status={record.fullySigned ? 'DONE' : 'PENDING'}
          className="shrink-0"
        />
      </CardHeader>

      <CardContent className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Manager notes</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{record.managerNotes}</p>
        </div>

        {record.employeeResponse && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Employee response</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{record.employeeResponse}</p>
          </div>
        )}

        {/* Sign-off strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          {record.fullySigned ? (
            <Badge className="bg-score-good-bg text-score-good">Fully signed</Badge>
          ) : (
            <Badge className="bg-score-warn-bg text-score-warn">Awaiting sign-off</Badge>
          )}
          <span className="text-slate-500">
            Manager:{' '}
            {record.managerSignedName ? (
              <span className="font-medium text-slate-700">{record.managerSignedName}</span>
            ) : (
              <span className="text-slate-400">not signed</span>
            )}
          </span>
          <span className="text-slate-500">
            Employee:{' '}
            {record.employeeSignedName ? (
              <span className="font-medium text-slate-700">{record.employeeSignedName}</span>
            ) : (
              <span className="text-slate-400">not signed</span>
            )}
          </span>
        </div>

        {/* Detailed signature boxes */}
        <div className="grid gap-3 sm:grid-cols-2">
          <SignatureBox label="Manager" name={record.managerSignedName} at={record.managerSignedAt} />
          <SignatureBox label="Employee" name={record.employeeSignedName} at={record.employeeSignedAt} />
        </div>

        {/* Actions */}
        {(managerCanAct || isSubject) && (
          <div className="flex flex-wrap gap-2">
            {managerCanAct && (
              <>
                <Button variant="secondary" className="h-8" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
                <Button variant="secondary" className="h-8" onClick={() => setSignParty('manager')}>
                  <PenLine className="h-4 w-4" /> Sign as manager
                </Button>
              </>
            )}
            {isSubject && (
              <>
                <Button variant="secondary" className="h-8" onClick={() => setResponseOpen(true)}>
                  <MessageSquarePlus className="h-4 w-4" />
                  {record.employeeResponse ? 'Edit response' : 'Add response'}
                </Button>
                {!record.employeeSignedAt && (
                  <Button variant="secondary" className="h-8" onClick={() => setSignParty('employee')}>
                    <PenLine className="h-4 w-4" /> Sign as employee
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {/* Audit trail */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setAuditOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            {auditOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <History className="h-3.5 w-3.5" /> Audit trail ({record.events.length})
          </button>
          {auditOpen && <AuditTrail events={record.events} />}
        </div>
      </CardContent>

      <EditFeedbackDialog open={editOpen} onClose={() => setEditOpen(false)} record={record} onSaved={onChanged} />
      <ResponseDialog
        open={responseOpen}
        onClose={() => setResponseOpen(false)}
        record={record}
        onSaved={onChanged}
      />
      <SignDialog
        party={signParty}
        record={record}
        defaultName={user?.displayName ?? ''}
        onClose={() => setSignParty(null)}
        onSigned={onChanged}
      />
    </Card>
  );
}

function SignatureBox({ label, name, at }: { label: string; name: string | null; at: string | null }) {
  const signed = !!at;
  return (
    <div
      className={cn(
        'rounded-lg border px-3 py-2.5',
        signed ? 'border-score-good/30 bg-score-good-bg/50' : 'border-dashed border-slate-300 bg-slate-50/60',
      )}
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {signed && <CheckCircle2 className="h-3.5 w-3.5 text-score-good" />}
        {label} signature
      </p>
      {signed ? (
        <div className="mt-1">
          <p className="text-sm font-medium text-slate-700">{name}</p>
          <p className="text-xs text-slate-400">{formatDateTime(at)}</p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-slate-400">Not signed</p>
      )}
    </div>
  );
}

function AuditTrail({ events }: { events: FeedbackEvent[] }) {
  if (events.length === 0) {
    return <p className="mt-2 text-xs text-slate-400">No activity recorded.</p>;
  }
  return (
    <ul className="mt-2 space-y-1.5">
      {[...events]
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
        .map((e, i) => (
          <li key={i} className="flex items-baseline gap-2 text-xs">
            <span className="font-medium text-slate-600">{actionLabel(e.action)}</span>
            {e.by && <span className="text-slate-400">by {e.by}</span>}
            {e.detail && <span className="truncate text-slate-400">— {e.detail}</span>}
            <span className="ml-auto shrink-0 tabnum text-slate-400">{formatDateTime(e.at)}</span>
          </li>
        ))}
    </ul>
  );
}

function NewFeedbackDialog({
  open,
  employee,
  onClose,
  onCreated,
}: {
  open: boolean;
  employee: Employee;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [topic, setTopic] = useState('');
  const [managerNotes, setManagerNotes] = useState('');
  const [date, setDate] = useState(firstOfCurrentMonth());
  const [error, setError] = useState<string | null>(null);

  // Reset the date to the current month whenever the dialog opens.
  useEffect(() => {
    if (open) setDate(firstOfCurrentMonth());
  }, [open]);

  const reset = () => {
    setTopic('');
    setManagerNotes('');
    setDate(firstOfCurrentMonth());
    setError(null);
  };

  const create = useMutation({
    mutationFn: () =>
      FeedbackApi.create({ employeeId: employee.id, topic, managerNotes, date: date || undefined }),
    onSuccess: () => {
      onCreated();
      reset();
      onClose();
      toast.success('Feedback created');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquarePlus className="h-5 w-5 text-brand-600" /> Give feedback — {employee.fullName}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Topic</Label>
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. June check-in" />
        </div>
        <div>
          <Label>Manager notes</Label>
          <textarea
            rows={5}
            className={TEXTAREA_CLASS}
            value={managerNotes}
            onChange={(e) => setManagerNotes(e.target.value)}
            placeholder="Strengths, areas to improve, agreed actions…"
          />
        </div>
        <div>
          <Label>Month</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="mt-1 text-xs text-slate-400">Defaults to the first of this month.</p>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={topic.trim().length < 2 || managerNotes.trim().length < 2}
          >
            Create feedback
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

function EditFeedbackDialog({
  open,
  onClose,
  record,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  record: FeedbackRecord;
  onSaved: () => void;
}) {
  const [topic, setTopic] = useState(record.topic);
  const [managerNotes, setManagerNotes] = useState(record.managerNotes);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => FeedbackApi.edit(record.id, { topic, managerNotes }),
    onSuccess: () => {
      onSaved();
      setError(null);
      onClose();
      toast.success('Feedback updated');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    setTopic(record.topic);
    setManagerNotes(record.managerNotes);
    setError(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Pencil className="h-5 w-5 text-brand-600" /> Edit feedback
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Topic</Label>
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} />
        </div>
        <div>
          <Label>Manager notes</Label>
          <textarea
            rows={5}
            className={TEXTAREA_CLASS}
            value={managerNotes}
            onChange={(e) => setManagerNotes(e.target.value)}
          />
          <p className="mt-1 text-xs text-amber-600">
            Editing the notes clears your signature — you will need to sign again.
          </p>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={topic.trim().length < 2 || managerNotes.trim().length < 2}
          >
            Save changes
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

function ResponseDialog({
  open,
  onClose,
  record,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  record: FeedbackRecord;
  onSaved: () => void;
}) {
  const [response, setResponse] = useState(record.employeeResponse ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => FeedbackApi.respond(record.id, response),
    onSuccess: () => {
      onSaved();
      setError(null);
      onClose();
      toast.success('Response saved');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    setResponse(record.employeeResponse ?? '');
    setError(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquarePlus className="h-5 w-5 text-brand-600" /> Your response
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Response to {record.managerName}</Label>
          <textarea
            rows={5}
            className={TEXTAREA_CLASS}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            placeholder="Your acknowledgement or comments…"
          />
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={response.trim().length < 1}>
            Save response
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

function SignDialog({
  party,
  record,
  defaultName,
  onClose,
  onSigned,
}: {
  party: 'manager' | 'employee' | null;
  record: FeedbackRecord;
  defaultName: string;
  onClose: () => void;
  onSigned: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);

  const sign = useMutation({
    mutationFn: () => FeedbackApi.sign(record.id, party!, name),
    onSuccess: () => {
      onSigned();
      setError(null);
      onClose();
      toast.success(party === 'manager' ? 'Signed as manager' : 'Signed as employee');
    },
    onError: (e) => setError(apiError(e)),
  });

  if (!party) return null;
  const close = () => {
    setName(defaultName);
    setError(null);
    onClose();
  };

  return (
    <Dialog open={!!party} onClose={close} className="max-w-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PenLine className="h-5 w-5 text-brand-600" />
          Sign as {party}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Confirm your name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
          <p className="mt-1 text-xs text-slate-400">Signing records your name and the current date and time.</p>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => sign.mutate()} loading={sign.isPending} disabled={name.trim().length < 2}>
            Sign
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
