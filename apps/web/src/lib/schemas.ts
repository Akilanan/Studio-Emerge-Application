import { z } from 'zod';

/**
 * Counts per metric — an open record so custom rubric metrics (e.g. a newly-added "QC3") survive submit.
 * Keys are metric keys; values are non-negative ints. The relevant subset depends on detailer level and is
 * derived from the active rubric at render time (see `countsForLevelFromRubric`).
 */
export const countsSchema = z.record(z.string(), z.coerce.number().int().min(0));
export type CountsDto = z.infer<typeof countsSchema>;

export const logEvaluationSchema = z.object({
  employeeId: z.string().min(1, 'Select a detailer'),
  periodIndex: z.coerce.number().int().min(1).max(24),
  projectId: z.string().min(1, 'Select a project'),
  shopName: z.string().min(1, 'Shop name is required'),
  revision: z.string().optional(),
  qcReviewer: z.string().optional(),
  drawingDate: z.string().optional(),
  estimateMinutes: z.coerce.number().int().min(0),
  detailingMinutes: z.coerce.number().int().min(0),
  counts: countsSchema,
});
export type LogEvaluationForm = z.infer<typeof logEvaluationSchema>;
