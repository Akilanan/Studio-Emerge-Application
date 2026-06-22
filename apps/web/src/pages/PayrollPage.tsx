import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { EmployeesApi, PayrollApi, apiError } from '@/lib/api';
import type { SalaryStatement, SalaryStructure } from '@/lib/types';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  PageHeader,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Format a rupee amount in the Indian numbering system, e.g. ₹1,23,456. Em dash for null. */
function money(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function monthLabel(month: number, year: number): string {
  const name = MONTH_NAMES[month - 1] ?? String(month);
  return `${name} ${year}`;
}

/** Parse a number input, falling back to 0 for empty/invalid. */
function num(v: string): number {
  const n = Number(v);
  return v.trim() === '' || Number.isNaN(n) ? 0 : n;
}

export function PayrollPage() {
  const [employeeId, setEmployeeId] = useState<string>('');
  const qc = useQueryClient();

  const { data: employees = [], isLoading: employeesLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: () => EmployeesApi.list(),
  });

  // Default to the first employee once the list arrives.
  useEffect(() => {
    if (!employeeId && employees.length > 0) setEmployeeId(employees[0].id);
  }, [employeeId, employees]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll"
        subtitle="Per-employee salary structure and computed monthly salary statements."
      />

      <Card>
        <CardContent className="pt-5">
          <Label>Employee</Label>
          {employeesLoading ? (
            <Skeleton className="h-10 w-full max-w-sm" />
          ) : (
            <Select className="max-w-sm" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode})
                </option>
              ))}
            </Select>
          )}
        </CardContent>
      </Card>

      {employeeId && (
        <>
          <SalaryStructureCard employeeId={employeeId} />
          <GenerateStatementCard employeeId={employeeId} />
          <StatementsCard employeeId={employeeId} />
        </>
      )}
    </div>
  );
}

// ---- Salary structure ----

interface StructureForm {
  basicDa: string;
  hra: string;
  conveyance: string;
  medical: string;
  currency: string;
  bankName: string;
  branch: string;
  ifsc: string;
  accountNo: string;
}

function emptyStructureForm(): StructureForm {
  return {
    basicDa: '',
    hra: '',
    conveyance: '',
    medical: '',
    currency: 'INR',
    bankName: '',
    branch: '',
    ifsc: '',
    accountNo: '',
  };
}

function structureToForm(s: SalaryStructure | null | undefined): StructureForm {
  if (!s) return emptyStructureForm();
  return {
    basicDa: String(s.basicDa ?? ''),
    hra: String(s.hra ?? ''),
    conveyance: String(s.conveyance ?? ''),
    medical: String(s.medical ?? ''),
    currency: s.currency ?? 'INR',
    bankName: s.bankName ?? '',
    branch: s.branch ?? '',
    ifsc: s.ifsc ?? '',
    accountNo: s.accountNo ?? '',
  };
}

function SalaryStructureCard({ employeeId }: { employeeId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<StructureForm>(emptyStructureForm);

  const { data: structure, isLoading } = useQuery({
    queryKey: ['salary-structure', employeeId],
    // structure may be null when none has been saved yet.
    queryFn: () => PayrollApi.structure(employeeId).catch(() => null),
  });

  // Re-seed the form whenever the loaded structure (or employee) changes.
  useEffect(() => {
    setForm(structureToForm(structure));
  }, [structure]);

  const set = <K extends keyof StructureForm>(k: K, v: StructureForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const gross = num(form.basicDa) + num(form.hra) + num(form.conveyance) + num(form.medical);

  const save = useMutation({
    mutationFn: () =>
      PayrollApi.saveStructure({
        employeeId,
        basicDa: num(form.basicDa),
        hra: num(form.hra),
        conveyance: num(form.conveyance),
        medical: num(form.medical),
        currency: form.currency.trim() || 'INR',
        bankName: form.bankName.trim() || null,
        branch: form.branch.trim() || null,
        ifsc: form.ifsc.trim() || null,
        accountNo: form.accountNo.trim() || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['salary-structure', employeeId] });
      toast.success('Salary structure saved');
    },
    onError: (e) => toast.error('Could not save structure', apiError(e)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Salary structure</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <Label>Basic + DA</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.basicDa}
                  onChange={(e) => set('basicDa', e.target.value)}
                />
              </div>
              <div>
                <Label>HRA</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.hra}
                  onChange={(e) => set('hra', e.target.value)}
                />
              </div>
              <div>
                <Label>Conveyance</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.conveyance}
                  onChange={(e) => set('conveyance', e.target.value)}
                />
              </div>
              <div>
                <Label>Medical</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.medical}
                  onChange={(e) => set('medical', e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>Currency</Label>
                <Input
                  value={form.currency}
                  onChange={(e) => set('currency', e.target.value.toUpperCase().slice(0, 3))}
                  placeholder="INR"
                />
              </div>
              <div>
                <Label>Bank name</Label>
                <Input value={form.bankName} onChange={(e) => set('bankName', e.target.value)} />
              </div>
              <div>
                <Label>Branch</Label>
                <Input value={form.branch} onChange={(e) => set('branch', e.target.value)} />
              </div>
              <div>
                <Label>IFSC</Label>
                <Input
                  value={form.ifsc}
                  onChange={(e) => set('ifsc', e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <Label>Account no.</Label>
                <Input value={form.accountNo} onChange={(e) => set('accountNo', e.target.value)} />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-3 py-2.5">
              <span className="text-sm font-medium text-slate-600">Gross</span>
              <span className="text-base font-semibold tabular-nums text-slate-800">{money(gross)}</span>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!employeeId}>
                Save structure
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---- Generate statement ----

interface StatementForm {
  year: string;
  month: string;
  payDays: string;
  monthDays: string;
  tds: string;
  pt: string;
  lwf: string;
  advance: string;
}

function emptyStatementForm(): StatementForm {
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    month: String(now.getMonth() + 1),
    payDays: '24',
    monthDays: '24',
    tds: '0',
    pt: '0',
    lwf: '0',
    advance: '0',
  };
}

function GenerateStatementCard({ employeeId }: { employeeId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<StatementForm>(emptyStatementForm);
  const [preview, setPreview] = useState<SalaryStatement | null>(null);

  // Reset preview when the selected employee changes.
  useEffect(() => {
    setPreview(null);
  }, [employeeId]);

  const set = <K extends keyof StatementForm>(k: K, v: StatementForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  // Body shared by preview + save. monthDays is accepted server-side; cast keeps the
  // strongly-typed API signature happy without touching api.ts.
  const body = () =>
    ({
      employeeId,
      year: num(form.year),
      month: num(form.month),
      payDays: num(form.payDays),
      monthDays: num(form.monthDays),
      tds: num(form.tds),
      pt: num(form.pt),
      lwf: num(form.lwf),
      advance: num(form.advance),
    }) as Parameters<typeof PayrollApi.preview>[0];

  const previewMut = useMutation({
    mutationFn: () => PayrollApi.preview(body()),
    onSuccess: (data) => setPreview(data),
    onError: (e) => {
      setPreview(null);
      toast.error('Could not preview statement', apiError(e));
    },
  });

  const saveMut = useMutation({
    mutationFn: () => PayrollApi.saveStatement(body()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['salary-statements', employeeId] });
      toast.success('Salary statement saved');
    },
    onError: (e) => toast.error('Could not save statement', apiError(e)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Generate statement</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label>Year</Label>
              <Input
                type="number"
                inputMode="numeric"
                value={form.year}
                onChange={(e) => set('year', e.target.value)}
              />
            </div>
            <div>
              <Label>Month</Label>
              <Select value={form.month} onChange={(e) => set('month', e.target.value)}>
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={String(i + 1)}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Pay days</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.payDays}
                onChange={(e) => set('payDays', e.target.value)}
              />
            </div>
            <div>
              <Label>Month days</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.monthDays}
                onChange={(e) => set('monthDays', e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label>TDS</Label>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                value={form.tds}
                onChange={(e) => set('tds', e.target.value)}
              />
            </div>
            <div>
              <Label>PT</Label>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                value={form.pt}
                onChange={(e) => set('pt', e.target.value)}
              />
            </div>
            <div>
              <Label>LWF</Label>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                value={form.lwf}
                onChange={(e) => set('lwf', e.target.value)}
              />
            </div>
            <div>
              <Label>Advance</Label>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                value={form.advance}
                onChange={(e) => set('advance', e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => previewMut.mutate()} loading={previewMut.isPending}>
              Preview
            </Button>
            <Button onClick={() => saveMut.mutate()} loading={saveMut.isPending}>
              Save statement
            </Button>
          </div>

          {preview && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-400">
                Preview — {monthLabel(preview.month, preview.year)}
              </p>
              <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                <BreakdownRow label="Earned Basic + DA" value={preview.basicDa} />
                <BreakdownRow label="Earned HRA" value={preview.hra} />
                <BreakdownRow label="Earned Conveyance" value={preview.conveyance} />
                <BreakdownRow label="Earned Medical" value={preview.medical} />
                <BreakdownRow label="Gross earned" value={preview.grossEarned} strong />
                <BreakdownRow label="EPF" value={preview.epf} />
                <BreakdownRow label="ESIC" value={preview.esic} />
                <BreakdownRow label="TDS" value={preview.tds} />
                <BreakdownRow label="PT" value={preview.pt} />
                <BreakdownRow label="LWF" value={preview.lwf} />
                <BreakdownRow label="Advance" value={preview.advance} />
                <BreakdownRow label="Total deduction" value={preview.totalDeduction} strong />
              </dl>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
                <span className="text-sm font-bold text-slate-700">Net pay</span>
                <span className="text-lg font-bold tabular-nums text-slate-900">{money(preview.netPay)}</span>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function BreakdownRow({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <dt className={strong ? 'text-sm font-medium text-slate-700' : 'text-sm text-slate-500'}>{label}</dt>
      <dd
        className={
          strong
            ? 'text-sm font-semibold tabular-nums text-slate-800'
            : 'text-sm tabular-nums text-slate-700'
        }
      >
        {money(value)}
      </dd>
    </div>
  );
}

// ---- Statements table ----

function StatementsCard({ employeeId }: { employeeId: string }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<SalaryStatement | null>(null);

  const { data: statements = [], isLoading } = useQuery({
    queryKey: ['salary-statements', employeeId],
    queryFn: () => PayrollApi.statements(employeeId),
  });

  const sorted = useMemo(
    () => [...statements].sort((a, b) => b.year - a.year || b.month - a.month),
    [statements],
  );

  const remove = useMutation({
    mutationFn: (id: string) => PayrollApi.removeStatement(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['salary-statements', employeeId] });
      setConfirm(null);
      toast.success('Statement deleted');
    },
    onError: (e) => toast.error('Could not delete statement', apiError(e)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Statements</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No salary statements yet"
            hint="Generate and save a monthly statement above to build this employee's payroll history."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Month</Th>
                <Th className="text-right">Pay days</Th>
                <Th className="text-right">Gross earned</Th>
                <Th className="text-right">EPF</Th>
                <Th className="text-right">ESIC</Th>
                <Th className="text-right">Total deduction</Th>
                <Th className="text-right">Net pay</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="whitespace-nowrap text-slate-700">
                    {s.monthName ? `${s.monthName} ${s.year}` : monthLabel(s.month, s.year)}
                  </Td>
                  <Td className="text-right tabular-nums text-slate-600">{s.payDays}</Td>
                  <Td className="text-right tabular-nums text-slate-700">{money(s.grossEarned)}</Td>
                  <Td className="text-right tabular-nums text-slate-700">{money(s.epf)}</Td>
                  <Td className="text-right tabular-nums text-slate-700">{money(s.esic)}</Td>
                  <Td className="text-right tabular-nums text-slate-700">{money(s.totalDeduction)}</Td>
                  <Td className="text-right font-semibold tabular-nums text-slate-900">{money(s.netPay)}</Td>
                  <Td className="text-right">
                    <Button
                      variant="ghost"
                      className="h-8 text-score-bad"
                      onClick={() => setConfirm(s)}
                      aria-label="Delete statement"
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

      <ConfirmDialog
        open={!!confirm}
        title="Delete this statement?"
        description={
          confirm
            ? `Removes the salary statement for ${
                confirm.monthName ? `${confirm.monthName} ${confirm.year}` : monthLabel(confirm.month, confirm.year)
              }. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete statement"
        loading={remove.isPending}
        onConfirm={() => confirm && remove.mutate(confirm.id)}
        onClose={() => setConfirm(null)}
      />
    </Card>
  );
}
