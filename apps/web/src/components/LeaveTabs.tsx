import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

const TABS = [
  { to: '/leave', label: 'Leave', end: true },
  { to: '/permission', label: 'Permission', end: false },
];

/** Tab strip that unifies Leave + Permission under one "Time Off" entry. */
export function LeaveTabs() {
  return (
    <div className="flex gap-1 border-b border-slate-200">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              '-mb-px border-b-2 px-3.5 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </div>
  );
}
