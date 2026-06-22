import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Wallet, X } from 'lucide-react';
import type { BillableClient } from '@/lib/types';
import type { TimelineRecord } from '@/timelines/types';
import { BillableApi, apiError } from '@/lib/api';
import { groupByField } from '@/timelines/selectors';
import { normClient } from '@/timelines/billable';
import { cn } from '@/lib/utils';
import { Badge, Button, CardContent, CardHeader, CardTitle, Dialog, EmptyState } from '@/components/ui';
import { toast } from '@/components/ui/toaster';

/**
 * Admin tool: mark which client values count as "billable". Lists every distinct, non-blank client present
 * in the records with a toggle; toggling on creates a billable-client row, off removes it. Matching is on the
 * normalized (trimmed/lowercased) name, so the same id is reused regardless of casing/whitespace differences.
 */
export function ManageBillableDialog({
  records,
  billableClients,
  onClose,
}: {
  records: TimelineRecord[];
  billableClients: BillableClient[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Which row is mid-flight, so we can show a spinner and disable just that toggle.
  const [busy, setBusy] = useState<string | null>(null);

  // Distinct, non-blank client values present in the data, ordered by hours desc.
  const clients = useMemo(
    () =>
      groupByField(records, 'client')
        .filter((s) => normClient(s.key) !== '')
        .map((s) => ({ name: s.key, hours: s.hours, count: s.count })),
    [records],
  );

  // normalized name -> billable-client id (for removal / membership test).
  const billableById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of billableClients) m.set(normClient(c.name), c.id);
    return m;
  }, [billableClients]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['billable-clients'] });

  const addMut = useMutation({
    mutationFn: (name: string) => BillableApi.create(name),
    onSuccess: (_d, name) => {
      refresh();
      toast.success('Marked billable', `"${name}" now counts as billable.`);
    },
    onError: (e) => toast.error('Could not mark billable', apiError(e)),
    onSettled: () => setBusy(null),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => BillableApi.remove(id),
    onSuccess: (_d, _id) => {
      refresh();
      toast.success('Marked internal', 'Client moved back to internal.');
    },
    onError: (e) => toast.error('Could not update client', apiError(e)),
    onSettled: () => setBusy(null),
  });

  const toggle = (name: string) => {
    const norm = normClient(name);
    if (busy) return;
    setBusy(norm);
    const id = billableById.get(norm);
    if (id) removeMut.mutate(id);
    else addMut.mutate(name.trim());
  };

  // Billable entries with no matching client in the current data — surfaced so an admin can still remove them.
  const presentNorms = new Set(clients.map((c) => normClient(c.name)));
  const orphanBillable = billableClients.filter((c) => !presentNorms.has(normClient(c.name)));

  return (
    <Dialog open onClose={onClose} className="max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Wallet className="h-5 w-5 text-brand-600" /> Manage billable clients
        </CardTitle>
        <p className="mt-0.5 text-sm text-slate-400">
          Toggle which clients are billable. This drives the Billable-vs-internal split across the timeline reports.
        </p>
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        {clients.length === 0 ? (
          <EmptyState title="No clients in the data" hint="Log detailing entries with a client to classify them here." />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {clients.map((c) => {
              const norm = normClient(c.name);
              const on = billableById.has(norm);
              const rowBusy = busy === norm;
              return (
                <div key={c.name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-700">{c.name}</p>
                    <p className="text-xs text-slate-400">{c.hours.toLocaleString()} h · {c.count.toLocaleString()} entries</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(c.name)}
                    disabled={rowBusy || !!busy}
                    aria-pressed={on}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60',
                      on ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200',
                    )}
                  >
                    {rowBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : on ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                    {on ? 'Billable' : 'Internal'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div>
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Current billable list</p>
          {billableClients.length === 0 ? (
            <p className="text-xs text-slate-400">No clients are marked billable yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {billableClients.map((c) => (
                <Badge key={c.id} className="bg-emerald-100 text-emerald-700">{c.name}</Badge>
              ))}
            </div>
          )}
          {orphanBillable.length > 0 && (
            <div className="mt-2 space-y-1">
              <p className="text-xs text-slate-400">Billable entries not present in the current data:</p>
              {orphanBillable.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-600">{c.name}</span>
                  <button
                    type="button"
                    onClick={() => { if (!busy) { setBusy(normClient(c.name)); removeMut.mutate(c.id); } }}
                    disabled={!!busy}
                    className="text-xs font-medium text-score-bad hover:underline disabled:opacity-60"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="secondary" onClick={onClose}>Done</Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
