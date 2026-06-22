import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Pencil, Play } from 'lucide-react';
import type { Team, TimelineRecord } from '@/timelines/types';
import { useReference, timelineEntriesKey } from '@/timelines/data';
import { isActiveSession, todayIso, nowHHMM, diffHours } from '@/timelines/sessions';
import { TimelinesApi, apiError, type TimelineEntryInput } from '@/lib/api';
import { useAuth } from '@/auth/AuthContext';
import { cn } from '@/lib/utils';
import {
  Button,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  FieldError,
  Input,
  Label,
} from '@/components/ui';
import { toast } from '@/components/ui/toaster';

const opt = (v: string) => (v.trim() === '' ? undefined : v.trim());

/** Input backed by a <datalist> so the user can pick a known value or type a new one. */
function SuggestInput({
  id,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
}) {
  const unique = [...new Set(options)];
  return (
    <>
      <Input list={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <datalist id={id}>
        {unique.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
        active ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200/60',
      )}
    >
      {children}
    </button>
  );
}

type Kind = 'live' | 'completed';

/**
 * Create or edit a timeline entry.
 *  - **Clock in** (`live`): log a start time only — no time-out / hours yet. Becomes an active session
 *    that ticks live until the worker clocks out. This is the new default for "Add entry".
 *  - **Completed**: the classic flow — in/out/hours for work that's already done (good for back-filling).
 *  - **Edit** (`entry` provided): pre-fills from an existing entry and PATCHes it; can also clock out
 *    (switch to Completed and fill the time out) or reopen (switch to Clock-in).
 * Mount conditionally so each open starts fresh.
 */
export function TimelineEntryDialog({
  team,
  entry,
  initialKind,
  onClose,
}: {
  team: Team;
  /** When provided, the dialog edits this entry instead of creating a new one. */
  entry?: TimelineRecord;
  /** Mode to open in when creating (ignored when editing). Defaults to a live clock-in. */
  initialKind?: Kind;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: reference } = useReference();
  const ref = reference?.[team];
  const teamNames = ref?.team ?? [];
  const isArch = team === 'architecture';
  const editing = !!entry;
  const now = new Date();

  const [kind, setKind] = useState<Kind>(() =>
    entry ? (isActiveSession(entry) ? 'live' : 'completed') : (initialKind ?? 'live'),
  );

  const [date, setDate] = useState(entry?.date ?? todayIso(now));
  // Prefill the worker's own name directly — don't gate on the async roster (reference) load, which
  // isn't warm on first open and would otherwise leave the field blank. The datalist still lets them edit.
  const [name, setName] = useState(() => entry?.name ?? user?.displayName ?? '');
  const [timeIn, setTimeIn] = useState(entry?.time_in ?? (entry ? '' : nowHHMM(now)));
  const [timeOut, setTimeOut] = useState(entry?.time_out ?? '');
  const [hours, setHours] = useState(entry && (entry.hours ?? 0) > 0 ? String(entry.hours) : '');
  const [projectType, setProjectType] = useState(entry?.project_type ?? '');
  const [projects, setProjects] = useState(entry?.projects ?? '');
  const [rev, setRev] = useState(entry?.rev ?? '');
  const [descOfWork, setDescOfWork] = useState(entry?.desc_of_work ?? '');
  // architecture
  const [stages, setStages] = useState(entry?.stages ?? '');
  const [typeOfWork, setTypeOfWork] = useState(entry?.type_of_work ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  // detailing
  const [client, setClient] = useState(entry?.client ?? '');
  const [buildingNo, setBuildingNo] = useState(entry?.building_no ?? '');
  const [level, setLevel] = useState(entry?.level ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  // Keep hours in lock-step with the in/out times (Completed kind): recompute when valid, and clear
  // when not (blank/`out <= in`) so a stale value can't silently persist after the times change.
  const syncHoursFromTimes = (nextIn: string, nextOut: string) => {
    const h = diffHours(nextIn, nextOut);
    setHours(h !== null ? String(h) : '');
  };

  // On create, omit blank fields (so they stay unset). On edit, always send the trimmed value so that
  // clearing a field actually clears it server-side (the API maps '' → null; an absent key is left alone).
  const str = editing ? (v: string) => v.trim() : opt;

  const buildBody = (): Partial<TimelineEntryInput> => {
    const base: Partial<TimelineEntryInput> = {
      date,
      name: name.trim(),
      timeIn: str(timeIn),
      projectType: str(projectType),
      projects: str(projects),
      rev: str(rev),
      descOfWork: str(descOfWork),
      ...(isArch
        ? { stages: str(stages), typeOfWork: str(typeOfWork), notes: str(notes) }
        : { client: str(client), buildingNo: str(buildingNo), level: str(level), note: str(note) }),
    };
    if (kind === 'live') {
      // Active session: clear any time-out / hours so it reads as "in progress".
      return { ...base, timeOut: '', hours: 0 };
    }
    return { ...base, timeOut: str(timeOut), hours: Number(hours) || 0 };
  };

  const mutation = useMutation({
    mutationFn: () =>
      editing && entry?.id
        ? TimelinesApi.updateEntry(entry.id, buildBody())
        : TimelinesApi.createEntry(team, buildBody() as TimelineEntryInput),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: timelineEntriesKey(team) });
      const who = name.trim();
      if (kind === 'live') {
        toast.success(editing ? 'Session updated' : 'Clocked in', `${who} is now active — clock out when you finish.`);
      } else {
        toast.success(editing ? 'Entry updated' : 'Entry added', `${who} · ${Number(hours) || 0}h logged for ${date}.`);
      }
      onClose();
    },
    onError: (e) => {
      setError(apiError(e));
      toast.error('Could not save entry', apiError(e));
    },
  });

  const canSave =
    name.trim().length > 0 && !!date && (kind === 'live' ? !!timeIn : Number(hours) > 0);

  const Icon = editing ? Pencil : kind === 'live' ? Play : CalendarPlus;
  const heading = editing ? 'Edit timeline entry' : kind === 'live' ? 'Clock in' : 'Log completed work';

  return (
    <Dialog open onClose={onClose} className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-5 w-5 text-brand-600" /> {heading}
        </CardTitle>
        <p className="mt-0.5 text-sm text-slate-400">
          {isArch ? 'Architecture' : 'Detailing'} team ·{' '}
          {kind === 'live'
            ? "log your start now — you'll clock out later"
            : 'enter the time you spent on a finished task'}
        </p>
      </CardHeader>
      <CardContent className="max-h-[72vh] space-y-4 overflow-y-auto">
        {/* Mode toggle */}
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          <Seg active={kind === 'live'} onClick={() => setKind('live')}>
            <Play className="h-4 w-4" /> {editing ? 'Active session' : 'Clock in now'}
          </Seg>
          <Seg active={kind === 'completed'} onClick={() => setKind('completed')}>
            <CalendarPlus className="h-4 w-4" /> {editing ? 'Completed' : 'Log completed work'}
          </Seg>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label>Team member</Label>
            <SuggestInput id="dl-name" value={name} onChange={setName} options={teamNames} placeholder="Your name" />
          </div>
        </div>

        {kind === 'live' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Clock-in time</Label>
              <Input type="time" value={timeIn} onChange={(e) => setTimeIn(e.target.value)} />
            </div>
            <div className="flex items-end">
              <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-700">
                Hours fill in automatically when you clock out.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <Label>Time in</Label>
              <Input type="time" value={timeIn} onChange={(e) => { setTimeIn(e.target.value); syncHoursFromTimes(e.target.value, timeOut); }} />
            </div>
            <div>
              <Label>Time out</Label>
              <Input type="time" value={timeOut} onChange={(e) => { setTimeOut(e.target.value); syncHoursFromTimes(timeIn, e.target.value); }} />
            </div>
            <div>
              <Label>Hours</Label>
              <Input type="number" min={0} step="0.01" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="e.g. 3.5" />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label>Project type</Label>
            <SuggestInput id="dl-ptype" value={projectType} onChange={setProjectType} options={ref?.project_types ?? []} />
          </div>
          <div>
            <Label>Project</Label>
            <SuggestInput id="dl-project" value={projects} onChange={setProjects} options={ref?.projects ?? []} />
          </div>
          <div>
            <Label>Revision</Label>
            <SuggestInput id="dl-rev" value={rev} onChange={setRev} options={ref?.rev_no ?? []} />
          </div>
        </div>

        {isArch ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Stage</Label>
              <SuggestInput id="dl-stage" value={stages} onChange={setStages} options={ref && 'stages' in ref ? ref.stages : []} />
            </div>
            <div>
              <Label>2D / 3D</Label>
              <SuggestInput id="dl-tow" value={typeOfWork} onChange={setTypeOfWork} options={ref && 'type_of_work' in ref ? ref.type_of_work : []} />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label>Client</Label>
              <SuggestInput id="dl-client" value={client} onChange={setClient} options={ref && 'clients' in ref ? ref.clients : []} />
            </div>
            <div>
              <Label>Building</Label>
              <SuggestInput id="dl-bldg" value={buildingNo} onChange={setBuildingNo} options={ref && 'building_no' in ref ? ref.building_no : []} />
            </div>
            <div>
              <Label>Level</Label>
              <SuggestInput id="dl-level" value={level} onChange={setLevel} options={ref && 'levels' in ref ? ref.levels : []} />
            </div>
          </div>
        )}

        <div>
          <Label>Description of work</Label>
          <SuggestInput id="dl-dow" value={descOfWork} onChange={setDescOfWork} options={ref?.description_of_work ?? []} placeholder="What are you working on?" />
        </div>

        <div>
          <Label>{isArch ? 'Notes' : 'Note'}</Label>
          {isArch ? (
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional detail…" />
          ) : (
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional detail…" />
          )}
        </div>

        <FieldError>{error}</FieldError>
        <div className="flex items-center justify-between pt-1">
          <p className="text-xs text-slate-400">Saved to the live dashboard immediately.</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!canSave}>
              {editing ? 'Save changes' : kind === 'live' ? 'Clock in' : 'Add entry'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Dialog>
  );
}
