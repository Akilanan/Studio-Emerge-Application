import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Download, Pencil, Search, Trash2 } from 'lucide-react';
import type { TimelineRecord, Team } from '@/timelines/types';
import { hoursOf } from '@/timelines/selectors';
import { timelineEntriesKey } from '@/timelines/data';
import { TimelinesApi, apiError } from '@/lib/api';
import { useAuth } from '@/auth/AuthContext';
import { Badge, Button, EmptyState, Input, Table, Td, Th } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

interface Column {
  key: keyof TimelineRecord;
  label: string;
  numeric?: boolean;
}

const ARCH_COLUMNS: Column[] = [
  { key: 'date', label: 'Date' },
  { key: 'name', label: 'Member' },
  { key: 'project_type', label: 'Type' },
  { key: 'projects', label: 'Project' },
  { key: 'stages', label: 'Stage' },
  { key: 'rev', label: 'Rev' },
  { key: 'type_of_work', label: '2D/3D' },
  { key: 'desc_of_work', label: 'Work' },
  { key: 'hours', label: 'Hours', numeric: true },
  { key: 'notes', label: 'Notes' },
];

const DET_COLUMNS: Column[] = [
  { key: 'date', label: 'Date' },
  { key: 'name', label: 'Member' },
  { key: 'client', label: 'Client' },
  { key: 'project_type', label: 'Type' },
  { key: 'projects', label: 'Project' },
  { key: 'building_no', label: 'Bldg' },
  { key: 'level', label: 'Level' },
  { key: 'rev', label: 'Rev' },
  { key: 'desc_of_work', label: 'Work' },
  { key: 'hours', label: 'Hours', numeric: true },
  { key: 'note', label: 'Note' },
];

const PAGE_SIZE = 25;

function cell(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

function toCsv(rows: TimelineRecord[], cols: Column[]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = cols.map((c) => c.label).join(',');
  const body = rows.map((r) => cols.map((c) => esc(c.key === 'hours' ? hoursOf(r) : r[c.key])).join(',')).join('\n');
  return `${header}\n${body}`;
}

export function EntriesTable({
  records,
  team,
  onEdit,
}: {
  records: TimelineRecord[];
  team: Team;
  /** When provided (and the user can edit), in-app rows get an inline edit button. */
  onEdit?: (entry: TimelineRecord) => void;
}) {
  const cols = team === 'architecture' ? ARCH_COLUMNS : DET_COLUMNS;
  const qc = useQueryClient();
  const { canEdit } = useAuth();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: keyof TimelineRecord; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState<TimelineRecord | null>(null);

  const hasDbRows = useMemo(() => records.some((r) => r.source === 'db'), [records]);
  const showActions = canEdit && hasDbRows;

  const del = useMutation({
    mutationFn: (id: string) => TimelinesApi.deleteEntry(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: timelineEntriesKey(team) });
      setDeleting(null);
      toast.success('Entry deleted', 'The dashboard has been updated.');
    },
    onError: (e) => toast.error('Could not delete entry', apiError(e)),
  });

  const searched = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((r) =>
      cols.some((c) => {
        const v = r[c.key];
        return v != null && String(v).toLowerCase().includes(needle);
      }),
    );
  }, [records, q, cols]);

  const sorted = useMemo(() => {
    const arr = [...searched];
    arr.sort((a, b) => {
      const av = sort.key === 'hours' ? hoursOf(a) : a[sort.key];
      const bv = sort.key === 'hours' ? hoursOf(b) : b[sort.key];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sort.dir;
      return String(av ?? '').localeCompare(String(bv ?? '')) * sort.dir;
    });
    return arr;
  }, [searched, sort]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const rows = sorted.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const toggleSort = (key: keyof TimelineRecord) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'date' || key === 'hours' ? -1 : 1 }));

  const exportCsv = () => {
    const blob = new Blob([toCsv(sorted, cols)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${team}-timeline.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search notes, work, project…" className="h-9 pl-8 text-sm" />
        </div>
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <span className="tabnum">{sorted.length.toLocaleString()} entries</span>
          <Button variant="secondary" onClick={exportCsv} className="h-9">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState title="No entries" hint="Adjust filters or search to see entries." />
      ) : (
        <>
          <div className="max-h-[520px] overflow-auto rounded-lg border border-slate-100">
            <Table>
              <thead>
                <tr>
                  {cols.map((c) => (
                    <Th key={String(c.key)} className={c.numeric ? 'text-right' : ''}>
                      <button onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 hover:text-slate-700">
                        {c.label}
                        {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                      </button>
                    </Th>
                  ))}
                  {showActions && <Th />}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id ?? i} className={r.source === 'db' ? 'bg-brand-50/40 hover:bg-brand-50' : 'hover:bg-slate-50'}>
                    {cols.map((c) => (
                      <Td key={String(c.key)} className={c.numeric ? 'tabnum text-right' : c.key === 'notes' || c.key === 'note' ? 'max-w-xs truncate text-slate-500' : ''}>
                        {c.key === 'date' && r.source === 'db' ? (
                          <span className="inline-flex items-center gap-1.5">
                            {cell(r[c.key])}
                            <Badge className="bg-brand-100 text-brand-700">new</Badge>
                          </span>
                        ) : c.key === 'hours' ? (
                          r.active ? (
                            <Badge className="bg-emerald-100 text-emerald-700">live</Badge>
                          ) : (
                            hoursOf(r).toFixed(2)
                          )
                        ) : (
                          cell(r[c.key])
                        )}
                      </Td>
                    ))}
                    {showActions && (
                      <Td className="text-right">
                        {r.source === 'db' && r.id && (
                          <div className="flex items-center justify-end gap-1">
                            {onEdit && (
                              <button
                                onClick={() => onEdit(r)}
                                title="Edit entry"
                                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-brand-50 hover:text-brand-600"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => setDeleting(r)}
                              title="Delete entry"
                              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-score-bad"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
            <span>Page {safePage + 1} of {pageCount}</span>
            <div className="flex gap-2">
              <Button variant="secondary" className="h-8" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Prev</Button>
              <Button variant="secondary" className="h-8" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next</Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Delete this entry?"
        description={deleting ? `${deleting.name} · ${deleting.date} · ${hoursOf(deleting).toFixed(2)}h — this removes it from the dashboard.` : ''}
        confirmLabel="Delete entry"
        loading={del.isPending}
        onConfirm={() => deleting?.id && del.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
