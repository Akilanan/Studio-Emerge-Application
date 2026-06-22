import { AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import type { DetailerLevel } from '@detailer/scoring';
import { Badge } from './ui';
import { cn, pct, scoreColors } from '@/lib/utils';
import { LEVEL_BADGE_CLASS, LEVEL_LABEL, LEVEL_SHORT } from '@/lib/levels';

export function LevelBadge({ level, short = false }: { level: DetailerLevel; short?: boolean }) {
  const label = (short ? LEVEL_SHORT : LEVEL_LABEL)[level] ?? level;
  const cls = LEVEL_BADGE_CLASS[level] ?? 'bg-slate-100 text-slate-600';
  return <Badge className={cn(cls)}>{label}</Badge>;
}

/**
 * Score pill: shows the value as a percent, colored by fraction-of-max. Pairs color with an icon so it is
 * not color-only (accessibility).
 */
export function ScorePill({
  value,
  max = 1,
  decimals = 0,
  className,
}: {
  value: number | null | undefined;
  max?: number;
  decimals?: number;
  className?: string;
}) {
  const fraction = value === null || value === undefined ? null : value / max;
  const colors = scoreColors(fraction);
  const Icon = colors.band === 'GOOD' ? CheckCircle2 : colors.band === 'WARN' ? AlertTriangle : MinusCircle;
  return (
    <Badge className={cn('tabnum gap-1', colors.pill, className)}>
      {value !== null && value !== undefined && <Icon className="h-3 w-3" aria-hidden />}
      {pct(value, decimals)}
    </Badge>
  );
}

/** Circular SVG gauge for the headline yearly appraisal score. */
export function ScoreGauge({
  value,
  max,
  label,
  size = 168,
}: {
  value: number;
  max: number;
  label?: string;
  size?: number;
}) {
  const fraction = max > 0 ? Math.min(1, value / max) : 0;
  const stroke = 14;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * fraction;
  const colors = scoreColors(fraction);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.ring}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className={cn('tabnum text-3xl font-bold', colors.text)}>{pct(value, 0)}</span>
        <span className="text-xs text-slate-400">of {pct(max, 0)}</span>
        {label && <span className="mt-1 text-xs font-medium text-slate-500">{label}</span>}
      </div>
    </div>
  );
}
