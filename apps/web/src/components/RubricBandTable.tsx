import type { RubricBandView } from '@/lib/types';
import { Table, Td, Th } from './ui';
import { formatMinutes, pct } from '@/lib/utils';

/** Read-only display of the bands for a single metric. */
export function RubricBandTable({ metricName, inputType, bands }: { metricName: string; inputType: string; bands: RubricBandView[] }) {
  const isHours = inputType === 'HOURS';
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-slate-700">
        {metricName} <span className="text-xs font-normal text-slate-400">({isHours ? 'minutes delayed' : 'count'})</span>
      </p>
      <Table>
        <thead>
          <tr>
            <Th>Min</Th>
            <Th>Max</Th>
            <Th className="text-right">Score</Th>
          </tr>
        </thead>
        <tbody>
          {bands.map((b, i) => (
            <tr key={i}>
              <Td className="tabnum">{isHours ? formatMinutes(b.minValue ?? 0) : b.minValue ?? 0}</Td>
              <Td className="tabnum">
                {b.maxValue === null || b.maxValue === undefined
                  ? '∞'
                  : isHours
                    ? formatMinutes(b.maxValue)
                    : b.maxValue}
              </Td>
              <Td className="tabnum text-right font-semibold">{pct(b.scorePercent)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
