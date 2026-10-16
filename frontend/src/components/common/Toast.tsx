import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '../../i18n';

export type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  showToast: (message: string, kind?: ToastKind) => void;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ToastContext = createContext<ToastApi | null>(null);

const AUTO_DISMISS_MS = 4000;

// Rectangular, sparing, "device-like" toasts per DESIGN.md — a small stack in the
// bottom-right. role="status" + aria-live so screen readers announce write results.
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((item) => item.id !== id));
    const timer = timers.current[id];
    if (timer) {
      clearTimeout(timer);
      delete timers.current[id];
    }
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { id, kind, message }]);
      timers.current[id] = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
      showToast: (m, kind = 'info') => push(kind, m),
    }),
    [push]
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      Object.values(pending).forEach(clearTimeout);
    };
  }, []);

  const kindClass: Record<ToastKind, string> = {
    success: 'border-l-emerald-500 text-slate-800',
    error: 'border-l-rose-500 text-slate-800',
    info: 'border-l-blue-500 text-slate-800',
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]"
      >
        {toasts.map((toastItem) => (
          <div
            key={toastItem.id}
            className={`flex items-start justify-between gap-3 bg-white border border-slate-200 border-l-4 ${kindClass[toastItem.kind]} rounded-xl px-4 py-3 shadow-lg`}
          >
            <span className="text-sm font-medium">{toastItem.message}</span>
            <button
              onClick={() => dismiss(toastItem.id)}
              aria-label={t('common.dismissNotification')}
              className="text-lg leading-none text-slate-400 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
