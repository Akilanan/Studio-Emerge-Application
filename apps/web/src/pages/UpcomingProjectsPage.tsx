import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lightbulb, Pencil, Plus, Send, Trash2, X } from 'lucide-react';
import { UpcomingApi, apiError } from '@/lib/api';
import type { ProjectIdea, UpcomingProject } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import {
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
  StatusBadge,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';

/** Shared textarea styling — the UI kit ships an Input but no textarea. */
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';

const STATUS_OPTIONS = ['PLANNING', 'PROPOSED', 'APPROVED', 'SCHEDULED', 'ARCHIVED'] as const;

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function UpcomingProjectsPage() {
  const qc = useQueryClient();
  const { canEdit } = useAuth();
  const [newOpen, setNewOpen] = useState(false);

  const { data: projects, isLoading } = useQuery({
    queryKey: ['upcoming'],
    queryFn: () => UpcomingApi.list(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['upcoming'] });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upcoming Projects"
        subtitle="Plan forthcoming work together — anyone can add ideas"
        actions={
          canEdit ? (
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" /> New project
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : (projects ?? []).length === 0 ? (
        <EmptyState
          title="No upcoming projects yet"
          hint={
            canEdit
              ? 'Create the first project with the “New project” button — then anyone can add ideas to it.'
              : 'Projects added by managers will appear here for everyone to contribute ideas.'
          }
        />
      ) : (
        <div className="space-y-4">
          {(projects ?? []).map((project) => (
            <ProjectCard key={project.id} project={project} onChanged={invalidate} />
          ))}
        </div>
      )}

      <NewProjectDialog open={newOpen} onClose={() => setNewOpen(false)} onCreated={invalidate} />
    </div>
  );
}

function ProjectCard({ project, onChanged }: { project: UpcomingProject; onChanged: () => void }) {
  const { canEdit, isAdmin } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const remove = useMutation({
    mutationFn: () => UpcomingApi.remove(project.id),
    onSuccess: () => {
      onChanged();
      setConfirmDelete(false);
      toast.success('Project deleted');
    },
    onError: (e) => toast.error('Could not delete project', apiError(e)),
  });

  const ideas = [...(project.ideas ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {project.title}
            <StatusBadge status={project.status} />
            <span className="text-xs font-normal text-slate-400">
              {project.ideaCount} {project.ideaCount === 1 ? 'idea' : 'ideas'}
            </span>
          </CardTitle>
        </div>
        {(canEdit || isAdmin) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {canEdit && (
              <Button variant="secondary" className="h-8" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" /> Edit
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="ghost"
                className="h-8 px-2 text-score-bad hover:bg-score-bad-bg"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete project"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {project.description && (
          <p className="whitespace-pre-wrap text-sm text-slate-700">{project.description}</p>
        )}

        {/* Ideas list */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Ideas</p>
          {ideas.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">No ideas yet — be the first to add one.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {ideas.map((idea) => (
                <IdeaRow key={idea.id} idea={idea} canDelete={canEdit} onChanged={onChanged} />
              ))}
            </ul>
          )}
        </div>

        {/* Add-idea composer — any signed-in role */}
        <IdeaComposer projectId={project.id} onAdded={onChanged} />
      </CardContent>

      <EditProjectDialog open={editOpen} onClose={() => setEditOpen(false)} project={project} onSaved={onChanged} />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this project?"
        description={`“${project.title}” and all its ideas will be permanently removed.`}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </Card>
  );
}

function IdeaRow({
  idea,
  canDelete,
  onChanged,
}: {
  idea: ProjectIdea;
  canDelete: boolean;
  onChanged: () => void;
}) {
  const remove = useMutation({
    mutationFn: () => UpcomingApi.removeIdea(idea.id),
    onSuccess: () => {
      onChanged();
      toast.success('Idea removed');
    },
    onError: (e) => toast.error('Could not remove idea', apiError(e)),
  });

  return (
    <li className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap text-sm text-slate-700">{idea.content}</p>
        <p className="mt-0.5 text-xs text-slate-400">
          — {idea.byName ?? 'Anonymous'} · {formatDate(idea.createdAt)}
        </p>
      </div>
      {canDelete && (
        <button
          type="button"
          onClick={() => remove.mutate()}
          disabled={remove.isPending}
          className="mt-0.5 shrink-0 text-slate-300 transition-colors hover:text-score-bad disabled:opacity-50"
          aria-label="Delete idea"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

function IdeaComposer({ projectId, onAdded }: { projectId: string; onAdded: () => void }) {
  const [content, setContent] = useState('');

  const add = useMutation({
    mutationFn: () => UpcomingApi.addIdea(projectId, content.trim()),
    onSuccess: () => {
      onAdded();
      setContent('');
      toast.success('Idea added');
    },
    onError: (e) => toast.error('Could not add idea', apiError(e)),
  });

  return (
    <div className="border-t border-slate-100 pt-3">
      <Label className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-slate-400">
        <Lightbulb className="h-3.5 w-3.5" /> Add an idea
      </Label>
      <textarea
        rows={2}
        className={TEXTAREA_CLASS}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Share a thought, suggestion, or requirement…"
      />
      <div className="mt-2 flex justify-end">
        <Button
          className="h-8"
          onClick={() => add.mutate()}
          loading={add.isPending}
          disabled={content.trim().length < 1}
        >
          <Send className="h-4 w-4" /> Add
        </Button>
      </div>
    </div>
  );
}

function NewProjectDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<string>('PLANNING');
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTitle('');
    setDescription('');
    setStatus('PLANNING');
    setError(null);
  };

  const create = useMutation({
    mutationFn: () =>
      UpcomingApi.create({ title: title.trim(), description: description.trim() || undefined, status }),
    onSuccess: () => {
      onCreated();
      reset();
      onClose();
      toast.success('Project created');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Plus className="h-5 w-5 text-brand-600" /> New project
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Title</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Warehouse mezzanine extension"
          />
        </div>
        <div>
          <Label>Description</Label>
          <textarea
            rows={4}
            className={TEXTAREA_CLASS}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope, context, why it matters…"
          />
        </div>
        <div>
          <Label>Status</Label>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0) + s.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={title.trim().length < 2}
          >
            Create project
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}

function EditProjectDialog({
  open,
  onClose,
  project,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  project: UpcomingProject;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? '');
  const [status, setStatus] = useState<string>(project.status);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      UpcomingApi.update(project.id, { title: title.trim(), description: description.trim(), status }),
    onSuccess: () => {
      onSaved();
      setError(null);
      onClose();
      toast.success('Project updated');
    },
    onError: (e) => setError(apiError(e)),
  });

  const close = () => {
    setTitle(project.title);
    setDescription(project.description ?? '');
    setStatus(project.status);
    setError(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Pencil className="h-5 w-5 text-brand-600" /> Edit project
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Title</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <Label>Description</Label>
          <textarea
            rows={4}
            className={TEXTAREA_CLASS}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div>
          <Label>Status</Label>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0) + s.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={title.trim().length < 2}
          >
            Save changes
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
