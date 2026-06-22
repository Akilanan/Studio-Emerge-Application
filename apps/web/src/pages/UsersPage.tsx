import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Lock, Plus, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { EmployeesApi, UsersApi, apiError, type CreateUserBody } from '@/lib/api';
import type { AppUser, Employee, Role } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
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
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

const ROLES: Role[] = ['ADMIN', 'SENIOR', 'JUNIOR'];
const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Admin', SENIOR: 'Senior', JUNIOR: 'Junior' };

/** Generate a strong, readable password (no ambiguous characters), at least one digit. */
function generatePassword(len = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = alphabet + digits;
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  const chars = Array.from(arr, (n, i) => (i === len - 1 ? digits[n % digits.length] : all[n % all.length]));
  return chars.join('');
}

/** Suggest a user-ID slug from a display name, e.g. "Asha Kumar" -> "asha.kumar". */
function suggestUsername(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join('.');
}

/**
 * Generate a user ID. There's no required format — this just produces a readable, likely-unique
 * value: a slug from the display name when available, otherwise a short random ID. The server
 * enforces uniqueness, so the admin can regenerate if it collides.
 */
function generateUserId(displayName: string): string {
  const base = suggestUsername(displayName);
  const suffix = Math.floor(100 + Math.random() * 900); // 3 digits
  return base ? `${base}.${suffix}` : `user.${Math.floor(1000 + Math.random() * 9000)}`;
}

export function UsersPage() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [pwUser, setPwUser] = useState<AppUser | null>(null);
  const [confirmUser, setConfirmUser] = useState<AppUser | null>(null);

  const { data: users, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => UsersApi.list() });
  const { data: employees = [] } = useQuery({ queryKey: ['employees'], queryFn: () => EmployeesApi.list() });
  const unlinkedEmployees = employees.filter((e) => !e.user);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['users'] });
  const update = useMutation({
    mutationFn: (v: { id: string; body: Parameters<typeof UsersApi.update>[1] }) => UsersApi.update(v.id, v.body),
    onSuccess: () => { invalidate(); toast.success('User updated'); },
    onError: (e) => toast.error('Could not update user', apiError(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => UsersApi.remove(id),
    onSuccess: () => { invalidate(); setConfirmUser(null); toast.success('User deleted'); },
    onError: (e) => toast.error('Could not delete user', apiError(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">User Management</h1>
          <p className="text-sm text-slate-400">Create logins and assign roles. Each person signs in with their own user ID & password.</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> Add user
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">How sign-in works</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-1.5 text-sm text-slate-600">
            <li>• Each user signs in with the <span className="font-medium text-slate-800">user ID &amp; password</span> you set here. Use <span className="font-mono text-xs">Set password</span> to generate or reset it, then share it with them once.</li>
            <li>• The user ID has <span className="font-medium text-slate-800">no required format</span> — type anything unique, or click <span className="font-mono text-xs">Generate</span>.</li>
            <li>• Link a detailer so their <span className="font-medium text-slate-800">dashboard and live Time Clock</span> work as soon as they log in.</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>User</Th>
                  <Th>Role</Th>
                  <Th>Linked detailer</Th>
                  <Th>Status</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {users?.map((u) => {
                  const isSelf = u.id === me?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <Td>
                        <div className="font-medium text-slate-700">
                          {u.displayName}
                          {isSelf && <span className="ml-1 text-xs text-slate-400">(you)</span>}
                        </div>
                        <div className="font-mono text-xs text-slate-400">@{u.username}</div>
                      </Td>
                      <Td>
                        <Select
                          className="w-28"
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => update.mutate({ id: u.id, body: { role: e.target.value as Role } })}
                        >
                          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </Select>
                      </Td>
                      <Td className="text-slate-500">{u.employee ? u.employee.fullName : <span className="text-slate-300">—</span>}</Td>
                      <Td>
                        {u.isActive ? (
                          <Badge className="bg-score-good-bg text-score-good">Active</Badge>
                        ) : (
                          <Badge className="bg-slate-100 text-slate-500">Inactive</Badge>
                        )}
                      </Td>
                      <Td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" onClick={() => setPwUser(u)} className="h-8">
                            <Lock className="h-4 w-4" /> Set password
                          </Button>
                          {!isSelf && (
                            <>
                              <Button variant="ghost" className="h-8" onClick={() => update.mutate({ id: u.id, body: { isActive: !u.isActive } })}>
                                {u.isActive ? 'Deactivate' : 'Activate'}
                              </Button>
                              <Button
                                variant="ghost"
                                className="h-8 text-score-bad"
                                onClick={() => setConfirmUser(u)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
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

      <AddUserDialog open={addOpen} onClose={() => setAddOpen(false)} employees={unlinkedEmployees} onCreated={invalidate} />
      <ResetPasswordDialog user={pwUser} onClose={() => setPwUser(null)} />
      <ConfirmDialog
        open={!!confirmUser}
        title={`Delete @${confirmUser?.username ?? ''}?`}
        description="This permanently removes the login. This cannot be undone."
        confirmLabel="Delete user"
        loading={remove.isPending}
        onConfirm={() => confirmUser && remove.mutate(confirmUser.id)}
        onClose={() => setConfirmUser(null)}
      />
    </div>
  );
}

/** Read-only credential display with copy buttons — shown ONCE after create / reset. */
function CredentialCallout({ username, password }: { username?: string; password: string }) {
  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
      <p className="text-sm font-medium text-brand-800">
        Share these credentials with the user now — the password is shown only this once.
      </p>
      {username && <CopyRow label="Username" value={username} />}
      <CopyRow label="Password" value={password} mono />
    </div>
  );
}

function CopyRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy', 'Copy it manually.');
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
        <p className={`truncate text-sm text-slate-800 ${mono ? 'font-mono' : ''}`}>{value}</p>
      </div>
      <Button variant="secondary" className="h-8 shrink-0" onClick={copy}>
        {copied ? <Check className="h-4 w-4 text-score-good" /> : <Copy className="h-4 w-4" />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

function AddUserDialog({
  open,
  onClose,
  employees,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  onCreated: () => void;
}) {
  const empty: CreateUserBody = { username: '', password: generatePassword(), displayName: '', role: 'JUNIOR' };
  const [form, setForm] = useState<CreateUserBody>(empty);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);

  const create = useMutation({
    mutationFn: (body: CreateUserBody) => UsersApi.create(body),
    onSuccess: (_u, body) => {
      onCreated();
      setError(null);
      setCreated({ username: body.username, password: body.password ?? '' });
      toast.success('User created', `@${body.username} can now sign in as ${body.role.toLowerCase()}.`);
    },
    onError: (err) => setError(apiError(err)),
  });

  const set = <K extends keyof CreateUserBody>(k: K, v: CreateUserBody[K]) => setForm((f) => ({ ...f, [k]: v }));

  const close = () => {
    setForm({ ...empty, password: generatePassword() });
    setError(null);
    setCreated(null);
    onClose();
  };

  // Picking an employee to link auto-fills the display name and suggests a username.
  const pickEmployee = (id: string) => {
    const emp = employees.find((e) => e.id === id);
    setForm((f) => ({
      ...f,
      employeeId: id || undefined,
      displayName: emp ? emp.fullName : f.displayName,
      username: emp && !f.username ? suggestUsername(emp.fullName) : f.username,
    }));
  };

  const canSubmit =
    form.username.trim().length >= 1 && form.displayName.trim().length >= 2 && !!form.password && form.password.length >= 8;

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-brand-600" /> {created ? 'User created' : 'Add user'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {created ? (
          <>
            <CredentialCallout username={created.username} password={created.password} />
            <div className="flex justify-end">
              <Button onClick={close}>Done</Button>
            </div>
          </>
        ) : (
          <>
            <div>
              <Label>Link to detailer (recommended)</Label>
              <Select value={form.employeeId ?? ''} onChange={(e) => pickEmployee(e.target.value)}>
                <option value="">— none —</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
              </Select>
              <p className="mt-1 text-xs text-slate-400">Links the login to an employee so their personal dashboard works.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>User ID</Label>
                <div className="flex gap-2">
                  <Input value={form.username} onChange={(e) => set('username', e.target.value)} placeholder="any unique ID" />
                  <Button
                    type="button"
                    variant="secondary"
                    className="shrink-0"
                    onClick={() => set('username', generateUserId(form.displayName))}
                  >
                    <RefreshCw className="h-4 w-4" /> Generate
                  </Button>
                </div>
                <p className="mt-1 text-xs text-slate-400">No required format — anything unique works.</p>
              </div>
              <div>
                <Label>Role</Label>
                <Select value={form.role} onChange={(e) => set('role', e.target.value as Role)}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <Label>Display name</Label>
              <Input value={form.displayName} onChange={(e) => set('displayName', e.target.value)} placeholder="Full name" />
            </div>
            <div>
              <Label>Password</Label>
              <div className="flex gap-2">
                <Input
                  value={form.password ?? ''}
                  onChange={(e) => set('password', e.target.value)}
                  placeholder="At least 8 characters"
                  className="font-mono"
                />
                <Button type="button" variant="secondary" className="shrink-0" onClick={() => set('password', generatePassword())}>
                  <RefreshCw className="h-4 w-4" /> Generate
                </Button>
              </div>
              <p className="mt-1 text-xs text-slate-400">They sign in with this username &amp; password. You'll see it once after creating.</p>
            </div>
            <FieldError>{error}</FieldError>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button onClick={() => create.mutate(form)} loading={create.isPending} disabled={!canSubmit}>
                Create user
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: AppUser | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const reset = useMutation({
    mutationFn: (p: string) => UsersApi.resetPassword(user!.id, p),
    onSuccess: () => { setDone(true); setError(null); toast.success('Password set'); },
    onError: (err) => setError(apiError(err)),
  });

  if (!user) return null;
  const close = () => { setPassword(''); setDone(false); setError(null); onClose(); };

  return (
    <Dialog open={!!user} onClose={close}>
      <CardHeader><CardTitle className="flex items-center gap-2"><Lock className="h-5 w-5 text-brand-600" /> Set password — @{user.username}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {done ? (
          <>
            <CredentialCallout username={user.username} password={password} />
            <div className="flex justify-end">
              <Button onClick={close}>Done</Button>
            </div>
          </>
        ) : (
          <>
            <div>
              <Label>New password</Label>
              <div className="flex gap-2">
                <Input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="font-mono"
                />
                <Button type="button" variant="secondary" className="shrink-0" onClick={() => setPassword(generatePassword())}>
                  <RefreshCw className="h-4 w-4" /> Generate
                </Button>
              </div>
            </div>
            <FieldError>{error}</FieldError>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button onClick={() => reset.mutate(password)} loading={reset.isPending} disabled={password.length < 8}>
                Set password
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Dialog>
  );
}
