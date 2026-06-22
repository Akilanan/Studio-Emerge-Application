/**
 * Client-side export of the timeline records the user currently sees.
 *
 * The dashboard merges a static-JSON baseline with DB entries in the browser, so the export
 * MUST operate over the already-filtered records passed in — not a backend query (that would
 * miss the static baseline rows). The records are POSTed to the API, which builds a true .xlsx
 * (via exceljs) and streams it back for the browser to save.
 */
import type { TimelineRecord } from './types';
import { TimelinesApi, apiError } from '@/lib/api';
import { toast } from '@/components/ui/toaster';

/**
 * Export the given (already-filtered) records as a .xlsx and trigger a browser download.
 * Columns: Date, Name, Time In, Time Out, Hours, Client, Project Type, Projects,
 * Building No, Rev, Level, Description of work, Stage, Note.
 */
export async function exportTimelineToFile(records: TimelineRecord[], team: string): Promise<void> {
  try {
    await TimelinesApi.exportXlsx(team, records as unknown as Array<Record<string, unknown>>);
  } catch (e) {
    toast.error('Could not export to Excel', apiError(e));
  }
}
