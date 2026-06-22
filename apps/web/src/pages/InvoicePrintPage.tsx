import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BillingApi } from '@/lib/api';
import type { BillingCurrency, BillingInvoiceDetail } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';

/** Format a money amount with the right symbol/locale for the invoice currency. */
function money(amount: number, currency: BillingCurrency): string {
  const symbol = currency === 'USD' ? '$' : '₹';
  const locale = currency === 'USD' ? 'en-US' : 'en-IN';
  return `${symbol}${(amount ?? 0).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Format an ISO yyyy-mm-dd date as "01 May 2026"; null/invalid → em dash. */
function formatDate(iso: string | null): string {
  if (!iso) return '—';
  // Parse the date portion explicitly so timezone offsets never shift the day.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '—';
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function InvoicePrintPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const type = params.get('type'); // 'proforma' | 'tax' | null

  const { data, isLoading, isError } = useQuery({
    queryKey: ['billing-invoice', id],
    queryFn: () => BillingApi.invoice(id),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm font-medium text-slate-600">Invoice not found</p>
      </div>
    );
  }

  return <InvoiceDocument invoice={data} type={type} />;
}

function InvoiceDocument({
  invoice,
  type,
}: {
  invoice: BillingInvoiceDetail;
  type: string | null;
}) {
  const { project } = invoice;
  const currency = invoice.currency;

  const isProforma = type === 'proforma' || invoice.invoiceType === 'PROFORMA';
  const docTitle = isProforma ? 'PROFORMA INVOICE' : 'TAX INVOICE';

  const halfRate = invoice.taxPercent / 2;
  const zeroRated = currency === 'USD' && invoice.taxPercent === 0;
  const hasTax = invoice.taxTotal > 0 || invoice.igst > 0 || invoice.cgst > 0 || invoice.sgst > 0;
  const balanceDue = Math.max(0, invoice.grandTotal - invoice.amountReceived);

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <style>{`
        @media print {
          @page { size: A4; margin: 16mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Toolbar — hidden when printing */}
      <div className="print:hidden mx-auto mb-6 flex max-w-[720px] items-center justify-between px-6">
        <Button
          variant="secondary"
          onClick={() => {
            window.close();
            // window.close() is a no-op for tabs the script didn't open.
            history.back();
          }}
        >
          Back
        </Button>
        <Button onClick={() => window.print()}>Print / Save as PDF</Button>
      </div>

      {/* A4 document */}
      <div className="mx-auto max-w-[720px] bg-white px-12 py-10 text-slate-800 shadow-sm print:max-w-none print:px-0 print:py-0 print:shadow-none">
        {/* Header */}
        <header className="flex items-start justify-between border-b border-slate-300 pb-6">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-slate-500">studio</p>
            <p className="text-3xl font-bold uppercase tracking-wide text-slate-900">Emerge</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold uppercase tracking-wide text-slate-900">{docTitle}</p>
            <p className="mt-2 text-sm text-slate-600">
              Invoice No: <span className="font-medium text-slate-800">{invoice.invoiceNumber || '—'}</span>
            </p>
            <p className="text-sm text-slate-600">
              Invoice Date:{' '}
              <span className="font-medium text-slate-800">{formatDate(invoice.invoiceDate)}</span>
            </p>
          </div>
        </header>

        {/* Bill To / From */}
        <section className="grid grid-cols-2 gap-8 py-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Bill To</p>
            <p className="mt-1.5 text-sm font-medium text-slate-900">{project.client || '—'}</p>
            {project.location && <p className="text-sm text-slate-600">{project.location}</p>}
            {project.gstin && <p className="mt-1 text-sm text-slate-600">GSTIN: {project.gstin}</p>}
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">From</p>
            <p className="mt-1.5 text-sm font-medium text-slate-900">Studio Emerge</p>
            <p className="mt-1 text-sm text-slate-600">GSTIN: (placeholder — to be filled)</p>
          </div>
        </section>

        {/* Line items */}
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2.5 pr-3 font-semibold">Description</th>
              <th className="py-2.5 pl-3 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200 align-top">
              <td className="py-3 pr-3">
                <p className="font-medium text-slate-900">{invoice.stageDescription}</p>
                <p className="mt-0.5 text-xs text-slate-500">{project.name}</p>
              </td>
              <td className="py-3 pl-3 text-right tabular-nums text-slate-900">
                {money(invoice.amountBilled, currency)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Totals */}
        <section className="mt-5 flex justify-end">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="tabular-nums text-slate-900">{money(invoice.amountBilled, currency)}</span>
            </div>

            {zeroRated ? (
              <div className="flex justify-end pt-0.5">
                <span className="text-xs italic text-slate-500">Zero-rated (export of services)</span>
              </div>
            ) : hasTax ? (
              invoice.interState ? (
                <div className="flex justify-between">
                  <span className="text-slate-600">IGST @ {invoice.taxPercent}%</span>
                  <span className="tabular-nums text-slate-900">{money(invoice.igst, currency)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">CGST @ {halfRate}%</span>
                    <span className="tabular-nums text-slate-900">{money(invoice.cgst, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">SGST @ {halfRate}%</span>
                    <span className="tabular-nums text-slate-900">{money(invoice.sgst, currency)}</span>
                  </div>
                </>
              )
            ) : null}

            <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-semibold">
              <span className="text-slate-900">Total</span>
              <span className="tabular-nums text-slate-900">{money(invoice.grandTotal, currency)}</span>
            </div>

            {invoice.amountReceived > 0 && (
              <>
                <div className="flex justify-between pt-1">
                  <span className="text-slate-600">Received</span>
                  <span className="tabular-nums text-slate-900">
                    {money(invoice.amountReceived, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-medium">
                  <span className="text-slate-700">Balance due</span>
                  <span className="tabular-nums text-slate-900">{money(balanceDue, currency)}</span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-10 border-t border-slate-200 pt-4">
          {invoice.notes && <p className="mb-3 whitespace-pre-line text-sm text-slate-600">{invoice.notes}</p>}
          {isProforma && (
            <p className="text-xs text-slate-500">
              This is a pro-forma invoice and not a valid tax invoice / demand for payment.
            </p>
          )}
          <p className="mt-1 text-xs text-slate-400">This is a computer-generated document.</p>
        </footer>
      </div>
    </div>
  );
}
