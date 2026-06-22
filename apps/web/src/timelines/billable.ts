/**
 * Billable-vs-internal classification for timeline records.
 *
 * A record is "billable" when its `client` (normalized: trimmed + lowercased) appears in the
 * admin-managed billable-clients list. Everything else — including blank clients — is "internal".
 */
import type { BillableClient } from '@/lib/types';
import type { TimelineRecord } from './types';

/** Normalize a client name for case/whitespace-insensitive matching. */
export function normClient(client: string | null | undefined): string {
  return (client ?? '').trim().toLowerCase();
}

/** Build a Set of normalized billable client names from the admin list. */
export function billableNameSet(clients: BillableClient[] | undefined): Set<string> {
  return new Set((clients ?? []).map((c) => normClient(c.name)));
}

/** True when the record's client is in the billable set. */
export function isBillableRecord(rec: TimelineRecord, set: Set<string>): boolean {
  return set.has(normClient(rec.client));
}

export type BillableFilter = 'all' | 'billable' | 'internal';
