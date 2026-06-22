import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { BillingApi, apiError, type BillingInvoiceInput, type BillingProjectInput } from '@/lib/api';
import type {
  BillingCurrency,
  BillingInvoice,
  BillingInvoiceType,
  BillingPaymentStatus,
  BillingProject,
  BillingTotals,
} from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  FieldError,
  Input,
  KpiCard,
  Label,
  PageHeader,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

// ---- formatting helpers ----

/** Format an amount in its currency: INR uses ₹ + en-IN grouping, USD uses $ + en-US. */
function money(amount: number | null | undefined, currency: BillingCurrency): string {
  const value = amount ?? 0;
  if (currency === 'USD') {
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

// ---- status / type styling ----

const PAYMENT_STATUS_LABEL: Record<BillingPaymentStatus, string> = {
  NOT_INVOICED: 'Not invoiced',
  INVOICED: 'Invoiced',
  RECEIVED: 'Received',
};
const PAYMENT_STATUS_BADGE: Record<BillingPaymentStatus, string> = {
  NOT_INVOICED: 'bg-slate-100 text-slate-600',
  INVOICED: 'bg-blue-100 text-blue-700',
  RECEIVED: 'bg-emerald-100 text-emerald-700',
};
const PAYMENT_STATUSES: BillingPaymentStatus[] = ['NOT_INVOICED', 'INVOICED', 'RECEIVED'];

const INVOICE_TYPE_BADGE: Record<BillingInvoiceType, string> = {
  PROFORMA: 'bg-amber-100 text-amber-700',
  TAX: 'bg-brand-50 text-brand-700',
};
const INVOICE_TYPE_LABEL: Record<BillingInvoiceType, string> = {
  PROFORMA: 'Proforma',
  TAX: 'Tax',
};

/** Open the print view for an invoice in a new tab. */
function openInvoicePrint(inv: BillingInvoice) {
  const type = inv.invoiceType === 'PROFORMA' ? 'proforma' : 'tax';
  window.open(`/billing/invoices/${inv.id}/print?type=${type}`, '_blank');
}

/** Describe the tax basis for an invoice line. */
function taxLabel(inv: BillingInvoice): string {
  if (inv.taxPercent <= 0) return '—';
  return inv.interState ? `IGST ${inv.taxPercent}%` : `CGST+SGST ${inv.taxPercent}%`;
}

// ============================================================================

export function BillingPage() {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();

  const [open, setOpen] = useState<Set<string>>(new Set());
  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<BillingProject | null>(null);
  const [deletingProject, setDeletingProject] = useState<BillingProject | null>(null);

  // Invoice dialog state: which project to add to, or which invoice to edit.
  const [invoiceProject, setInvoiceProject] = useState<BillingProject | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<BillingInvoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<BillingInvoice | null>(null);

  const { data: projects, isLoading } = useQuery({
    queryKey: ['billing-projects'],
    queryFn: () => BillingApi.projects(),
  });
  const { data: summary } = useQuery({
    queryKey: ['billing-summary'],
    queryFn: () => BillingApi.summary(),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['billing-projects'] });
    qc.invalidateQueries({ queryKey: ['billing-summary'] });
  };

  const removeProject = useMutation({
    mutationFn: (id: string) => BillingApi.removeProject(id),
    onSuccess: () => {
      setDeletingProject(null);
      invalidate();
      toast.success('Project deleted');
    },
    onError: (err) => {
      setDeletingProject(null);
      toast.error('Could not delete project', apiError(err));
    },
  });

  const removeInvoice = useMutation({
    mutationFn: (id: string) => BillingApi.removeInvoice(id),
    onSuccess: () => {
      setDeletingInvoice(null);
      invalidate();
      toast.success('Invoice deleted');
    },
    onError: (err) => {
      setDeletingInvoice(null);
      toast.error('Could not delete invoice', apiError(err));
    },
  });

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const hasData = (projects?.length ?? 0) > 0;
  const inr = summary?.inr;
  const usd = summary?.usd;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Project Billing Tracker"
        subtitle="Studio Emerge — billed, received and pending across every project stage."
        actions={
          isAdmin ? (
            <Button onClick={() => setAddProjectOpen(true)}>
              <Plus className="h-4 w-4" /> Add project
            </Button>
          ) : undefined
        }
      />

      {/* Summary band */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="INR Billed" value={money(inr?.billed, 'INR')} hint={`${inr?.count ?? 0} invoices`} />
          <KpiCard label="INR Received" value={money(inr?.received, 'INR')} accent="text-score-good" />
          <KpiCard label="INR Pending" value={money(inr?.pending, 'INR')} accent="text-score-warn" />
          <KpiCard label="INR Tax" value={money(inr?.tax, 'INR')} />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="USD Billed" value={money(usd?.billed, 'USD')} hint={`${usd?.count ?? 0} invoices`} />
          <KpiCard label="USD Received" value={money(usd?.received, 'USD')} accent="text-score-good" />
          <KpiCard label="USD Pending" value={money(usd?.pending, 'USD')} accent="text-score-warn" />
        </div>
      </div>

      {/* Project register */}
      <Card>
        <CardHeader>
          <CardTitle>Project Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : !hasData ? (
            <EmptyState
              title="No projects yet"
              hint={
                isAdmin
                  ? 'Add your first project to start tracking billing.'
                  : 'A manager can add projects to start tracking billing.'
              }
              action={
                isAdmin ? (
                  <Button onClick={() => setAddProjectOpen(true)}>
                    <Plus className="h-4 w-4" /> Add project
                  </Button>
                ) : undefined
              }
            />
          ) : (
            (projects ?? []).map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                expanded={open.has(project.id)}
                isAdmin={isAdmin}
                onToggle={() => toggle(project.id)}
                onEdit={() => setEditingProject(project)}
                onDelete={() => setDeletingProject(project)}
                onAddInvoice={() => {
                  setInvoiceProject(project);
                  setEditingInvoice(null);
                }}
                onEditInvoice={(inv) => {
                  setInvoiceProject(project);
                  setEditingInvoice(inv);
                }}
                onDeleteInvoice={(inv) => setDeletingInvoice(inv)}
              />
            ))
          )}
        </CardContent>
      </Card>

      {/* Project add / edit dialogs */}
      <ProjectDialog open={addProjectOpen} onClose={() => setAddProjectOpen(false)} onSaved={invalidate} />
      <ProjectDialog
        open={!!editingProject}
        project={editingProject}
        onClose={() => setEditingProject(null)}
        onSaved={invalidate}
      />

      {/* Invoice add / edit dialog */}
      <InvoiceDialog
        open={!!invoiceProject}
        project={invoiceProject}
        invoice={editingInvoice}
        onClose={() => {
          setInvoiceProject(null);
          setEditingInvoice(null);
        }}
        onSaved={invalidate}
      />

      {/* Delete confirms */}
      <ConfirmDialog
        open={!!deletingProject}
        title={`Delete "${deletingProject?.name ?? ''}"?`}
        description="This permanently removes the project and all of its invoice lines. This cannot be undone."
        confirmLabel="Delete project"
        loading={removeProject.isPending}
        onConfirm={() => deletingProject && removeProject.mutate(deletingProject.id)}
        onClose={() => setDeletingProject(null)}
      />
      <ConfirmDialog
        open={!!deletingInvoice}
        title="Delete this invoice line?"
        description={
          deletingInvoice
            ? `Stage ${deletingInvoice.stageNo} — ${deletingInvoice.stageDescription}. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete invoice"
        loading={removeInvoice.isPending}
        onConfirm={() => deletingInvoice && removeInvoice.mutate(deletingInvoice.id)}
        onClose={() => setDeletingInvoice(null)}
      />
    </div>
  );
}

// ============================================================================
// Project row (card with expandable invoice table)
// ============================================================================

function ProjectRow({
  project,
  expanded,
  isAdmin,
  onToggle,
  onEdit,
  onDelete,
  onAddInvoice,
  onEditInvoice,
  onDeleteInvoice,
}: {
  project: BillingProject;
  expanded: boolean;
  isAdmin: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddInvoice: () => void;
  onEditInvoice: (inv: BillingInvoice) => void;
  onDeleteInvoice: (inv: BillingInvoice) => void;
}) {
  const t = project.totals;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      {/* Header row */}
      <div className="flex flex-wrap items-center gap-3 bg-slate-50/60 px-4 py-3">
        <button
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-expanded={expanded}
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <span className="w-8 shrink-0 text-xs font-medium tabular-nums text-slate-400">#{project.sno}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-800">{project.name}</p>
            <p className="truncate text-xs text-slate-400">
              {[project.client, project.location, project.projectType].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <Badge className="bg-slate-100 text-slate-600">{project.currency}</Badge>
          <Badge className="bg-slate-100 text-slate-600">{project.status}</Badge>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-4 text-right">
          <Totals currency={project.currency} totals={t} />
          {isAdmin && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" onClick={onAddInvoice} title="Add stage / invoice">
                <Plus className="h-4 w-4" /> Stage
              </Button>
              <Button variant="ghost" onClick={onEdit} title="Edit project">
                <Pencil className="h-4 w-4" />
              </Button>
              <Button variant="ghost" className="text-score-bad hover:bg-red-50" onClick={onDelete} title="Delete project">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Expanded invoice table */}
      {expanded && (
        <div className="border-t border-slate-200 bg-white">
          {project.invoices.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-slate-400">
              No invoice lines yet.
              {isAdmin && (
                <Button variant="ghost" className="ml-2" onClick={onAddInvoice}>
                  <Plus className="h-4 w-4" /> Add stage
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Stage</Th>
                  <Th>Invoice</Th>
                  <Th>Date</Th>
                  <Th className="text-right">Billed</Th>
                  <Th className="text-right">Received</Th>
                  <Th className="text-right">Pending</Th>
                  <Th>Tax</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {project.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <Td>
                      <span className="font-medium text-slate-700">{inv.stageNo}</span>
                      <span className="ml-2 text-slate-500">{inv.stageDescription}</span>
                    </Td>
                    <Td>
                      {inv.invoiceNumber ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="text-slate-700">{inv.invoiceNumber}</span>
                          {inv.invoiceType && (
                            <Badge className={INVOICE_TYPE_BADGE[inv.invoiceType]}>
                              {INVOICE_TYPE_LABEL[inv.invoiceType]}
                            </Badge>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-slate-500">{formatDate(inv.invoiceDate)}</Td>
                    <Td className="text-right tabular-nums text-slate-700">{money(inv.amountBilled, inv.currency)}</Td>
                    <Td className="text-right tabular-nums text-score-good">{money(inv.amountReceived, inv.currency)}</Td>
                    <Td className="text-right tabular-nums text-score-warn">{money(inv.amountPending, inv.currency)}</Td>
                    <Td className="whitespace-nowrap text-xs text-slate-500">{taxLabel(inv)}</Td>
                    <Td>
                      <Badge className={PAYMENT_STATUS_BADGE[inv.paymentStatus]}>
                        {PAYMENT_STATUS_LABEL[inv.paymentStatus]}
                      </Badge>
                    </Td>
                    <Td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {inv.invoiceNumber && (
                          <Button variant="ghost" onClick={() => openInvoicePrint(inv)} title="View invoice">
                            <ExternalLink className="h-4 w-4" /> View
                          </Button>
                        )}
                        {isAdmin && (
                          <>
                            <Button variant="ghost" onClick={() => onEditInvoice(inv)} title="Edit invoice">
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              className="text-score-bad hover:bg-red-50"
                              onClick={() => onDeleteInvoice(inv)}
                              title="Delete invoice"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      )}
    </div>
  );
}

/** Compact billed / received / pending readout for a project header. */
function Totals({ currency, totals }: { currency: BillingCurrency; totals: BillingTotals }) {
  return (
    <div className="hidden items-center gap-4 text-right sm:flex">
      <div>
        <p className="text-[10px] uppercase tracking-wide text-slate-400">Billed</p>
        <p className="text-sm font-semibold tabular-nums text-slate-700">{money(totals.billed, currency)}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wide text-slate-400">Received</p>
        <p className="text-sm font-semibold tabular-nums text-score-good">{money(totals.received, currency)}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wide text-slate-400">Pending</p>
        <p className="text-sm font-semibold tabular-nums text-score-warn">{money(totals.pending, currency)}</p>
      </div>
    </div>
  );
}

// ============================================================================
// Project add / edit dialog
// ============================================================================

interface ProjectForm {
  name: string;
  client: string;
  location: string;
  projectType: string;
  currency: BillingCurrency;
  gstin: string;
  status: string;
  notes: string;
}

const EMPTY_PROJECT: ProjectForm = {
  name: '',
  client: '',
  location: '',
  projectType: '',
  currency: 'INR',
  gstin: '',
  status: 'ACTIVE',
  notes: '',
};

function projectToForm(p: BillingProject): ProjectForm {
  return {
    name: p.name,
    client: p.client ?? '',
    location: p.location ?? '',
    projectType: p.projectType ?? '',
    currency: p.currency,
    gstin: p.gstin ?? '',
    status: p.status,
    notes: p.notes ?? '',
  };
}

function projectToBody(form: ProjectForm): BillingProjectInput {
  return {
    name: form.name.trim(),
    client: form.client.trim() || null,
    location: form.location.trim() || null,
    projectType: form.projectType.trim() || null,
    currency: form.currency,
    gstin: form.gstin.trim() || null,
    status: form.status.trim() || 'ACTIVE',
    notes: form.notes.trim() || null,
  };
}

function ProjectDialog({
  open,
  project,
  onClose,
  onSaved,
}: {
  open: boolean;
  project?: BillingProject | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!project;
  const [form, setForm] = useState<ProjectForm>(EMPTY_PROJECT);
  const [error, setError] = useState<string | null>(null);
  const [seededFor, setSeededFor] = useState<string | null>(null);

  const seedKey = project?.id ?? (open ? '__new__' : null);
  if (open && seedKey !== seededFor) {
    setForm(project ? projectToForm(project) : EMPTY_PROJECT);
    setError(null);
    setSeededFor(seedKey);
  }

  const close = () => {
    setSeededFor(null);
    onClose();
  };

  const save = useMutation({
    mutationFn: (body: BillingProjectInput) =>
      isEdit ? BillingApi.updateProject(project!.id, body) : BillingApi.createProject(body),
    onSuccess: () => {
      onSaved();
      toast.success(isEdit ? 'Project updated' : 'Project created');
      close();
    },
    onError: (err) => setError(apiError(err)),
  });

  const set = <K extends keyof ProjectForm>(k: K, v: ProjectForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-brand-600" />
          {isEdit ? 'Edit project' : 'New project'}
        </CardTitle>
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        <div>
          <Label>Project name</Label>
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Tower B detailing" autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Client</Label>
            <Input value={form.client} onChange={(e) => set('client', e.target.value)} placeholder="Company" />
          </div>
          <div>
            <Label>Location</Label>
            <Input value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="City / site" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Project type</Label>
            <Input value={form.projectType} onChange={(e) => set('projectType', e.target.value)} placeholder="e.g. Architecture" />
          </div>
          <div>
            <Label>Currency</Label>
            <Select value={form.currency} onChange={(e) => set('currency', e.target.value as BillingCurrency)}>
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>GSTIN</Label>
            <Input value={form.gstin} onChange={(e) => set('gstin', e.target.value)} placeholder="22AAAAA0000A1Z5" />
          </div>
          <div>
            <Label>Status</Label>
            <Input value={form.status} onChange={(e) => set('status', e.target.value)} placeholder="ACTIVE" />
          </div>
        </div>
        <div>
          <Label>Notes</Label>
          <Input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional notes" />
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate(projectToBody(form))} loading={save.isPending} disabled={form.name.trim().length < 2}>
            {isEdit ? 'Save changes' : 'Create project'}
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

// ============================================================================
// Invoice add / edit dialog
// ============================================================================

interface InvoiceForm {
  stageNo: string;
  stageDescription: string;
  invoiceNumber: string;
  invoiceType: '' | BillingInvoiceType;
  invoiceDate: string;
  amountBilled: string;
  amountReceived: string;
  receivedOn: string;
  taxPercent: string;
  interState: boolean;
  paymentStatus: BillingPaymentStatus;
  notes: string;
}

function emptyInvoice(currency: BillingCurrency, nextStageNo: number): InvoiceForm {
  return {
    stageNo: String(nextStageNo),
    stageDescription: '',
    invoiceNumber: '',
    invoiceType: '',
    invoiceDate: '',
    amountBilled: '',
    amountReceived: '',
    receivedOn: '',
    taxPercent: currency === 'USD' ? '0' : '18',
    interState: false,
    paymentStatus: 'NOT_INVOICED',
    notes: '',
  };
}

function invoiceToForm(inv: BillingInvoice): InvoiceForm {
  return {
    stageNo: String(inv.stageNo),
    stageDescription: inv.stageDescription,
    invoiceNumber: inv.invoiceNumber ?? '',
    invoiceType: inv.invoiceType ?? '',
    invoiceDate: inv.invoiceDate ? inv.invoiceDate.slice(0, 10) : '',
    amountBilled: String(inv.amountBilled),
    amountReceived: String(inv.amountReceived),
    receivedOn: inv.receivedOn ? inv.receivedOn.slice(0, 10) : '',
    taxPercent: String(inv.taxPercent),
    interState: inv.interState,
    paymentStatus: inv.paymentStatus,
    notes: inv.notes ?? '',
  };
}

function invoiceToBody(form: InvoiceForm): BillingInvoiceInput {
  const num = (s: string) => {
    const t = s.trim();
    return t === '' ? 0 : Number(t);
  };
  return {
    stageNo: form.stageNo.trim() === '' ? undefined : Number(form.stageNo),
    stageDescription: form.stageDescription.trim(),
    invoiceNumber: form.invoiceNumber.trim() || null,
    invoiceType: form.invoiceType === '' ? null : form.invoiceType,
    invoiceDate: form.invoiceDate || null,
    amountBilled: num(form.amountBilled),
    amountReceived: num(form.amountReceived),
    receivedOn: form.receivedOn || null,
    taxPercent: num(form.taxPercent),
    interState: form.interState,
    paymentStatus: form.paymentStatus,
    notes: form.notes.trim() || null,
  };
}

function InvoiceDialog({
  open,
  project,
  invoice,
  onClose,
  onSaved,
}: {
  open: boolean;
  project: BillingProject | null;
  invoice?: BillingInvoice | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!invoice;
  const currency = project?.currency ?? 'INR';
  const nextStageNo = useMemo(() => (project?.invoices.length ?? 0) + 1, [project]);

  const [form, setForm] = useState<InvoiceForm>(() => emptyInvoice(currency, nextStageNo));
  const [error, setError] = useState<string | null>(null);
  const [seededFor, setSeededFor] = useState<string | null>(null);

  // Re-seed whenever the dialog opens for a different invoice (or as a fresh add for a project).
  const seedKey = invoice?.id ?? (open && project ? `__new__${project.id}` : null);
  if (open && seedKey !== seededFor) {
    setForm(invoice ? invoiceToForm(invoice) : emptyInvoice(currency, nextStageNo));
    setError(null);
    setSeededFor(seedKey);
  }

  const close = () => {
    setSeededFor(null);
    onClose();
  };

  const save = useMutation({
    mutationFn: (body: BillingInvoiceInput) =>
      isEdit ? BillingApi.updateInvoice(invoice!.id, body) : BillingApi.addInvoice(project!.id, body),
    onSuccess: () => {
      onSaved();
      toast.success(isEdit ? 'Invoice updated' : 'Invoice added');
      close();
    },
    onError: (err) => setError(apiError(err)),
  });

  const set = <K extends keyof InvoiceForm>(k: K, v: InvoiceForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-brand-600" />
          {isEdit ? 'Edit stage / invoice' : 'Add stage / invoice'}
          {project && <span className="text-sm font-normal text-slate-400">· {project.name}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>Stage no.</Label>
            <Input type="number" step="1" value={form.stageNo} onChange={(e) => set('stageNo', e.target.value)} placeholder="1" />
          </div>
          <div className="col-span-2">
            <Label>Stage description</Label>
            <Input
              value={form.stageDescription}
              onChange={(e) => set('stageDescription', e.target.value)}
              placeholder="e.g. Concept design"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Invoice number</Label>
            <Input value={form.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} placeholder="INV-001" />
          </div>
          <div>
            <Label>Invoice type</Label>
            <Select value={form.invoiceType} onChange={(e) => set('invoiceType', e.target.value as '' | BillingInvoiceType)}>
              <option value="">— none —</option>
              <option value="PROFORMA">Proforma</option>
              <option value="TAX">Tax</option>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Invoice date</Label>
            <Input type="date" value={form.invoiceDate} onChange={(e) => set('invoiceDate', e.target.value)} />
          </div>
          <div>
            <Label>Received on</Label>
            <Input type="date" value={form.receivedOn} onChange={(e) => set('receivedOn', e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Amount billed ({currency})</Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              value={form.amountBilled}
              onChange={(e) => set('amountBilled', e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <Label>Amount received ({currency})</Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              value={form.amountReceived}
              onChange={(e) => set('amountReceived', e.target.value)}
              placeholder="0"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Tax %</Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              value={form.taxPercent}
              onChange={(e) => set('taxPercent', e.target.value)}
              placeholder="18"
            />
          </div>
          <div>
            <Label>Payment status</Label>
            <Select value={form.paymentStatus} onChange={(e) => set('paymentStatus', e.target.value as BillingPaymentStatus)}>
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PAYMENT_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={form.interState}
            onChange={(e) => set('interState', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Inter-state (IGST) — otherwise CGST + SGST
        </label>
        <div>
          <Label>Notes</Label>
          <Input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional notes" />
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate(invoiceToBody(form))}
            loading={save.isPending}
            disabled={!project || form.stageDescription.trim().length < 1}
          >
            {isEdit ? 'Save changes' : 'Add invoice'}
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
