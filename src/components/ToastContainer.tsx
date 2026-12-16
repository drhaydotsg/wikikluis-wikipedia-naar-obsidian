import React from 'react';
import {AlertCircle, CheckCircle2, Info, X} from 'lucide-react';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'info' | 'error';
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto relative overflow-hidden bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-xs font-medium text-slate-800 dark:text-slate-100 animate-wk-fade-up"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {toast.kind === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            {toast.kind === 'info' && (
              <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            )}
            {toast.kind === 'error' && (
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            )}
            <span className="truncate">{toast.message}</span>
          </span>

          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Melding sluiten"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div
            className={`absolute bottom-0 left-0 right-0 h-0.5 animate-wk-toast-drain ${
              toast.kind === 'error'
                ? 'bg-red-500/70'
                : toast.kind === 'info'
                  ? 'bg-indigo-500/70'
                  : 'bg-emerald-500/70'
            }`}
          />
        </div>
      ))}
    </div>
  );
};
