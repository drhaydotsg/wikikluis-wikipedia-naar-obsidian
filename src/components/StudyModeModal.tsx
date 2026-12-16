import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Brain,
  Check,
  ExternalLink,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {FlashcardItem, VaultResult} from '../types/vault';
import {extractVaultFlashcards} from '../utils/flashcards';

interface StudyModeModalProps {
  open: boolean;
  onClose: () => void;
  vaults: VaultResult[];
  initialTopic?: string;
  onOpenNote?: (topic: string, path: string) => void;
}

export const StudyModeModal: React.FC<StudyModeModalProps> = ({
  open,
  onClose,
  vaults,
  initialTopic,
  onOpenNote,
}) => {
  const [selectedTopic, setSelectedTopic] = useState<string>('ALL');
  const [deck, setDeck] = useState<FlashcardItem[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [masteredCount, setMasteredCount] = useState(0);
  const [repeatCount, setRepeatCount] = useState(0);
  const [totalInitial, setTotalInitial] = useState(0);

  const topics = useMemo(() => vaults.map((v) => v.topic), [vaults]);

  const rebuildDeck = useCallback(
    (topicKey: string, shuffled = false) => {
      const cards = extractVaultFlashcards(
        vaults,
        topicKey === 'ALL' ? undefined : topicKey,
      );
      const next = [...cards];
      if (shuffled) {
        for (let i = next.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [next[i], next[j]] = [next[j], next[i]];
        }
      }
      setDeck(next);
      setTotalInitial(next.length);
      setMasteredCount(0);
      setRepeatCount(0);
      setFlipped(false);
    },
    [vaults],
  );

  useEffect(() => {
    if (!open) return;
    const targetTopic =
      initialTopic && topics.includes(initialTopic) ? initialTopic : 'ALL';
    setSelectedTopic(targetTopic);
    rebuildDeck(targetTopic, false);
  }, [open, initialTopic, topics, rebuildDeck]);

  const currentCard = deck[0] || null;
  const isFinished = open && totalInitial > 0 && deck.length === 0;

  const handleGrade = useCallback(
    (known: boolean) => {
      if (!currentCard) return;
      setFlipped(false);
      if (known) {
        setMasteredCount((c) => c + 1);
        setDeck((prev) => prev.slice(1));
      } else {
        setRepeatCount((c) => c + 1);
        setDeck((prev) => {
          if (prev.length <= 1) return prev;
          const [first, ...rest] = prev;
          const insertAt = Math.min(rest.length, 3);
          return [...rest.slice(0, insertAt), first, ...rest.slice(insertAt)];
        });
      }
    },
    [currentCard],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (!currentCard) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && (e.key === '1' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        handleGrade(false);
      } else if (flipped && (e.key === '2' || e.key === 'ArrowRight')) {
        e.preventDefault();
        handleGrade(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, currentCard, flipped, handleGrade, onClose]);

  if (!open) return null;

  const progressPct =
    totalInitial > 0
      ? Math.min(100, Math.round((masteredCount / totalInitial) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-mode-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-wk-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
              <Brain className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="study-mode-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Studiemodus — Flitskaarten
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Werkt offline op al je opgeslagen kluizen (#flashcards)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {topics.length > 1 && (
              <select
                aria-label="Filter op onderwerp"
                value={selectedTopic}
                onChange={(e) => {
                  const nextTopic = e.target.value;
                  setSelectedTopic(nextTopic);
                  rebuildDeck(nextTopic, false);
                }}
                className="h-8 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                <option value="ALL">Alle onderwerpen ({topics.length})</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => rebuildDeck(selectedTopic, true)}
              title="Kaarten schudden"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Schudden</span>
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

        {/* Progress Bar */}
        {totalInitial > 0 && (
          <div className="px-6 py-2.5 bg-slate-50/70 dark:bg-[#14171f] border-b border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
              <span>
                Beheerst: <strong className="text-emerald-700 dark:text-emerald-400">{masteredCount}</strong> / {totalInitial}
              </span>
              <span>
                Nog in wachtrij: <strong>{deck.length}</strong>
                {repeatCount > 0 ? ` · Herhaald: ${repeatCount}` : ''}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full w-full bg-emerald-600 dark:bg-emerald-500 origin-left transition-transform duration-300"
                style={{transform: `scaleX(${Math.max(0.02, progressPct / 100)})`}}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-6 sm:p-8">
          {totalInitial === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Sparkles className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Geen studeerbare notities gevonden
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Genereer eerst een kluis of importeer een JSON-back-up om
                flitskaarten te oefenen.
              </p>
            </div>
          ) : isFinished ? (
            <div className="py-8 text-center space-y-4 animate-wk-fade-up">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Sessie voltooid!
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  Je hebt alle {totalInitial} kaarten doorgenomen
                  {repeatCount > 0
                    ? ` (met ${repeatCount} extra herhalingen)`
                    : ' in één keer goed!'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => rebuildDeck(selectedTopic, true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Opnieuw geschud starten</span>
                </button>
              </div>
            </div>
          ) : (
            currentCard && (
              <div className="space-y-5">
                {/* Flashcard Surface */}
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 hover:border-indigo-300 dark:hover:border-indigo-700 p-6 sm:p-7 min-h-[220px] flex flex-col justify-between gap-4 transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                >
                  <div className="flex items-center justify-between gap-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {currentCard.category
                        ? `${currentCard.category} · ${currentCard.sourceTitle}`
                        : currentCard.sourceTitle}
                    </span>
                    <span className="font-mono shrink-0 text-indigo-700 dark:text-indigo-400">
                      {flipped ? 'Antwoord' : 'Vraag'}
                    </span>
                  </div>

                  <div className="space-y-3 my-auto">
                    <div className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50 leading-snug">
                      {currentCard.question}
                    </div>

                    {flipped ? (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-200 leading-relaxed animate-wk-fade-up">
                        {currentCard.answer}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        Klik op de kaart of druk op <kbd className="px-1.5 py-0.5 font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">Spatie</kbd> om het antwoord te tonen.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                    <span>
                      {currentCard.fromMarkdownBlock
                        ? 'Bron: #flashcards blok'
                        : 'Automatisch uit notitie-intro'}
                    </span>
                    {onOpenNote && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenNote(
                            vaults.find((v) =>
                              v.files.some((f) => f.path === currentCard.sourcePath),
                            )?.topic || vaults[0]?.topic || '',
                            currentCard.sourcePath,
                          );
                          onClose();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.stopPropagation();
                            onOpenNote(
                              vaults.find((v) =>
                                v.files.some(
                                  (f) => f.path === currentCard.sourcePath,
                                ),
                              )?.topic || vaults[0]?.topic || '',
                              currentCard.sourcePath,
                            );
                            onClose();
                          }
                        }}
                        className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 hover:underline font-medium"
                      >
                        <span>Open notitie</span>
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </button>

                {/* Grading Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {!flipped ? (
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      className="w-full h-10 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer"
                    >
                      Toon antwoord (Spatie)
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 w-full">
                      <button
                        type="button"
                        onClick={() => handleGrade(false)}
                        className="h-10 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-lg transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Nog eens (1)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGrade(true)}
                        className="h-10 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Begrepen (2)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
