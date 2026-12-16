import React, {useEffect, useState} from 'react';
import {
  CalendarDays,
  Download,
  ExternalLink,
  FilePlus2,
  Loader2,
  Plus,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';
import type {OnThisDayResponse} from '../types/vault';

interface OnThisDayModalProps {
  open: boolean;
  onClose: () => void;
  onAddTopicsToQueue: (topics: string[]) => void;
  onSaveDailyNote: (data: OnThisDayResponse) => Promise<void> | void;
  onDownloadDailyNote: (data: OnThisDayResponse) => void;
}

export const OnThisDayModal: React.FC<OnThisDayModalProps> = ({
  open,
  onClose,
  onAddTopicsToQueue,
  onSaveDailyNote,
  onDownloadDailyNote,
}) => {
  const [data, setData] = useState<OnThisDayResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  async function loadEvents(forceRefresh = false) {
    if (data && !forceRefresh) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/on-this-day');
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error || 'Kon gegevens van nl.wikipedia.org niet ophalen.',
        );
      }
      setData(json as OnThisDayResponse);
    } catch (err: unknown) {
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      setError(
        isOffline
          ? 'Je bent offline. Voor "Vandaag op Wikipedia NL" is een actieve internetverbinding nodig.'
          : err instanceof Error
            ? err.message
            : 'Ophalen mislukt.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      void loadEvents(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="on-this-day-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-wk-modal-in flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="on-this-day-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Vandaag op Wikipedia NL
                {data?.dateLabel ? ` — ${data.dateLabel}` : ''}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Historische gebeurtenissen om direct als dagnotitie op te slaan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => loadEvents(true)}
              aria-label="Vernieuwen"
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Sluiten"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
              <span>Gebeurtenissen van vandaag ophalen op nl.wikipedia.org...</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => loadEvents(true)}
                  className="font-semibold underline cursor-pointer"
                >
                  Opnieuw proberen
                </button>
              </div>
            </div>
          ) : data ? (
            <>
              {data.featuredTopics.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Uitgelichte Wikipedia-onderwerpen voor vandaag ({data.featuredTopics.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.featuredTopics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => {
                          onAddTopicsToQueue([topic]);
                        }}
                        title={`Voeg "${topic}" toe aan wachtrij`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-800 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200/80 dark:border-indigo-800 rounded-md transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{topic}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {data.events.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Geen gebeurtenissen gevonden voor vandaag.
                  </div>
                ) : (
                  data.events.map((ev, idx) => (
                    <div
                      key={`${ev.year}-${idx}`}
                      className="p-4 bg-white dark:bg-[#181b23] space-y-2"
                    >
                      <div className="flex items-start gap-3">
                        <span className="font-mono tabular-nums text-xs font-semibold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 px-2 py-0.5 rounded shrink-0">
                          {ev.year}
                        </span>
                        <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                          {ev.text}
                        </p>
                      </div>
                      {ev.pages.length > 0 && (
                        <div className="pl-14 flex flex-wrap items-center gap-2">
                          {ev.pages.map((p) => (
                            <a
                              key={p.title}
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-300"
                            >
                              <span>[[{p.title}]]</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Actions */}
        {data && !loading && !error && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#14171f] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onDownloadDailyNote(data)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download dagnotitie (.md)</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {data.featuredTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onAddTopicsToQueue(data.featuredTopics);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Alle {data.featuredTopics.length} in wachtrij</span>
                </button>
              )}

              <button
                type="button"
                disabled={savingNote}
                onClick={async () => {
                  setSavingNote(true);
                  try {
                    await onSaveDailyNote(data);
                    onClose();
                  } finally {
                    setSavingNote(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {savingNote ? 'Opslaan...' : 'Dagnotitie in kluis zetten'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
