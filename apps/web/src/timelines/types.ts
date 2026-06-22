/** Time-tracking timeline domain types (Architecture + Detailing teams), loaded from /data/*.json. */

export type Team = 'architecture' | 'detailing';

/**
 * A single logged work block. Both teams share name/date/month/projects/desc_of_work/hours; the rest are
 * team-specific (optional here so one type serves the generic selectors). `hours` may be null (treated as 0).
 */
export interface TimelineRecord {
  /** Present only for entries logged in-app (persisted in the DB); static historical rows have none. */
  id?: string;
  source?: 'db';
  /** True while this is a live clock-in session (started, not yet clocked out). DB entries only. */
  active?: boolean;
  month: string;
  date: string; // ISO yyyy-mm-dd
  name: string;
  hours: number | null;
  time_in?: string | null;
  time_out?: string | null;
  projects?: string | null;
  desc_of_work?: string | null;
  project_type?: string | null;
  rev?: string | null;
  // architecture
  stages?: string | null;
  type_of_work?: string | null;
  notes?: string | null;
  // detailing
  client?: string | null;
  building_no?: string | null;
  level?: string | null;
  note?: string | null;
  // structured links (DB entries only)
  stage_id?: string | null;
  line_item_id?: string | null;
}

export interface ArchitectureReference {
  team: string[];
  project_types: string[];
  projects: string[];
  stages: string[];
  rev_no: string[];
  type_of_work: string[];
  description_of_work: string[];
}

export interface DetailingReference {
  team: string[];
  clients: string[];
  project_types: string[];
  projects: string[];
  building_no: string[];
  rev_no: string[];
  levels: string[];
  description_of_work: string[];
}

export interface ReferenceData {
  architecture: ArchitectureReference;
  detailing: DetailingReference;
}

export interface TeamSummary {
  total_records: number;
  total_hours: number;
  date_min: string;
  date_max: string;
  months: string[];
  hours_by_name: Record<string, number>;
  [key: string]: unknown;
}

export interface SummaryStats {
  architecture: TeamSummary;
  detailing: TeamSummary;
}
