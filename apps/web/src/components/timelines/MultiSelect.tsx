import { useMemo, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui';

/** Compact multi-select dropdown with search + checkboxes. Used across all timeline filters. */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  width = 'w-44',
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const filtered = useMemo(
    () => (q ? options.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : options),
    [options, q],
  );

  const toggle = (opt: string) =>
    onChange(selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt]);

  return (
    <div className={cn('relative', width)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
      >
        <span className="truncate">
          {label}
          {selected.length > 0 && <span className="ml-1.5 rounded-full bg-brand-100 px-1.5 text-xs text-brand-700">{selected.length}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
            <div className="mb-2 flex items-center gap-2">
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`} className="h-8 py-1 text-xs" />
              {selected.length > 0 && (
                <button type="button" onClick={() => onChange([])} className="text-slate-400 hover:text-slate-600" title="Clear">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mb-1 flex items-center gap-2 px-2 text-xs">
              <button
                type="button"
                onClick={() => onChange(Array.from(new Set([...selected, ...filtered])))}
                disabled={filtered.length === 0}
                className="text-brand-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
              >
                Select all
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => onChange([])}
                disabled={selected.length === 0}
                className="text-brand-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
              >
                Clear all
              </button>
            </div>
            <div className="max-h-60 overflow-auto">
              {filtered.length === 0 && <p className="px-2 py-3 text-center text-xs text-slate-400">No matches</p>}
              {filtered.map((opt) => {
                const on = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggle(opt)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                  >
                    <span className={cn('flex h-4 w-4 items-center justify-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate text-slate-700">{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
