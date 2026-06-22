import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SalesTabs } from '@/components/SalesTabs';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Mail,
  Pencil,
  Phone,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { SalesCompaniesApi, apiError } from '@/lib/api';
import type { SalesCompany, SalesCompanyFollowUp } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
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
  Label,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

/** Shared textarea styling — the UI kit ships an Input but no textarea. */
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';

const MEETING_TYPES = ['Virtual', 'Physical', 'Phone'];

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

interface CompanyForm {
  name: string;
  city: string;
  contactName: string;
  email: string;
  phone: string;
  meetingType: string;
  meetingDate: string;
  comments: string;
}

const EMPTY_FORM: CompanyForm = {
  name: '',
  city: '',
  contactName: '',
  email: '',
  phone: '',
  meetingType: '',
  meetingDate: '',
  comments: '',
};

function fromCompany(c: SalesCompany): CompanyForm {
  return {
    name: c.name,
    city: c.city ?? '',
    contactName: c.contactName ?? '',
    email: c.email ?? '',
    phone: c.phone ?? '',
    meetingType: c.meetingType ?? '',
    meetingDate: c.meetingDate ? c.meetingDate.slice(0, 10) : '',
    comments: c.comments ?? '',
  };
}

/** Turn a form into an API body (empty strings -> null, except the required name). */
function toBody(form: CompanyForm) {
  return {
    name: form.name.trim(),
    city: form.city.trim() || null,
    contactName: form.contactName.trim() || null,
    email: form.email.trim() || null,
    phone: form.phone.trim() || null,
    meetingType: form.meetingType.trim() || null,
    meetingDate: form.meetingDate || null,
    comments: form.comments.trim() || null,
  };
}

export function SalesCompaniesPage() {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<SalesCompany | null>(null);

  const { data: companies, isLoading } = useQuery({
    queryKey: ['sales-companies'],
    queryFn: () => SalesCompaniesApi.list(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['sales-companies'] });

  const hasData = (companies?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Companies"
        subtitle="Potential clients & follow-ups"
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> New company
          </Button>
        }
      />

      <SalesTabs />

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : !hasData ? (
        <EmptyState
          title="No companies yet"
          hint="Add your first prospect to start tracking meetings and follow-ups."
          action={
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> New company
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {companies!.map((company) => (
            <CompanyCard
              key={company.id}
              company={company}
              isAdmin={isAdmin}
              onEdit={() => setEditing(company)}
              onChanged={invalidate}
            />
          ))}
        </div>
      )}

      <CompanyDialog open={addOpen} onClose={() => setAddOpen(false)} onSaved={invalidate} />
      <CompanyDialog
        open={!!editing}
        company={editing}
        onClose={() => setEditing(null)}
        onSaved={invalidate}
      />
    </div>
  );
}

function CompanyCard({
  company,
  isAdmin,
  onEdit,
  onChanged,
}: {
  company: SalesCompany;
  isAdmin: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const remove = useMutation({
    mutationFn: () => SalesCompaniesApi.remove(company.id),
    onSuccess: () => {
      onChanged();
      setConfirmDelete(false);
      toast.success('Company deleted');
    },
    onError: (e) => {
      setConfirmDelete(false);
      toast.error('Could not delete company', apiError(e));
    },
  });

  const contactBits = [company.contactName, company.email, company.phone].filter(Boolean);

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-4">
        <button
          type="button"
          onClick={() => setExpanded((o) => !o)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          {expanded ? (
            <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
          )}
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="truncate font-bold">{company.name}</span>
              {company.city && <span className="truncate text-sm font-normal text-slate-400">{company.city}</span>}
            </CardTitle>
            {contactBits.length > 0 && (
              <p className="mt-0.5 truncate text-sm text-slate-500">{contactBits.join(' · ')}</p>
            )}
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <Badge className="bg-brand-50 text-brand-700">
            {company.followUpCount} follow-up{company.followUpCount === 1 ? '' : 's'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
          {company.contactName && (
            <p className="flex items-center gap-2">
              <User className="h-4 w-4 shrink-0 text-slate-400" /> {company.contactName}
            </p>
          )}
          {company.email && (
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-slate-400" /> {company.email}
            </p>
          )}
          {company.phone && (
            <p className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-slate-400" /> {company.phone}
            </p>
          )}
          {(company.meetingType || company.meetingDate) && (
            <p className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 shrink-0 text-slate-400" />
              {company.meetingType ?? 'Meeting'}
              {company.meetingDate && ` · ${formatDate(company.meetingDate)}`}
            </p>
          )}
        </div>

        {company.comments && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Comments</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{company.comments}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="h-8" onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Edit
          </Button>
          {isAdmin && (
            <Button variant="ghost" className="h-8 text-score-bad" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          )}
        </div>

        {expanded && <FollowUps company={company} onChanged={onChanged} />}
      </CardContent>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete "${company.name}"?`}
        description="This permanently removes the company and all its follow-ups. This cannot be undone."
        confirmLabel="Delete company"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </Card>
  );
}

function FollowUps({ company, onChanged }: { company: SalesCompany; onChanged: () => void }) {
  const sorted = [...company.followUps].sort((a, b) => {
    const ta = new Date(a.at ?? a.createdAt).getTime();
    const tb = new Date(b.at ?? b.createdAt).getTime();
    return tb - ta;
  });

  return (
    <div className="space-y-3 border-t border-slate-100 pt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Meetings &amp; follow-ups</p>

      {sorted.length === 0 ? (
        <p className="text-sm text-slate-400">No meetings logged yet.</p>
      ) : (
        <ul className="space-y-2">
          <li className="hidden gap-3 px-3 text-xs font-semibold uppercase tracking-wide text-slate-400 sm:flex">
            <span className="w-28 shrink-0">Date</span>
            <span className="flex-1">Remarks</span>
            <span className="w-4 shrink-0" />
          </li>
          {sorted.map((f) => (
            <FollowUpRow key={f.id} followUp={f} onChanged={onChanged} />
          ))}
        </ul>
      )}

      <AddFollowUpComposer companyId={company.id} onChanged={onChanged} />
    </div>
  );
}

function FollowUpRow({ followUp, onChanged }: { followUp: SalesCompanyFollowUp; onChanged: () => void }) {
  const remove = useMutation({
    mutationFn: () => SalesCompaniesApi.removeFollowUp(followUp.id),
    onSuccess: () => {
      onChanged();
      toast.success('Follow-up removed');
    },
    onError: (e) => toast.error('Could not remove follow-up', apiError(e)),
  });

  return (
    <li className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
      <span className="mt-0.5 w-28 shrink-0 tabnum text-xs font-medium text-slate-500">
        {formatDate(followUp.at ?? followUp.createdAt)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Remarks</p>
        <p className="whitespace-pre-wrap text-sm text-slate-700">{followUp.note}</p>
      </div>
      <button
        type="button"
        onClick={() => remove.mutate()}
        disabled={remove.isPending}
        className="shrink-0 text-slate-300 transition-colors hover:text-score-bad disabled:opacity-50"
        aria-label="Remove meeting remarks"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

function AddFollowUpComposer({ companyId, onChanged }: { companyId: string; onChanged: () => void }) {
  const [at, setAt] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => SalesCompaniesApi.addFollowUp(companyId, { at: at || undefined, note: note.trim() }),
    onSuccess: () => {
      onChanged();
      setAt('');
      setNote('');
      setError(null);
      toast.success('Follow-up added');
    },
    onError: (e) => setError(apiError(e)),
  });

  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="sm:w-44">
          <Label>Meeting date</Label>
          <Input
            type="date"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            aria-label="Meeting date"
          />
        </div>
        <div className="flex-1">
          <Label>Remarks</Label>
          <textarea
            rows={2}
            className={TEXTAREA_CLASS}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Remarks — what was discussed or planned…"
            aria-label="Remarks"
          />
        </div>
        <Button
          className="shrink-0 sm:mt-6"
          onClick={() => add.mutate()}
          loading={add.isPending}
          disabled={note.trim().length < 1}
        >
          <Plus className="h-4 w-4" /> Add meeting
        </Button>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

function CompanyDialog({
  open,
  company,
  onClose,
  onSaved,
}: {
  open: boolean;
  company?: SalesCompany | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!company;
  const [form, setForm] = useState<CompanyForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  // Re-seed the form whenever a different record (or the add dialog) opens.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = company?.id ?? (open ? '__new__' : null);
  if (open && seedKey !== seededFor) {
    setForm(company ? fromCompany(company) : EMPTY_FORM);
    setError(null);
    setSeededFor(seedKey);
  }

  const close = () => {
    setSeededFor(null);
    onClose();
  };

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof toBody>) =>
      isEdit ? SalesCompaniesApi.update(company!.id, body) : SalesCompaniesApi.create(body),
    onSuccess: () => {
      onSaved();
      toast.success(isEdit ? 'Company updated' : 'Company created');
      close();
    },
    onError: (e) => setError(apiError(e)),
  });

  const set = <K extends keyof CompanyForm>(k: K, v: CompanyForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-brand-600" />
          {isEdit ? 'Edit company' : 'New company'}
        </CardTitle>
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        <div>
          <Label>Name</Label>
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Company name" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>City</Label>
            <Input value={form.city} onChange={(e) => set('city', e.target.value)} placeholder="City" />
          </div>
          <div>
            <Label>Contact name</Label>
            <Input
              value={form.contactName}
              onChange={(e) => set('contactName', e.target.value)}
              placeholder="Person"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => set('email', e.target.value)}
              placeholder="name@company.com"
            />
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="Phone number" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Meeting type</Label>
            <Select value={form.meetingType} onChange={(e) => set('meetingType', e.target.value)}>
              <option value="">— select —</option>
              {MEETING_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Meeting date</Label>
            <Input type="date" value={form.meetingDate} onChange={(e) => set('meetingDate', e.target.value)} />
          </div>
        </div>
        <div>
          <Label>Comments</Label>
          <textarea
            rows={4}
            className={TEXTAREA_CLASS}
            value={form.comments}
            onChange={(e) => set('comments', e.target.value)}
            placeholder="Notes about this prospect…"
          />
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate(toBody(form))}
            loading={save.isPending}
            disabled={form.name.trim().length < 2}
          >
            {isEdit ? 'Save changes' : 'Create company'}
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
