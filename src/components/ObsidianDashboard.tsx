import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Flame,
  Folder,
  FolderOpen,
  FolderOutput,
  GitFork,
  Hash,
  HeartPulse,
  Layers,
  Lightbulb,
  Link2,
  Network,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildObsidianUri,
  formatBytes,
  supportsDirectoryPicker,
  type ConnectedDirectory,
  type ObsidianVaultAnalytics,
  type ScannedNoteMeta,
} from '../utils/vaultExport';
import {
  CrystalSparkMotion,
  DashboardHeroScene,
  FlowingLinksMotion,
  GraphBloomMotion,
  RadarScanMotion,
  VaultHealthRing,
} from './DashboardAnimations';
import {MarkdownViewer} from './MarkdownViewer';

export type DashboardWidgetId =
  | 'kpi'
  | 'scenes'
  | 'folders'
  | 'hubs'
  | 'tags'
  | 'recent'
  | 'tips';

type DashboardIconId =
  | 'sparkles'
  | 'compass'
  | 'brain'
  | 'layers'
  | 'book'
  | 'zap';

interface DashboardConfig {
  customTitle: string;
  icon: DashboardIconId;
  widgets: Record<DashboardWidgetId, boolean>;
}

const DASHBOARD_CONFIG_KEY = 'wikikluis_dashboard_config_v1';

const DEFAULT_CONFIG: DashboardConfig = {
  customTitle: '',
  icon: 'sparkles',
  widgets: {
    kpi: true,
    scenes: true,
    folders: true,
    hubs: true,
    tags: true,
    recent: true,
    tips: true,
  },
};

const WIDGET_LABELS: Array<{id: DashboardWidgetId; label: string}> = [
  {id: 'kpi', label: 'Kerncijfers (4 kaarten)'},
  {id: 'scenes', label: 'Bewegende kluis-scènes'},
  {id: 'folders', label: 'Mappenverdeling'},
  {id: 'hubs', label: 'Top Kennis-Hubs'},
  {id: 'tags', label: 'Tag-verkenner'},
  {id: 'recent', label: 'Recente notities & zoeker'},
  {id: 'tips', label: 'Gezondheidscheck & tips'},
];

const ICON_OPTIONS: Array<{
  id: DashboardIconId;
  label: string;
  Icon: React.FC<{className?: string}>;
}> = [
  {id: 'sparkles', label: 'Vonk', Icon: Sparkles},
  {id: 'compass', label: 'Kompas', Icon: Compass},
  {id: 'brain', label: 'Brein', Icon: Brain},
  {id: 'layers', label: 'Lagen', Icon: Layers},
  {id: 'book', label: 'Boek', Icon: BookOpen},
  {id: 'zap', label: 'Energie', Icon: Zap},
];

function loadDashboardConfig(): DashboardConfig {
  try {
    const raw = localStorage.getItem(DASHBOARD_CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<DashboardConfig>;
    return {
      customTitle: typeof parsed.customTitle === 'string' ? parsed.customTitle : '',
      icon: parsed.icon || 'sparkles',
      widgets: {
        ...DEFAULT_CONFIG.widgets,
        ...(parsed.widgets || {}),
      },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function useAnimatedCounter(target: number, durationMs = 520): number {
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const from = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

interface ObsidianDashboardProps {
  analytics: ObsidianVaultAnalytics | null;
  isScanning: boolean;
  connectedDir: ConnectedDirectory | null;
  hasGeneratedVaults: boolean;
  onConnectDirectory: () => Promise<void>;
  onUploadFolder: (files: FileList) => Promise<void>;
  onRescanDirectory: () => Promise<void>;
  onUseGeneratedBundle: () => void;
  onExportDashboardMarkdown: () => Promise<void>;
  onBackToBuilder: () => void;
}

export const ObsidianDashboard: React.FC<ObsidianDashboardProps> = ({
  analytics,
  isScanning,
  connectedDir,
  hasGeneratedVaults,
  onConnectDirectory,
  onUploadFolder,
  onRescanDirectory,
  onUseGeneratedBundle,
  onExportDashboardMarkdown,
  onBackToBuilder,
}) => {
  const [config, setConfig] = useState<DashboardConfig>(loadDashboardConfig);
  const [showCustomize, setShowCustomize] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<ScannedNoteMeta | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DASHBOARD_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage error
    }
  }, [config]);

  useEffect(() => {
    if (!previewNote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewNote(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewNote]);

  const animatedNotes = useAnimatedCounter(analytics?.totalNotes || 0);
  const animatedWords = useAnimatedCounter(analytics?.totalWords || 0);
  const animatedLinks = useAnimatedCounter(analytics?.totalWikilinks || 0);
  const animatedRatio = useAnimatedCounter(analytics?.connectedRatio || 0);

  const selectedIconObj =
    ICON_OPTIONS.find((i) => i.id === config.icon) || ICON_OPTIONS[0];
  const HeaderIcon = selectedIconObj.Icon;

  const filteredNotes = useMemo(() => {
    if (!analytics) return [];
    const q = searchQuery.trim().toLowerCase();
    return analytics.notes
      .filter((n) => {
        if (
          selectedFolder &&
          n.folder.split('/')[0].toLowerCase() !== selectedFolder.toLowerCase()
        ) {
          return false;
        }
        if (
          selectedTag &&
          !n.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())
        ) {
          return false;
        }
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.folder.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)) ||
          n.excerpt.toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [analytics, searchQuery, selectedFolder, selectedTag]);

  const availableTitles = useMemo(() => {
    const set = new Set<string>();
    if (analytics) {
      for (const n of analytics.notes) {
        set.add(n.title.toLowerCase());
      }
    }
    return set;
  }, [analytics]);

  const triggerFolderInput = () => {
    folderInputRef.current?.click();
  };

  const handleFolderFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await onUploadFolder(files);
    }
    e.target.value = '';
  };

  const toggleWidget = (id: DashboardWidgetId) => {
    setConfig((prev) => ({
      ...prev,
      widgets: {
        ...prev.widgets,
        [id]: !prev.widgets[id],
      },
    }));
  };

  const readingHours = analytics
    ? Math.max(1, Math.round(analytics.totalWords / 12000))
    : 0;

  return (
    <div className="space-y-8 animate-wk-fade-up">
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        onChange={handleFolderInputChangeWrap(handleFolderFileChange)}
        className="hidden"
        aria-hidden="true"
      />

      {!analytics ? (
        <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-400 mb-3">
                <HeaderIcon className="w-4 h-4 animate-wk-float" />
                <span>Obsidian Kluis Dashboard</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Bouw een levendig dashboard van jouw Obsidian-kluis
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Koppel je lokale Obsidian-map en bekijk direct al je notities,
                mappen, tags, kennisverbindingen en geanimeerde grafieken in één
                aanpasbaar overzicht. Exporteer het dashboard daarna als{' '}
                <span className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                  00 - WikiKluis Dashboard.md
                </span>{' '}
                terug naar Obsidian.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {supportsDirectoryPicker() && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onConnectDirectory}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <FolderOutput className="w-4 h-4" />
                    <span>
                      {isScanning ? 'Kluis scannen...' : 'Koppel Obsidian-map'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isScanning}
                  onClick={triggerFolderInput}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Selecteer kluismap (alle browsers)</span>
                </button>

                {hasGeneratedVaults && (
                  <button
                    type="button"
                    onClick={onUseGeneratedBundle}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Toon WikiKluis-bundel</span>
                  </button>
                )}
              </div>

              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Radar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Live mappen-scan</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Network className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>[[Wikilink]] analyse</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <SlidersHorizontal className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Eigen widgets</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <FilePlus2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Exporteer naar .md</span>
                </div>
              </div>
            </div>

            <div className="flex justify-center">
              <DashboardHeroScene />
            </div>
          </div>

          {/* Preview of animated motion scenes */}
          <div className="mt-8 pt-8 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 transition-transform duration-200 hover:-translate-y-0.5">
              <FlowingLinksMotion />
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Kennisstroom</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Zie direct hoeveel notities onderling zijn gekoppeld.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 transition-transform duration-200 hover:-translate-y-0.5">
              <RadarScanMotion />
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <Radar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Kluissync Radar</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Scant mappen, recente wijzigingen en overzichten.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 transition-transform duration-200 hover:-translate-y-0.5">
              <GraphBloomMotion />
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <GitFork className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Top Kennis-Hubs</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ontdek welke notities het hart van je kluis vormen.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 transition-transform duration-200 hover:-translate-y-0.5">
              <CrystalSparkMotion />
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Obsidian Export</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sla jouw dashboard op als live Markdown-pagina.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Connected Dashboard Header & Health Hero */}
          <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onBackToBuilder}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Terug naar Autopilot</span>
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {analytics.sourceKind === 'directory-handle'
                        ? 'Live gekoppelde Obsidian-map'
                        : analytics.sourceKind === 'uploaded-folder'
                          ? 'Geladen lokale kluismap'
                          : 'WikiKluis-bundel'}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/80 flex items-center justify-center text-indigo-700 dark:text-indigo-400 shrink-0">
                    <HeaderIcon className="w-5 h-5 animate-wk-float" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
                      {config.customTitle.trim() || `${analytics.vaultName} Dashboard`}
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {analytics.totalNotes} notities · {analytics.totalFolders} mappen ·{' '}
                      {formatBytes(analytics.totalBytes)} · {analytics.mocCount} overzichten
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2.5">
                  {connectedDir && (
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={onRescanDirectory}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
                      />
                      <span>{isScanning ? 'Scannen...' : 'Opnieuw scannen'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={
                      supportsDirectoryPicker() ? onConnectDirectory : triggerFolderInput
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Andere map kiezen</span>
                  </button>

                  {hasGeneratedVaults && analytics.sourceKind !== 'generated-bundle' && (
                    <button
                      type="button"
                      onClick={onUseGeneratedBundle}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Bekijk WikiKluis-bundel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowCustomize((s) => !s)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showCustomize
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Dashboard aanpassen</span>
                  </button>

                  <button
                    type="button"
                    onClick={onExportDashboardMarkdown}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {connectedDir ? (
                      <>
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Schrijf Dashboard.md in kluis</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Dashboard.md</span>
                      </>
                    )}
                  </button>

                  {connectedDir && (
                    <a
                      href={buildObsidianUri(connectedDir.name)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open in Obsidian</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-6 shrink-0">
                <div className="flex flex-col items-center gap-1.5">
                  <VaultHealthRing score={analytics.healthScore} />
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Kluisgezondheid
                  </span>
                </div>
                <div className="hidden sm:block">
                  <DashboardHeroScene />
                </div>
              </div>
            </div>

            {/* Widget Customizer Panel */}
            {showCustomize && (
              <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 animate-wk-fade-up space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label
                      htmlFor="custom-dashboard-title"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      Eigen dashboard-titel
                    </label>
                    <input
                      id="custom-dashboard-title"
                      type="text"
                      value={config.customTitle}
                      onChange={(e) =>
                        setConfig((prev) => ({...prev, customTitle: e.target.value}))
                      }
                      placeholder={`${analytics.vaultName} Dashboard`}
                      className="w-full h-9 px-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      Kies dashboard-icoon
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {ICON_OPTIONS.map(({id, label, Icon}) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setConfig((prev) => ({...prev, icon: id}))}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            config.icon === id
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                    Zichtbare dashboard-widgets
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {WIDGET_LABELS.map((w) => {
                      const active = config.widgets[w.id];
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => toggleWidget(w.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 dark:bg-indigo-600 dark:border-indigo-500'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          <span>{w.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 4-Tile Animated KPI Strip */}
          {config.widgets.kpi && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-wk-fade-up">
              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-5 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Markdown-notities
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <FileText className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {animatedNotes.toLocaleString('nl-NL')}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {analytics.totalFolders} mappen · {formatBytes(analytics.totalBytes)}
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-5 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Woorden & Leestijd
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                    <BookOpen className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {animatedWords.toLocaleString('nl-NL')}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  ~{readingHours} uur totaal leeswerk
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-5 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Kennisverbindingen
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400">
                    <Network className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {animatedLinks.toLocaleString('nl-NL')}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  [[wikilinks]] tussen notities
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-5 transition-transform duration-200 hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Netwerk-dichtheid
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <HeartPulse className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {animatedRatio}%
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {analytics.orphanCount} losse notities zonder link
                </div>
              </div>
            </section>
          )}

          {/* Animated Motion Scenes Gallery ("GIF-style" crisp looping SVG motion) */}
          {config.widgets.scenes && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-wk-fade-up">
              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-4 transition-transform duration-200 hover:-translate-y-0.5">
                <FlowingLinksMotion />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Kennisstroom</span>
                  </span>
                  <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                    {analytics.totalNotes > 0
                      ? (analytics.totalWikilinks / analytics.totalNotes).toFixed(1)
                      : '0'}{' '}
                    links/note
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-4 transition-transform duration-200 hover:-translate-y-0.5">
                <RadarScanMotion />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Radar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Kluissync Radar</span>
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {analytics.mocCount} overzichten
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-4 transition-transform duration-200 hover:-translate-y-0.5">
                <GraphBloomMotion />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <GitFork className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Graaf-groei</span>
                  </span>
                  <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                    {analytics.connectedRatio}% verbonden
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-4 transition-transform duration-200 hover:-translate-y-0.5">
                <CrystalSparkMotion />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Kluiskristal</span>
                  </span>
                  <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {analytics.totalTags} unieke tags
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Middle Grid: Folder Distribution + Top Hubs */}
          {(config.widgets.folders || config.widgets.hubs) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-wk-fade-up">
              {config.widgets.folders && (
                <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Folder className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Mappenverdeling
                      </h2>
                    </div>
                    {selectedFolder && (
                      <button
                        type="button"
                        onClick={() => setSelectedFolder(null)}
                        className="text-xs text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Wis filter ({selectedFolder})
                      </button>
                    )}
                  </div>

                  {analytics.topFolders.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Geen submappen gevonden.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {analytics.topFolders.map((folder) => {
                        const active = selectedFolder === folder.name;
                        return (
                          <button
                            key={folder.name}
                            type="button"
                            onClick={() =>
                              setSelectedFolder(active ? null : folder.name)
                            }
                            className={`w-full text-left p-2 rounded-lg transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-50 dark:bg-indigo-950/60'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs mb-1.5">
                              <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-3">
                                {folder.name}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                {folder.count} ({folder.percent}%)
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full w-full rounded-full bg-indigo-600 dark:bg-indigo-500 origin-left transition-transform duration-500 ease-out"
                                style={{
                                  transform: `scaleX(${Math.max(0.04, folder.percent / 100)})`,
                                }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {config.widgets.hubs && (
                <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <Flame className="w-4 h-4 text-amber-500" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Top Kennis-Hubs
                    </h2>
                  </div>

                  {analytics.topHubs.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Nog geen onderlinge [[wikilinks]] gevonden.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analytics.topHubs.map((hub) => {
                        const totalConn = hub.incomingCount + hub.outgoingLinks.length;
                        return (
                          <button
                            key={hub.path}
                            type="button"
                            onClick={() => setPreviewNote(hub)}
                            className="w-full py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors group cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-700 dark:group-hover:text-indigo-400 transition-colors">
                                {hub.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {hub.folder} · {hub.wordCount} woorden
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                              <Link2 className="w-3.5 h-3.5" />
                              <span>{totalConn}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* Tag Explorer */}
          {config.widgets.tags && analytics.topTags.length > 0 && (
            <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 animate-wk-fade-up">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <Hash className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Tag-verkenner
                  </h2>
                </div>
                {selectedTag && (
                  <button
                    type="button"
                    onClick={() => setSelectedTag(null)}
                    className="text-xs text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Wis tag (#{selectedTag})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {analytics.topTags.map((item) => {
                  const active = selectedTag === item.tag;
                  return (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => setSelectedTag(active ? null : item.tag)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                      }`}
                    >
                      <span>#{item.tag}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          active
                            ? 'text-indigo-100'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Searchable Notes Explorer */}
          {config.widgets.recent && (
            <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 animate-wk-fade-up">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Notities in jouw kluis
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Klik op een notitie om hem direct in te zien.
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Zoek titel, map of #tag..."
                    aria-label="Zoek notities in kluis dashboard"
                    className="w-full h-9 pl-9 pr-8 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Zoekveld wissen"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {filteredNotes.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Geen notities gevonden voor deze selectie.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredNotes.map((note) => (
                    <button
                      key={note.path}
                      type="button"
                      onClick={() => setPreviewNote(note)}
                      className="w-full py-3 px-2 -mx-2 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors group cursor-pointer"
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <FileText className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 shrink-0 mt-0.5 transition-colors" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {note.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {note.folder}
                            {note.excerpt ? ` · ${note.excerpt}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 pl-6 sm:pl-0">
                        <span>{note.wordCount} w</span>
                        <span>·</span>
                        <span>{note.outgoingLinks.length + note.incomingCount} links</span>
                        <span>·</span>
                        <span>{formatBytes(note.byteSize)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Vault Health Tips */}
          {config.widgets.tips && (
            <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 animate-wk-fade-up">
              <div className="flex items-center gap-2 mb-4">
                <Lightbulb className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Aanbevelingen voor jouw kluis
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {analytics.orphanCount > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    )}
                    <span>
                      {analytics.orphanCount > 0
                        ? `${analytics.orphanCount} losse notities`
                        : 'Alle notities gekoppeld'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {analytics.orphanCount > 0
                      ? 'Voeg nieuwe WikiKluis-onderwerpen toe die automatisch [[wikilinks]] naar je bestaande titels aanmaken.'
                      : 'Geweldig! Elke notitie in jouw kluis heeft minstens één binnenkomende of uitgaande koppeling.'}
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Overzichtspagina’s (MOC)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {analytics.mocCount > 0
                      ? `Je hebt ${analytics.mocCount} overzichtsnotitie(s). Zet je Dashboard.md in de hoofdmap als vaste startpagina in Obsidian.`
                      : 'Klik hierboven op Schrijf Dashboard.md om direct een overzichtspagina voor Obsidian te maken.'}
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <Wand2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Breid verder uit</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Gebruik de Autopilot met AI niche-onderwerpen om je kluis verder aan te vullen zonder dubbele notities.
                  </p>
                  <button
                    type="button"
                    onClick={onBackToBuilder}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline pt-1 cursor-pointer"
                  >
                    <span>Naar Autopilot</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* Note Preview Modal */}
      {previewNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-note-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setPreviewNote(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl animate-wk-modal-in overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3
                  id="preview-note-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
                >
                  {previewNote.title}
                </h3>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {previewNote.path} · {previewNote.wordCount} woorden ·{' '}
                  {formatBytes(previewNote.byteSize)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewNote(null)}
                aria-label="Sluit notitievoorbeeld"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <MarkdownViewer
                content={previewNote.content}
                availableTitles={availableTitles}
                onNavigateLink={(targetTitle) => {
                  const found = analytics?.notes.find(
                    (n) => n.title.toLowerCase() === targetTitle.toLowerCase(),
                  );
                  if (found) setPreviewNote(found);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function handleFolderInputChangeWrap(
  handler: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>,
) {
  return (e: React.ChangeEvent<HTMLInputElement>) => {
    void handler(e);
  };
}
