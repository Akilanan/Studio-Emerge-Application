import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AppraisalDrawing, AppraisalMonth, AppraisalPeriodSummary } from '@/lib/types';
import { cn, formatMinutes, pct } from '@/lib/utils';
import { ScorePill } from './score';
import { KraBreakdownTable } from './KraBreakdownTable';

export function PeriodAccordion({ months, levelMax }: { months: AppraisalMonth[]; levelMax: number }) {
  return (
    <div className="space-y-5">
      {months.map((month) => {
        const hasData = month.periods.some((p) => p.drawings.length > 0 || p.secondaryPercent !== null);
        return (
          <div key={month.month}>
            <h4 className="mb-2 text-sm font-semibold text-slate-500">{month.month}</h4>
            <div className="space-y-2">
              {month.periods.map((p) => (
                <PeriodRow key={p.periodIndex} period={p} levelMax={levelMax} />
              ))}
            </div>
            {!hasData && <p className="mt-1 text-xs text-slate-300">No evaluations logged this month.</p>}
          </div>
        );
      })}
    </div>
  );
}

function PeriodRow({ period, levelMax }: { period: AppraisalPeriodSummary; levelMax: number }) {
  const [open, setOpen] = useState(false);
  const empty = period.drawings.length === 0;

  return (
    <div className={cn('rounded-lg border', empty ? 'border-slate-100 bg-slate-50/40' : 'border-slate-200 bg-white')}>
      <button
        type="button"
        onClick={() => !empty && setOpen((o) => !o)}
        className={cn('flex w-full items-center gap-3 px-4 py-3 text-left', empty && 'cursor-default')}
      >
        {!empty ? (
          open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />
        ) : (
          <span className="h-4 w-4" />
        )}
        <span className="flex-1 text-sm font-medium text-slate-700">{period.label}</span>
        {period.secondaryPercent !== null && (
          <span className="text-xs text-slate-400">
            2nd track <ScorePill value={period.secondaryPercent} />
          </span>
        )}
        <span className="text-xs text-slate-400">{period.drawings.length} drawing{period.drawings.length === 1 ? '' : 's'}</span>
        {empty ? (
          <span className="text-xs text-slate-300">—</span>
        ) : (
          <ScorePill value={period.shopAverage} max={levelMax} />
        )}
      </button>

      {open && !empty && (
        <div className="space-y-2 border-t border-slate-100 px-4 py-3">
          {period.drawings.map((d) => (
            <DrawingRow key={d.id} drawing={d} levelMax={levelMax} />
          ))}
        </div>
      )}
    </div>
  );
}

function DrawingRow({ drawing, levelMax }: { drawing: AppraisalDrawing; levelMax: number }) {
  const [open, setOpen] = useState(false);
  const delay = Math.max(0, drawing.detailingMinutes - drawing.estimateMinutes);
  return (
    <div className="rounded-md border border-slate-100">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-3 py-2 text-left"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-700">{drawing.shopName}</p>
          <p className="text-xs text-slate-400">
            {drawing.projectName}
            {drawing.revision ? ` · ${drawing.revision}` : ''}
            {drawing.qcReviewer ? ` · QC ${drawing.qcReviewer}` : ''}
            {drawing.drawingDate ? ` · ${drawing.drawingDate}` : ''}
          </p>
        </div>
        {delay > 0 && <span className="text-xs text-score-warn">+{formatMinutes(delay)}</span>}
        <ScorePill value={drawing.computedScore} max={levelMax} />
      </button>
      {open && (
        <div className="border-t border-slate-100 px-3 py-3">
          <KraBreakdownTable lineItems={drawing.lineItems} />
          <p className="mt-2 text-right text-xs text-slate-400">
            Scored with rubric {drawing.rubricVersionLabel} · {pct(drawing.computedScore, 1)} of {pct(drawing.maxScore)}
          </p>
        </div>
      )}
    </div>
  );
}
