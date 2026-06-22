import type { TimelineRecord } from './types';
import { bucket } from './selectors';

/** Composable filter state — every field narrows the set; empty arrays/strings mean "no constraint". */
export interface FilterState {
  months: string[];
  dateFrom: string;
  dateTo: string;
  members: string[];
  projects: string[]; // bucketed project labels
  workTypes: string[]; // bucketed desc_of_work labels
  clients: string[]; // detailing only, bucketed client labels
}

export const emptyFilters: FilterState = {
  months: [],
  dateFrom: '',
  dateTo: '',
  members: [],
  projects: [],
  workTypes: [],
  clients: [],
};

export function applyFilters(records: TimelineRecord[], f: FilterState): TimelineRecord[] {
  return records.filter((r) => {
    if (f.months.length && !f.months.includes(r.month)) return false;
    if (f.dateFrom && r.date < f.dateFrom) return false;
    if (f.dateTo && r.date > f.dateTo) return false;
    if (f.members.length && !f.members.includes(r.name)) return false;
    if (f.projects.length && !f.projects.includes(bucket(r.projects))) return false;
    if (f.workTypes.length && !f.workTypes.includes(bucket(r.desc_of_work))) return false;
    if (f.clients.length && !f.clients.includes(bucket(r.client))) return false;
    return true;
  });
}

export function activeFilterCount(f: FilterState): number {
  return (
    f.months.length +
    f.members.length +
    f.projects.length +
    f.workTypes.length +
    f.clients.length +
    (f.dateFrom ? 1 : 0) +
    (f.dateTo ? 1 : 0)
  );
}
