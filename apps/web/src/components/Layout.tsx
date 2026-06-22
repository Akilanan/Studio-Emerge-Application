import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  DraftingCompass,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { AuthApi, apiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Role } from '@/lib/types';
import { Button, Dialog, FieldError, Input, Label } from '@/components/ui';
import { toast } from '@/components/ui/toaster';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
}
interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Work',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN'] },
      // Senior/Junior land on their own self-dashboard at "/".
      { to: '/', label: 'My Dashboard', icon: LayoutDashboard, roles: ['SENIOR', 'JUNIOR'] },
      { to: '/clock', label: 'Time Clock', icon: Timer },
    ],
  },
  {
    label: 'Time Tracking',
    items: [
      { to: '/timelines/architecture', label: 'Architecture', icon: DraftingCompass },
      { to: '/timelines/detailing', label: 'Detailing', icon: Building2 },
    ],
  },
  {
    label: 'Time Off',
    // Leave + Permission unified into one entry (tabs live on the page).
    items: [{ to: '/leave', label: 'Leave & Permission', icon: CalendarDays }],
  },
  {
    label: 'People',
    items: [
      { to: '/employees', label: 'Employees', icon: Users, roles: ['ADMIN'] },
      { to: '/feedback', label: 'Feedback', icon: MessageSquare },
      { to: '/payroll', label: 'Payroll', icon: Wallet, roles: ['ADMIN'] },
    ],
  },
  {
    label: 'Performance',
    items: [
      { to: '/log', label: 'Log Evaluation', icon: ClipboardList },
      { to: '/rubric', label: 'Rubric', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Projects',
    items: [{ to: '/kra', label: 'Goals & KRA', icon: Layers }],
  },
  {
    label: 'Sales',
    items: [{ to: '/sales', label: 'Sales Tracker', icon: TrendingUp, roles: ['ADMIN', 'SENIOR'] }],
  },
  {
    label: 'Finance',
    items: [{ to: '/billing', label: 'Billing Tracker', icon: Receipt, roles: ['ADMIN', 'SENIOR'] }],
  },
  {
    label: 'Admin',
    items: [
      { to: '/users', label: 'Users', icon: UserCog, roles: ['ADMIN'] },
      { to: '/login-activity', label: 'Sign-in Activity', icon: ShieldCheck, roles: ['ADMIN'] },
    ],
  },
];

const ROLE_LABEL: Record<string, string> = { ADMIN: 'Admin', SENIOR: 'Senior', JUNIOR: 'Junior' };
const ROLE_BADGE: Record<string, string> = {
  ADMIN: 'bg-brand-100 text-brand-700',
  SENIOR: 'bg-emerald-100 text-emerald-700',
  JUNIOR: 'bg-slate-100 text-slate-500',
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const navigate = useNavigate();

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((n) => !n.roles || (user && n.roles.includes(user.role))),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <aside className={cn('flex flex-col border-r border-slate-200 bg-white transition-all', collapsed ? 'w-16' : 'w-60')}>
        <div className="flex h-16 items-center gap-2 px-4">
          <FileSpreadsheet className="h-6 w-6 shrink-0 text-brand-600" />
          {!collapsed && <span className="text-sm font-semibold text-slate-800">Studio OpsHub</span>}
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-1">
          {visibleGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!collapsed && (
                <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">{group.label}</p>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
                    )
                  }
                >
                  <item.icon className="h-4.5 w-4.5 shrink-0" />
                  {!collapsed && item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {!collapsed && (
          <p className="px-4 pb-2 text-[10px] uppercase tracking-wide text-slate-300">Detailer Performance · v2</p>
        )}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="m-2 flex items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-100"
          aria-label="Toggle sidebar"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-end gap-3 border-b border-slate-200 bg-white px-6">
          <div className="relative">
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-slate-100"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                {initials(user?.displayName ?? '?')}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block text-sm font-medium leading-tight text-slate-700">{user?.displayName}</span>
                <span className="block text-xs leading-tight text-slate-400">@{user?.username}</span>
              </span>
              {user && (
                <span className={cn('hidden rounded-full px-2 py-0.5 text-xs font-semibold sm:inline', ROLE_BADGE[user.role])}>
                  {ROLE_LABEL[user.role]}
                </span>
              )}
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <p className="text-sm font-medium text-slate-700">{user?.displayName}</p>
                    <p className="text-xs text-slate-400">
                      Logged in as {user ? ROLE_LABEL[user.role] : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => { setMenuOpen(false); setPwOpen(true); }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-slate-600 hover:bg-slate-50"
                  >
                    <KeyRound className="h-4 w-4 text-slate-400" /> Change password
                  </button>
                  <button
                    onClick={() => { logout(); navigate('/login'); }}
                    className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-2.5 text-left text-sm text-score-bad hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-auto">
          <div className="mx-auto max-w-[1200px] px-6 py-7">{children}</div>
        </main>
      </div>

      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}

function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const close = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (next.length < 8) return setError('New password must be at least 8 characters.');
    if (next !== confirm) return setError('The new passwords do not match.');
    if (next === current) return setError('Choose a password different from your current one.');
    setError(null);
    setLoading(true);
    try {
      await AuthApi.changePassword(current, next);
      toast.success('Password updated', 'Use your new password the next time you sign in.');
      close();
    } catch (e) {
      setError(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={close} className="max-w-sm">
      <div className="p-6">
        <h3 className="mb-1 text-base font-semibold text-slate-800">Change your password</h3>
        <p className="mb-4 text-sm text-slate-500">Confirm your current password, then set a new one (at least 8 characters).</p>
        <div className="space-y-3">
          <div>
            <Label>Current password</Label>
            <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="••••••••" />
          </div>
          <div>
            <Label>New password</Label>
            <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="At least 8 characters" />
          </div>
          <div>
            <Label>Confirm new password</Label>
            <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter new password" />
          </div>
          <FieldError>{error}</FieldError>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={submit} loading={loading} disabled={!current || next.length < 8 || confirm.length < 8}>
            Update password
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
