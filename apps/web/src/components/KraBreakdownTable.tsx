import { METRIC_DISPLAY_NAMES, type MetricKey } from '@detailer/scoring';
import { Table, Td, Th } from './ui';
import { pct, formatMinutes } from '@/lib/utils';

/** Accepts both API line items (with displayName) and raw engine ScoredLineItems (without). */
interface LineItemLike {
  metric: MetricKey;
  displayName?: string;
  rawValue: number;
  weightage: number;
  bandPercent: number;
  weightedPercent: number;
}

/** Renders the per-KRA line items (QC1/QC2/… or External Error/RFI/…) for one shop drawing. */
export function KraBreakdownTable({ lineItems }: { lineItems: LineItemLike[] }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>KRA</Th>
          <Th className="text-right">Weightage</Th>
          <Th className="text-right">Raw</Th>
          <Th className="text-right">Band %</Th>
          <Th className="text-right">Weighted %</Th>
        </tr>
      </thead>
      <tbody>
        {lineItems.map((li) => (
          <tr key={li.metric}>
            <Td className="font-medium text-slate-700">{li.displayName ?? METRIC_DISPLAY_NAMES[li.metric]}</Td>
            <Td className="tabnum text-right text-slate-500">{(li.weightage * 100).toFixed(0)}%</Td>
            <Td className="tabnum text-right">
              {li.metric === 'TIMELINE' ? formatMinutes(li.rawValue) : li.rawValue}
            </Td>
            <Td className="tabnum text-right">{pct(li.bandPercent)}</Td>
            <Td className="tabnum text-right font-semibold text-slate-800">{pct(li.weightedPercent, 1)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
