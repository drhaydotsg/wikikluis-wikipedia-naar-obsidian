import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Brain,
  CalendarDays,
  Command,
  CornerDownLeft,
  Download,
  FileText,
  FolderOutput,
  HelpCircle,
  LayoutDashboard,
  Moon,
  Network,
  Plus,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type {VaultResult} from '../types/vault';

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  group: 'Acties' | 'Navigatie' | 'Notities';
  icon:
    | 'plus'
    | 'sparkles'
    | 'download'
    | 'share'
    | 'theme'
    | 'folder'
    | 'graph'
    | 'dashboard'
    | 'brain'
    | 'calendar'
    | 'smartphone'
    | 'help'
    | 'note';
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  vaults: VaultResult[];
  isDark: boolean;
  isRunningQueue: boolean;
  hasQueue: boolean;
  onSelectNote: (vaultIdx: number, path: string) => void;
  onFocusInput: () => void;
  onLoadBasic: () => void;
  onSuggestAI: (mode: 'mixed' | 'niche') => void;
  onToggleTheme: () => void;
  onDownloadZip: () => void;
  onDownloadJson: () => void;
  onShareQueue: () => void;
  onConnectFolder: () => void;
  onOpenDashboard: () => void;
  onOpenStudyMode: () => void;
  onOpenOnThisDay: () => void;
  onOpenInstallApp: () => void;
  onOpenGraph: () => void;
  onOpenFaq: () => void;
  onOpenAbout: () => void;
}

function renderActionIcon(icon: PaletteAction['icon'], isDark: boolean) {
  const cls = 'w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400';
  switch (icon) {
    case 'plus':
      return <Plus className={cls} />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />;
    case 'download':
      return <Download className={cls} />;
    case 'share':
      return <Share2 className={cls} />;
    case 'theme':
      return isDark ? (
        <Sun className="w-4 h-4 shrink-0 text-amber-400" />
      ) : (
        <Moon className={cls} />
      );
    case 'folder':
      return <FolderOutput className={cls} />;
    case 'graph':
      return <Network className={cls} />;
    case 'dashboard':
      return <LayoutDashboard className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />;
    case 'brain':
      return <Brain className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />;
    case 'calendar':
      return <CalendarDays className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />;
    case 'smartphone':
      return <Smartphone className={cls} />;
    case 'help':
      return <HelpCircle className={cls} />;
    case 'note':
    default:
      return <FileText className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />;
  }
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  vaults,
  isDark,
  isRunningQueue,
  hasQueue,
  onSelectNote,
  onFocusInput,
  onLoadBasic,
  onSuggestAI,
  onToggleTheme,
  onDownloadZip,
  onDownloadJson,
  onShareQueue,
  onConnectFolder,
  onOpenDashboard,
  onOpenStudyMode,
  onOpenOnThisDay,
  onOpenInstallApp,
  onOpenGraph,
  onOpenFaq,
  onOpenAbout,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteAction[]>(() => {
    const q = query.trim().toLowerCase();

    const baseActions: PaletteAction[] = [
      {
        id: 'focus-input',
        label: 'Nieuw onderwerp toevoegen',
        hint: 'Focus invoerveld',
        group: 'Acties',
        icon: 'plus',
        onSelect: () => {
          onClose();
          onFocusInput();
        },
      },
      ...(!isRunningQueue
        ? [
            {
              id: 'load-basic',
              label: 'Basis-encyclopedie (8) in wachtrij zetten',
              hint: 'Sjabloon',
              group: 'Acties' as const,
              icon: 'plus' as const,
              onSelect: () => {
                onLoadBasic();
                onClose();
              },
            },
            {
              id: 'ai-mixed',
              label: 'AI: gevarieerde mix bedenken (8)',
              hint: 'AI-suggestie',
              group: 'Acties' as const,
              icon: 'sparkles' as const,
              onSelect: () => {
                onSuggestAI('mixed');
                onClose();
              },
            },
            {
              id: 'ai-niche',
              label: 'AI: pure niche-onderwerpen bedenken (8)',
              hint: 'AI-suggestie',
              group: 'Acties' as const,
              icon: 'sparkles' as const,
              onSelect: () => {
                onSuggestAI('niche');
                onClose();
              },
            },
          ]
        : []),
      ...(hasQueue
        ? [
            {
              id: 'share-queue',
              label: 'Deelbare link van wachtrij kopiëren',
              hint: 'URL-link',
              group: 'Acties' as const,
              icon: 'share' as const,
              onSelect: () => {
                onShareQueue();
                onClose();
              },
            },
          ]
        : []),
      ...(vaults.length > 0
        ? [
            {
              id: 'download-zip',
              label: 'Download volledige bundel (.zip)',
              hint: 'Obsidian',
              group: 'Acties' as const,
              icon: 'download' as const,
              onSelect: () => {
                onDownloadZip();
                onClose();
              },
            },
            {
              id: 'download-json',
              label: 'Exporteer kluisback-up (.json)',
              hint: 'Data',
              group: 'Acties' as const,
              icon: 'download' as const,
              onSelect: () => {
                onDownloadJson();
                onClose();
              },
            },
            {
              id: 'open-study-mode',
              label: 'Start Studiemodus (flitskaarten oefenen)',
              hint: 'Offline mogelijk',
              group: 'Acties' as const,
              icon: 'brain' as const,
              onSelect: () => {
                onClose();
                onOpenStudyMode();
              },
            },
            {
              id: 'open-graph',
              label: 'Open interactieve Kennisgraaf',
              hint: 'Weergave',
              group: 'Navigatie' as const,
              icon: 'graph' as const,
              onSelect: () => {
                onOpenGraph();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'open-on-this-day',
        label: 'Vandaag op Wikipedia NL (Dagnotitie)',
        hint: 'Historisch',
        group: 'Acties',
        icon: 'calendar',
        onSelect: () => {
          onClose();
          onOpenOnThisDay();
        },
      },
      {
        id: 'open-install-app',
        label: 'WikiKluis installeren als app (PWA)',
        hint: 'Met offline-disclaimer',
        group: 'Acties',
        icon: 'smartphone',
        onSelect: () => {
          onClose();
          onOpenInstallApp();
        },
      },
      {
        id: 'open-dashboard',
        label: 'Open Obsidian Kluis Dashboard',
        hint: 'Overzicht',
        group: 'Navigatie',
        icon: 'dashboard',
        onSelect: () => {
          onOpenDashboard();
          onClose();
        },
      },
      {
        id: 'connect-folder',
        label: 'Obsidian-map koppelen op computer',
        hint: 'Synchronisatie',
        group: 'Acties',
        icon: 'folder',
        onSelect: () => {
          onClose();
          onConnectFolder();
        },
      },
      {
        id: 'toggle-theme',
        label: isDark
          ? 'Schakel naar licht thema'
          : 'Schakel naar Obsidian donkere modus',
        hint: 'Weergave',
        group: 'Acties',
        icon: 'theme',
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'open-faq',
        label: 'Ga naar Veelgestelde vragen',
        hint: 'Hulp',
        group: 'Navigatie',
        icon: 'help',
        onSelect: () => {
          onClose();
          onOpenFaq();
        },
      },
      {
        id: 'open-about',
        label: 'Over WikiKluis & bronvermelding',
        hint: 'Info',
        group: 'Navigatie',
        icon: 'help',
        onSelect: () => {
          onClose();
          onOpenAbout();
        },
      },
    ];

    const matchingNotes: PaletteAction[] = [];
    if (vaults.length > 0) {
      outer: for (let vIdx = 0; vIdx < vaults.length; vIdx++) {
        const v = vaults[vIdx];
        for (const f of v.files) {
          const matchesQuery =
            !q ||
            f.title.toLowerCase().includes(q) ||
            v.topic.toLowerCase().includes(q) ||
            (f.category && f.category.toLowerCase().includes(q)) ||
            (q.length >= 2 && f.content.toLowerCase().includes(q));

          if (matchesQuery) {
            matchingNotes.push({
              id: `note-${vIdx}-${f.path}`,
              label: f.title,
              hint: v.topic,
              group: 'Notities',
              icon: 'note',
              onSelect: () => {
                onSelectNote(vIdx, f.path);
                onClose();
              },
            });
          }
          if (matchingNotes.length >= (q ? 18 : 6)) break outer;
        }
      }
    }

    const filteredActions = q
      ? baseActions.filter(
          (a) =>
            a.label.toLowerCase().includes(q) ||
            (a.hint && a.hint.toLowerCase().includes(q)),
        )
      : baseActions;

    return q ? [...matchingNotes, ...filteredActions] : [...filteredActions, ...matchingNotes];
  }, [
    query,
    vaults,
    isDark,
    isRunningQueue,
    hasQueue,
    onClose,
    onFocusInput,
    onLoadBasic,
    onSuggestAI,
    onShareQueue,
    onDownloadZip,
    onDownloadJson,
    onOpenGraph,
    onConnectFolder,
    onOpenDashboard,
    onOpenStudyMode,
    onOpenOnThisDay,
    onOpenInstallApp,
    onToggleTheme,
    onOpenFaq,
    onOpenAbout,
    onSelectNote,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length === 0 ? 0 : (prev + 1) % items.length,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length,
        );
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-slate-950/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Snelzoeken en opdrachten"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden animate-wk-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Zoek notities, onderwerpen of een opdracht..."
            aria-label="Zoek notities of opdrachten"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Geen notities of opdrachten gevonden voor “{query}”.
            </div>
          ) : (
            items.map((item, idx) => {
              const showGroupHeader =
                idx === 0 || items[idx - 1].group !== item.group;
              const isSelected = idx === activeIndex;

              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderActionIcon(item.icon, isDark)}
                      <span className="font-medium truncate">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                      {item.hint && <span className="truncate max-w-[140px]">{item.hint}</span>}
                      {isSelected && <CornerDownLeft className="w-3 h-3" />}
                    </span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#14171f] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Command className="w-3 h-3" />
            <span>Gebruik ↑ ↓ om te kiezen, Enter om te openen</span>
          </span>
          <span className="font-mono">Esc</span>
        </div>
      </div>
    </div>
  );
};
