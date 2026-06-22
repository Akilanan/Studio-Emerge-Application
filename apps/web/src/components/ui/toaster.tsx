import { useSyncExternalStore } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastVariant = 'success' | 'error' | 'info';
export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
}

// ---- tiny external store (no deps; callable from anywhere, hook-free) ----
let items: ToastItem[] = [];
const listeners = new Set<() => void>();
let counter = 0;
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(variant: ToastVariant, title: string, description?: string) {
  const id = ++counter;
  items = [...items, { id, title, description, variant }];
  emit();
  setTimeout(() => dismissToast(id), variant === 'error' ? 6000 : 3500);
  return id;
}

export const toast = {
  success: (title: string, description?: string) => push('success', title, description),
  error: (title: string, description?: string) => push('error', title, description),
  info: (title: string, description?: string) => push('info', title, description),
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const getSnapshot = () => items;

const META: Record<ToastVariant, { icon: typeof Info; border: string; iconCls: string }> = {
  success: { icon: CheckCircle2, border: 'border-l-score-good', iconCls: 'text-score-good' },
  error: { icon: XCircle, border: 'border-l-score-bad', iconCls: 'text-score-bad' },
  info: { icon: Info, border: 'border-l-brand-500', iconCls: 'text-brand-600' },
};

/** Mount once near the app root. Renders the live toast stack (top-right). */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-2">
      {list.map((t) => {
        const m = META[t.variant];
        const Icon = m.icon;
        return (
          <div
            key={t.id}
            role="status"
            className={cn(
              'animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border border-l-4 border-slate-200 bg-white p-3.5 shadow-lg shadow-slate-200/60',
              m.border,
            )}
          >
            <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', m.iconCls)} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>}
            </div>
            <button onClick={() => dismissToast(t.id)} className="shrink-0 text-slate-300 transition-colors hover:text-slate-500" aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
