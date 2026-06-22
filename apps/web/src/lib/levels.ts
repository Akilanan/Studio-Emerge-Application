/**
 * Single source of truth for how a detailer level enum is shown to humans.
 * Detailers read as "Junior/Senior Detailer" (not bare "Junior"/"Senior"), architects as "Junior/Senior Architect".
 * NOTE: this is the DETAILER LEVEL, a different concept from the user ROLE (ADMIN/SENIOR/JUNIOR) — do not reuse for roles.
 */
import type { DetailerLevel } from '@detailer/scoring';

export const DETAILER_LEVELS: DetailerLevel[] = ['JUNIOR', 'SENIOR', 'JUNIOR_ARCHITECT', 'SENIOR_ARCHITECT'];

export const LEVEL_LABEL: Record<DetailerLevel, string> = {
  JUNIOR: 'Junior Detailer',
  SENIOR: 'Senior Detailer',
  JUNIOR_ARCHITECT: 'Junior Architect',
  SENIOR_ARCHITECT: 'Senior Architect',
};

/** Compact label for dense spots (dropdown options, chips). */
export const LEVEL_SHORT: Record<DetailerLevel, string> = {
  JUNIOR: 'Jr Detailer',
  SENIOR: 'Sr Detailer',
  JUNIOR_ARCHITECT: 'Jr Architect',
  SENIOR_ARCHITECT: 'Sr Architect',
};

/** Badge color classes per level (kept next to the labels so the two never drift). */
export const LEVEL_BADGE_CLASS: Record<DetailerLevel, string> = {
  JUNIOR: 'bg-slate-100 text-slate-600',
  SENIOR: 'bg-brand-100 text-brand-700',
  JUNIOR_ARCHITECT: 'bg-emerald-100 text-emerald-700',
  SENIOR_ARCHITECT: 'bg-emerald-100 text-emerald-700',
};

export function levelLabel(level: DetailerLevel): string {
  return LEVEL_LABEL[level] ?? level;
}

/** True for the two architecture levels. */
export function isArchitect(level: DetailerLevel): boolean {
  return level === 'JUNIOR_ARCHITECT' || level === 'SENIOR_ARCHITECT';
}
