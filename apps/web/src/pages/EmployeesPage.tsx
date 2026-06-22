import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { EmployeesApi, UsersApi, apiError, type EmployeeWriteBody } from '@/lib/api';
import type { Employee, EmploymentStatus } from '@/lib/types';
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
  Label,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { LevelBadge } from '@/components/score';
import { toast } from '@/components/ui/toaster';

type DeptFilter = '' | 'detailer' | 'architect';
const ARCHITECT_LEVELS = ['JUNIOR_ARCHITECT', 'SENIOR_ARCHITECT'];

const EMPLOYMENT_STATUSES: EmploymentStatus[] = ['PROBATION', 'CONFIRMED', 'NOTICE', 'EXITED'];
const STATUS_LABEL: Record<EmploymentStatus, string> = {
  PROBATION: 'Probation',
  CONFIRMED: 'Confirmed',
  NOTICE: 'Notice period',
  EXITED: 'Exited',
};
const STATUS_BADGE_CLASS: Record<EmploymentStatus, string> = {
  PROBATION: 'bg-amber-100 text-amber-700',
  CONFIRMED: 'bg-score-good-bg text-score-good',
  NOTICE: 'bg-orange-100 text-orange-700',
  EXITED: 'bg-slate-100 text-slate-500',
};

function EmploymentStatusBadge({ status }: { status?: EmploymentStatus }) {
  if (!status) return <span className="text-slate-300">—</span>;
  return <Badge className={STATUS_BADGE_CLASS[status] ?? 'bg-slate-100 text-slate-600'}>{STATUS_LABEL[status] ?? status}</Badge>;
}

export function EmployeesPage() {
  const [params, setParams] = useSearchParams();
  const type = (params.get('type') ?? '') as DeptFilter;
  const [editing, setEditing] = useState<Employee | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['employees'], queryFn: () => EmployeesApi.list() });

  const filtered = useMemo(() => {
    const all = data ?? [];
    if (type === 'detailer') return all.filter((e) => !ARCHITECT_LEVELS.includes(e.detailerLevel));
    if (type === 'architect') return all.filter((e) => ARCHITECT_LEVELS.includes(e.detailerLevel));
    return all;
  }, [data, type]);

  const setType = (t: DeptFilter) => setParams(t ? { type: t } : {}, { replace: true });
  const title = type === 'detailer' ? 'Detailers' : type === 'architect' ? 'Architects' : 'Employees';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">{title}</h1>
          <p className="text-sm text-slate-400">
            {filtered.length} {type === 'architect' ? 'architect' : 'detailer'}{filtered.length === 1 ? '' : 's'} tracked
            {type === '' ? ' (detailers + architects)' : ''}
          </p>
        </div>
        <Select className="w-44" value={type} onChange={(e) => setType(e.target.value as DeptFilter)}>
          <option value="">All team members</option>
          <option value="detailer">Detailers only</option>
          <option value="architect">Architects only</option>
        </Select>
      </div>

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState title="No employees found" hint="Adjust the filter or add team members." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Level</Th>
                  <Th>Code</Th>
                  <Th>Employment</Th>
                  <Th>Reporting to</Th>
                  <Th>Status</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <Td className="font-medium text-slate-700">{e.fullName}</Td>
                    <Td><LevelBadge level={e.detailerLevel} /></Td>
                    <Td className="text-slate-400">{e.employeeCode}</Td>
                    <Td><EmploymentStatusBadge status={e.employmentStatus} /></Td>
                    <Td className="text-slate-500">
                      {e.reportingManager?.displayName ?? <span className="text-slate-300">—</span>}
                    </Td>
                    <Td>
                      <span className={e.isActive ? 'text-score-good' : 'text-slate-400'}>
                        {e.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </Td>
                    <Td className="text-right">
                      <div className="flex items-center justify-end gap-3">
                        <Button variant="ghost" className="h-8" onClick={() => setEditing(e)}>
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Link to={`/employees/${e.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                          View details →
                        </Link>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {editing && (
        <EditEmployeeDialog
          key={editing.id}
          employee={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function EditEmployeeDialog({ employee, onClose }: { employee: Employee; onClose: () => void }) {
  const qc = useQueryClient();
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>(employee.employmentStatus ?? 'PROBATION');
  const [reportingManagerId, setReportingManagerId] = useState<string>(employee.reportingManagerId ?? '');
  const [error, setError] = useState<string | null>(null);

  // Reporting managers are app users who can manage: ADMIN or SENIOR.
  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: () => UsersApi.list() });
  const managers = useMemo(
    () => users.filter((u) => u.role === 'ADMIN' || u.role === 'SENIOR'),
    [users],
  );

  const update = useMutation({
    mutationFn: () => {
      const body: EmployeeWriteBody = {
        employmentStatus,
        reportingManagerId: reportingManagerId || null,
      };
      return EmployeesApi.update(employee.id, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success('Employee updated', `${employee.fullName}'s HR details were saved.`);
      onClose();
    },
    onError: (e) => {
      setError(apiError(e));
      toast.error('Could not update employee', apiError(e));
    },
  });

  return (
    <Dialog open onClose={onClose}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Pencil className="h-5 w-5 text-brand-600" /> Edit {employee.fullName}
        </CardTitle>
        <p className="mt-0.5 text-sm text-slate-400">
          {employee.employeeCode} · update employment details
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Employment status</Label>
          <Select value={employmentStatus} onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}>
            {EMPLOYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Reporting manager</Label>
          <Select value={reportingManagerId} onChange={(e) => setReportingManagerId(e.target.value)}>
            <option value="">— none —</option>
            {managers.map((u) => (
              <option key={u.id} value={u.id}>{u.displayName}</option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-slate-400">Admins and seniors can be assigned as reporting managers.</p>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => update.mutate()} loading={update.isPending}>
            Save changes
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
