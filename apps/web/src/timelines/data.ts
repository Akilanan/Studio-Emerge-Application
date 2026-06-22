import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TimelinesApi } from '@/lib/api';
import type { ReferenceData, SummaryStats, Team, TimelineRecord } from './types';

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  return (await res.json()) as T;
}

/** React Query key for the in-app (DB) entries of a team — invalidate this after add/delete. */
export const timelineEntriesKey = (team: Team) => ['timeline', team, 'entries'] as const;

/**
 * Timeline records = the static 2026 history (cached forever) MERGED with new in-app entries from the DB.
 * Loading/error track the static baseline; DB entries are additive and non-fatal (if the API is down the
 * dashboard still shows history). Newly logged entries appear as soon as the entries query refetches.
 */
export function useTimeline(team: Team) {
  const staticQ = useQuery({
    queryKey: ['timeline', team, 'static'],
    queryFn: () => fetchJson<TimelineRecord[]>(`/data/${team}_timeline.json`),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const entriesQ = useQuery({
    queryKey: timelineEntriesKey(team),
    queryFn: () => TimelinesApi.listEntries(team),
  });

  const data = useMemo<TimelineRecord[] | undefined>(() => {
    if (!staticQ.data && !entriesQ.data) return undefined;
    return [...(entriesQ.data ?? []), ...(staticQ.data ?? [])];
  }, [staticQ.data, entriesQ.data]);

  return {
    data,
    isLoading: staticQ.isLoading,
    isError: staticQ.isError,
    error: staticQ.error,
  };
}

export function useReference() {
  return useQuery({
    queryKey: ['timeline', 'reference'],
    queryFn: () => fetchJson<ReferenceData>('/data/reference.json'),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export function useSummary() {
  return useQuery({
    queryKey: ['timeline', 'summary'],
    queryFn: () => fetchJson<SummaryStats>('/data/summary_stats.json'),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
