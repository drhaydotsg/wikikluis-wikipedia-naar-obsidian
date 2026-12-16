import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Command,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Folder,
  FolderCheck,
  FolderOpen,
  FolderOutput,
  LayoutDashboard,
  Link2,
  Loader2,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Network,
  Pause,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import {CommandPalette} from './components/CommandPalette';
import {ConfirmModal} from './components/ConfirmModal';
import {FaqSection} from './components/FaqSection';
import {InfoModal} from './components/InfoModal';
import {KnowledgeGraph} from './components/KnowledgeGraph';
import {extractHeadings, MarkdownViewer} from './components/MarkdownViewer';
import {ObsidianDashboard} from './components/ObsidianDashboard';
import {OnThisDayModal} from './components/OnThisDayModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {StudyModeModal} from './components/StudyModeModal';
import {ToastContainer, type ToastMessage} from './components/ToastContainer';
import {
  EmptyVaultAnimation,
  HeroVaultMotion,
  SyncProgressAnimation,
  WikiKluisLogo,
} from './components/VaultIllustrations';
import type {
  GenerationProgressEvent,
  OnThisDayResponse,
  TextDetail,
  TopicBreadth,
  VaultFile,
  VaultResult,
  VaultSize,
} from './types/vault';
import {crossLinkVaultBundle} from './utils/crossLink';
import {
  analyzeGeneratedVaults,
  analyzeObsidianDirectory,
  analyzeUploadedVaultFiles,
  buildObsidianDashboardMarkdown,
  buildObsidianUri,
  downloadBundleJson,
  downloadCombinedVaultZip,
  downloadSingleMarkdownFile,
  formatBytes,
  isDesktopDirectoryHandle,
  parseImportedVaultJson,
  pickObsidianDirectory,
  restoreDesktopDirectory,
  scanObsidianDirectory,
  supportsDirectoryPicker,
  writeMarkdownFileToVaultRoot,
  writeVaultToConnectedDirectory,
  type ConnectedDirectory,
  type ObsidianVaultAnalytics,
} from './utils/vaultExport';

interface CategoryTreeNode {
  folder: string;
  name: string;
  indexFile?: VaultFile;
  subcategories: Array<{
    folder: string;
    name: string;
    indexFile?: VaultFile;
    articles: VaultFile[];
  }>;
}

type QueueStatus = 'pending' | 'running' | 'done' | 'error';

interface QueueItem {
  id: string;
  topic: string;
  status: QueueStatus;
  statusText?: string;
  syncedToFolder?: boolean;
  error?: string;
}

const STORAGE_KEYS = {
  theme: 'wikikluis_theme_v1',
  settings: 'wikikluis_settings_v1',
  queue: 'wikikluis_queue_v1',
  vaults: 'wikikluis_vaults_v1',
  desktopDirPath: 'wikikluis_desktop_dir_v1',
};

const BASIC_ENCYCLOPEDIA_TOPICS = [
  'Nederlandse Geschiedenis',
  'Sterrenkunde',
  'Menselijk Lichaam',
  'Evolutietheorie',
  'Kunstmatige Intelligentie',
  'Europese Unie',
  'Klimaatverandering',
  'Klassieke Oudheid',
];

const TOPIC_PACKS: Array<{id: string; label: string; topics: string[]}> = [
  {
    id: 'science',
    label: 'Wetenschap & Natuur (6)',
    topics: [
      'Kwantummechanica',
      'Mycologie',
      'Platentektoniek',
      'Genetica',
      'Mariene Biologie',
      'Astrofysica',
    ],
  },
  {
    id: 'tech',
    label: 'Technologie & Informatica (6)',
    topics: [
      'Cryptografie',
      'Halfgeleider',
      'Linux',
      'Neurale Netwerken',
      'Optische Fiber',
      'Gedistribueerd Rekenen',
    ],
  },
  {
    id: 'history',
    label: 'Geschiedenis & Cultuur (6)',
    topics: [
      'Gouden Eeuw',
      'Hanze',
      'Renaissance',
      'Industriële Revolutie',
      'Bauhaus',
      'Zijderoute',
    ],
  },
  {
    id: 'philosophy',
    label: 'Filosofie & Psychologie (6)',
    topics: [
      'Stoïcisme',
      'Cognitieve Psychologie',
      'Logica',
      'Verlichting',
      'Slaap',
      'Speltheorie',
    ],
  },
];

function buildVaultTree(files: VaultFile[]): {
  mocFile?: VaultFile;
  categories: CategoryTreeNode[];
} {
  const mocFile = files.find((f) => f.kind === 'moc');
  const catMap = new Map<string, CategoryTreeNode>();

  for (const file of files) {
    if (file.kind === 'moc') continue;
    const parts = file.path.split('/');
    const catFolder = parts[0] || 'Overig';
    const catName = file.category || catFolder.replace(/^\d+\.\s*/, '');

    if (!catMap.has(catFolder)) {
      catMap.set(catFolder, {
        folder: catFolder,
        name: catName,
        subcategories: [],
      });
    }
    const catNode = catMap.get(catFolder)!;

    if (file.kind === 'category-index') {
      catNode.indexFile = file;
      continue;
    }

    const subFolder = parts[1] || 'Algemeen';
    const subName = file.subcategory || subFolder;
    let subNode = catNode.subcategories.find((s) => s.folder === subFolder);
    if (!subNode) {
      subNode = {
        folder: subFolder,
        name: subName,
        articles: [],
      };
      catNode.subcategories.push(subNode);
    }

    if (file.kind === 'subcategory-index') {
      subNode.indexFile = file;
    } else {
      subNode.articles.push(file);
    }
  }

  return {
    mocFile,
    categories: Array.from(catMap.values()),
  };
}

function makeId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function loadSavedSettings(): {
  size: VaultSize;
  detail: TextDetail;
  breadth: TopicBreadth;
  useSubfolder: boolean;
  skipExisting: boolean;
  includeFlashcards: boolean;
} {
  const defaults = {
    size: 'compact' as VaultSize,
    detail: 'summary' as TextDetail,
    breadth: 'balanced' as TopicBreadth,
    useSubfolder: true,
    skipExisting: true,
    includeFlashcards: true,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      size: ['compact', 'standard', 'deep'].includes(parsed.size)
        ? parsed.size
        : defaults.size,
      detail: ['summary', 'full'].includes(parsed.detail)
        ? parsed.detail
        : defaults.detail,
      breadth: ['balanced', 'niche'].includes(parsed.breadth)
        ? parsed.breadth
        : defaults.breadth,
      useSubfolder:
        typeof parsed.useSubfolder === 'boolean'
          ? parsed.useSubfolder
          : defaults.useSubfolder,
      skipExisting:
        typeof parsed.skipExisting === 'boolean'
          ? parsed.skipExisting
          : defaults.skipExisting,
      includeFlashcards:
        typeof parsed.includeFlashcards === 'boolean'
          ? parsed.includeFlashcards
          : defaults.includeFlashcards,
    };
  } catch {
    return defaults;
  }
}

export default function App() {
  const savedSettings = useMemo(() => loadSavedSettings(), []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) === 'dark';
    } catch {
      return false;
    }
  });

  const [topicInput, setTopicInput] = useState('');
  const [size, setSize] = useState<VaultSize>(savedSettings.size);
  const [detail, setDetail] = useState<TextDetail>(savedSettings.detail);
  const [breadth, setBreadth] = useState<TopicBreadth>(savedSettings.breadth);
  const [useSubfolder, setUseSubfolder] = useState<boolean>(
    savedSettings.useSubfolder,
  );
  const [skipExisting, setSkipExisting] = useState<boolean>(
    savedSettings.skipExisting,
  );
  const [includeFlashcards, setIncludeFlashcards] = useState<boolean>(
    savedSettings.includeFlashcards,
  );
  const [showSettings, setShowSettings] = useState(false);

  const [queue, setQueue] = useState<QueueItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.queue);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as QueueItem[];
      if (!Array.isArray(parsed)) return [];
      return parsed.map((q) =>
        q.status === 'running' ? {...q, status: 'pending'} : q,
      );
    } catch {
      return [];
    }
  });

  const [vaults, setVaults] = useState<VaultResult[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.vaults);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [isRunningQueue, setIsRunningQueue] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [suggestMode, setSuggestMode] = useState<'mixed' | 'niche' | null>(null);
  const [liveProgress, setLiveProgress] = useState<{
    topic: string;
    phase: string;
    message: string;
    percent: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Connected Obsidian local directory handle + scanned existing notes
  const [connectedDir, setConnectedDir] = useState<ConnectedDirectory | null>(
    null,
  );
  const [existingTitles, setExistingTitles] = useState<string[]>([]);
  const [isScanningDir, setIsScanningDir] = useState(false);
  const [folderWarning, setFolderWarning] = useState<{
    kind: 'iframe' | 'error' | 'success';
    message: string;
  } | null>(null);

  const [activeVaultIdx, setActiveVaultIdx] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(
    () => vaults[0]?.files[0]?.path || null,
  );
  const [explorerTab, setExplorerTab] = useState<'note' | 'graph'>('note');
  const [viewMode, setViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [treeFilter, setTreeFilter] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [confirmAction, setConfirmAction] = useState<{
    type: 'clear-queue' | 'clear-vaults' | 'remove-vault';
    vaultIdx?: number;
  } | null>(null);
  const [infoModal, setInfoModal] = useState<'privacy' | 'about' | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [focusReader, setFocusReader] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const [showFloatingTop, setShowFloatingTop] = useState(false);
  const [activePage, setActivePage] = useState<'builder' | 'dashboard'>('builder');
  const [dashboardAnalytics, setDashboardAnalytics] =
    useState<ObsidianVaultAnalytics | null>(null);
  const [isAnalyzingVault, setIsAnalyzingVault] = useState(false);
  const [studyOpen, setStudyOpen] = useState(false);
  const [onThisDayOpen, setOnThisDayOpen] = useState(false);
  const [pwaInstallModalOpen, setPwaInstallModalOpen] = useState(false);

  const pauseRequestedRef = useRef(false);
  const topicInputRef = useRef<HTMLInputElement>(null);
  const explorerRef = useRef<HTMLElement>(null);
  const couplingRef = useRef<HTMLElement>(null);
  const noteScrollRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Persist settings, queue, and vaults locally
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.settings,
        JSON.stringify({
          size,
          detail,
          breadth,
          useSubfolder,
          skipExisting,
          includeFlashcards,
        }),
      );
    } catch {
      // Ignore storage error
    }
  }, [size, detail, breadth, useSubfolder, skipExisting, includeFlashcards]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.queue, JSON.stringify(queue));
    } catch {
      // Ignore storage error
    }
  }, [queue]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.vaults, JSON.stringify(vaults));
    } catch {
      // Ignore quota exceeded if huge vaults are generated
    }
  }, [vaults]);

  // Monitor browser/desktop online-offline status
  useEffect(() => {
    const syncNetworkStatus = () => {
      setIsOffline(!navigator.onLine);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', syncNetworkStatus);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', syncNetworkStatus);
    };
  }, []);

  // Auto-restore previously linked desktop Obsidian folder across .exe restarts
  useEffect(() => {
    let cancelled = false;
    async function restoreSavedDesktopDir() {
      if (!window.wikikluisDesktop?.isDesktop) return;
      let savedPath = '';
      try {
        savedPath = localStorage.getItem(STORAGE_KEYS.desktopDirPath) || '';
      } catch {
        return;
      }
      if (!savedPath) return;
      const restored = await restoreDesktopDirectory(savedPath);
      if (!restored || cancelled) return;
      setConnectedDir(restored);
      try {
        const scanned = await rescanConnectedFolder(restored);
        if (!cancelled) {
          const destPrefix = useSubfolder
            ? `${restored.name}/Wikipedia NL/`
            : `${restored.name}/`;
          setFolderWarning({
            kind: 'success',
            message: `Automatisch gekoppeld aan "${restored.name}" (${scanned.length} bestaande notities gevonden). Opslagmap: "${destPrefix}".`,
          });
        }
      } catch {
        // Ignore non-fatal rescan errors on startup
      }
    }
    void restoreSavedDesktopDir();
    return () => {
      cancelled = true;
    };
  }, []);

  // Show floating scroll-to-top button once user scrolls past hero
  useEffect(() => {
    const onWindowScroll = () => {
      setShowFloatingTop(window.scrollY > 420);
    };
    onWindowScroll();
    window.addEventListener('scroll', onWindowScroll, {passive: true});
    return () => window.removeEventListener('scroll', onWindowScroll);
  }, []);

  // Register anonymized page visit on mount for backend analytics
  useEffect(() => {
    void fetch('/api/analytics/visit', {method: 'POST'}).catch(() => undefined);
  }, []);

  function trackAnalyticsEvent(
    event:
      | 'zip_download'
      | 'json_export'
      | 'folder_link'
      | 'dashboard_open'
      | 'dashboard_export'
      | 'share_link',
    detail?: string,
  ) {
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({event, detail}),
    }).catch(() => undefined);
  }

  // Hydrate shared ?topics=... link into queue if present
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawTopics = params.get('topics');
      if (!rawTopics) return;
      const incoming = rawTopics
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
        .slice(0, 25);
      if (incoming.length === 0) return;

      setQueue((prev) => {
        const existingLower = new Set(prev.map((q) => q.topic.toLowerCase()));
        const additions: QueueItem[] = incoming
          .filter((t) => !existingLower.has(t.toLowerCase()))
          .map((t) => ({id: makeId(), topic: t, status: 'pending'}));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setToasts((prev) => [
        ...prev.slice(-2),
        {
          id: makeId(),
          kind: 'info',
          message: `${incoming.length} onderwerpen uit gedeelde link geladen.`,
        },
      ]);
      params.delete('topics');
      const cleanedQuery = params.toString();
      const nextUrl =
        window.location.pathname +
        (cleanedQuery ? `?${cleanedQuery}` : '') +
        window.location.hash;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // Ignore malformed URL params
    }
  }, []);

  // Keyboard shortcuts: Ctrl/Cmd+K for Command Palette, / to focus topic input, Escape to close menus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      } else if (!isTyping && !commandOpen && e.key === '/') {
        e.preventDefault();
        topicInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen]);

  const activeVault = vaults[activeVaultIdx] || null;

  const combinedStats = useMemo(() => {
    return vaults.reduce(
      (acc, v) => ({
        topics: acc.topics + 1,
        articles: acc.articles + v.stats.totalArticles,
        categories: acc.categories + v.stats.totalCategories,
        subcategories: acc.subcategories + v.stats.totalSubcategories,
        bytes: acc.bytes + v.stats.totalBytes,
        files: acc.files + v.stats.totalFiles,
      }),
      {topics: 0, articles: 0, categories: 0, subcategories: 0, bytes: 0, files: 0},
    );
  }, [vaults]);

  const availableTitles = useMemo(() => {
    const set = new Set<string>();
    for (const v of vaults) {
      for (const f of v.files) {
        set.add(f.title.toLowerCase());
      }
    }
    return set;
  }, [vaults]);

  const selectedFile = useMemo(() => {
    if (!activeVault || !selectedPath) return null;
    return (
      activeVault.files.find((f) => f.path === selectedPath) ||
      activeVault.files[0] ||
      null
    );
  }, [activeVault, selectedPath]);

  const {filteredTree, filteredMatchCount} = useMemo(() => {
    if (!activeVault) {
      return {
        filteredTree: {mocFile: undefined, categories: []},
        filteredMatchCount: 0,
      };
    }
    const q = treeFilter.trim().toLowerCase();
    if (!q) {
      return {
        filteredTree: buildVaultTree(activeVault.files),
        filteredMatchCount: activeVault.files.length,
      };
    }

    const matchingFiles = activeVault.files.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        (f.category && f.category.toLowerCase().includes(q)) ||
        (f.subcategory && f.subcategory.toLowerCase().includes(q)) ||
        f.content.toLowerCase().includes(q),
    );
    return {
      filteredTree: buildVaultTree(matchingFiles),
      filteredMatchCount: matchingFiles.length,
    };
  }, [activeVault, treeFilter]);

  const noteHeadings = useMemo(
    () => (selectedFile ? extractHeadings(selectedFile.content) : []),
    [selectedFile],
  );

  const noteBacklinks = useMemo(() => {
    if (!selectedFile) return [];
    const targetLower = selectedFile.title.toLowerCase();
    const matches: Array<{
      vaultIdx: number;
      topic: string;
      path: string;
      title: string;
    }> = [];

    for (let vIdx = 0; vIdx < vaults.length; vIdx++) {
      const v = vaults[vIdx];
      for (const f of v.files) {
        if (vIdx === activeVaultIdx && f.path === selectedFile.path) continue;
        if (f.links.some((l) => l.toLowerCase() === targetLower)) {
          matches.push({
            vaultIdx: vIdx,
            topic: v.topic,
            path: f.path,
            title: f.title,
          });
        }
        if (matches.length >= 16) return matches;
      }
    }
    return matches;
  }, [vaults, activeVaultIdx, selectedFile]);

  const {prevFile, nextFile} = useMemo(() => {
    if (!activeVault || !selectedFile) {
      return {prevFile: null, nextFile: null};
    }
    const idx = activeVault.files.findIndex((f) => f.path === selectedFile.path);
    return {
      prevFile: idx > 0 ? activeVault.files[idx - 1] : null,
      nextFile:
        idx >= 0 && idx < activeVault.files.length - 1
          ? activeVault.files[idx + 1]
          : null,
    };
  }, [activeVault, selectedFile]);

  const allFolderKeys = useMemo(() => {
    const keys: string[] = [];
    for (const cat of filteredTree.categories) {
      keys.push(cat.folder);
      for (const sub of cat.subcategories) {
        keys.push(`${cat.folder}/${sub.folder}`);
      }
    }
    return keys;
  }, [filteredTree]);

  const areAllFoldersCollapsed =
    allFolderKeys.length > 0 &&
    allFolderKeys.every((k) => expandedFolders[k] === false);

  // Reset reading scroll progress when switching notes
  useEffect(() => {
    setReadProgress(0);
    if (noteScrollRef.current) {
      noteScrollRef.current.scrollTop = 0;
    }
  }, [selectedFile?.path, activeVaultIdx]);

  function pushToast(
    message: string,
    kind: ToastMessage['kind'] = 'success',
  ) {
    const id = makeId();
    setToasts((prev) => [...prev.slice(-2), {id, kind, message}]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }

  function addTopicsFromInput(rawInput: string): QueueItem[] {
    const parts = rawInput
      .split(/[\n,;]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    if (parts.length === 0) return [];

    const existingLower = new Set(queue.map((q) => q.topic.toLowerCase()));
    const added: QueueItem[] = [];
    for (const part of parts) {
      if (!existingLower.has(part.toLowerCase())) {
        existingLower.add(part.toLowerCase());
        added.push({id: makeId(), topic: part, status: 'pending'});
      }
    }

    if (added.length > 0) {
      setQueue((prev) => [...prev, ...added]);
      pushToast(
        `${added.length} ${added.length === 1 ? 'onderwerp' : 'onderwerpen'} in wachtrij gezet.`,
        'info',
      );
    }
    setTopicInput('');
    return added;
  }

  function loadTopicPack(topics: string[], label: string) {
    if (isRunningQueue) return;
    setErrorMsg(null);
    const existingLower = new Set(queue.map((q) => q.topic.toLowerCase()));
    const fresh: QueueItem[] = topics
      .filter((t) => !existingLower.has(t.toLowerCase()))
      .map((t) => ({
        id: makeId(),
        topic: t,
        status: 'pending',
      }));
    if (fresh.length > 0) {
      setQueue((prev) => [...prev, ...fresh]);
      pushToast(`${fresh.length} onderwerpen uit "${label}" toegevoegd.`, 'info');
    } else {
      pushToast(`Alle onderwerpen uit "${label}" staan al in je wachtrij.`, 'info');
    }
  }

  function loadBasicEncyclopedia() {
    loadTopicPack(BASIC_ENCYCLOPEDIA_TOPICS, 'Basis-encyclopedie');
  }

  function moveQueueItem(index: number, direction: -1 | 1) {
    if (isRunningQueue) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= queue.length) return;
    setQueue((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }

  async function handleShareQueueLink() {
    if (queue.length === 0) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('topics', queue.map((q) => q.topic).join(','));
      await navigator.clipboard.writeText(url.toString());
      trackAnalyticsEvent('share_link', `${queue.length} onderwerpen`);
      pushToast('Deelbare wachtrij-link gekopieerd naar klembord.');
    } catch {
      pushToast('Kon de deelbare link niet kopiëren.', 'error');
    }
  }

  async function handleImportJsonFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const imported = parseImportedVaultJson(raw);
      const merged = crossLinkVaultBundle(
        [
          ...vaults.filter(
            (existing) =>
              !imported.some(
                (imp) => imp.topic.toLowerCase() === existing.topic.toLowerCase(),
              ),
          ),
          ...imported,
        ],
        existingTitles,
      );
      setVaults(merged);
      setActiveVaultIdx(0);
      setSelectedPath(merged[0]?.files[0]?.path || null);
      pushToast(`${imported.length} onderwerp(en) geïmporteerd uit back-up.`);
      explorerRef.current?.scrollIntoView({behavior: 'smooth'});
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'Kon JSON-back-up niet laden.',
        'error',
      );
    }
  }

  async function suggestTopicsWithAI(mode: 'mixed' | 'niche') {
    if (isRunningQueue || suggestMode) return;
    setErrorMsg(null);
    setSuggestMode(mode);
    try {
      const excludeTopics = Array.from(
        new Set([
          ...queue.map((q) => q.topic),
          ...vaults.map((v) => v.topic),
        ]),
      );

      const res = await fetch('/api/suggest-topics', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          theme: topicInput.trim() || undefined,
          mode,
          excludeTopics,
          count: 8,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Kon geen onderwerpen samenstellen.');
      }
      const suggested: string[] = Array.isArray(data?.topics) ? data.topics : [];
      const existingLower = new Set(queue.map((q) => q.topic.toLowerCase()));
      const newItems: QueueItem[] = suggested
        .filter((t) => !existingLower.has(t.toLowerCase()))
        .map((t) => ({id: makeId(), topic: t, status: 'pending'}));
      setQueue((prev) => [...prev, ...newItems]);
      setTopicInput('');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Onderwerpen voorstellen mislukt.',
      );
    } finally {
      setSuggestMode(null);
    }
  }

  async function rescanConnectedFolder(handle: ConnectedDirectory) {
    setIsScanningDir(true);
    setIsAnalyzingVault(true);
    try {
      const [foundTitles, analytics] = await Promise.all([
        scanObsidianDirectory(handle),
        analyzeObsidianDirectory(handle),
      ]);
      setExistingTitles(foundTitles);
      setDashboardAnalytics(analytics);
      return foundTitles;
    } finally {
      setIsScanningDir(false);
      setIsAnalyzingVault(false);
    }
  }

  async function handleUploadDashboardFolder(fileList: FileList) {
    setIsAnalyzingVault(true);
    try {
      const analytics = await analyzeUploadedVaultFiles(fileList);
      setDashboardAnalytics(analytics);
      const scannedTitles = analytics.notes
        .map((n) => n.title)
        .filter((t) => t && !t.startsWith('00 -') && !t.startsWith('_Overzicht'));
      if (scannedTitles.length > 0) {
        setExistingTitles(scannedTitles);
      }
      pushToast(
        `${analytics.totalNotes} notities uit "${analytics.vaultName}" geladen in dashboard.`,
      );
    } catch {
      pushToast('Kon de geselecteerde map niet uitlezen.', 'error');
    } finally {
      setIsAnalyzingVault(false);
    }
  }

  function handleUseGeneratedBundleForDashboard() {
    if (vaults.length === 0) return;
    setDashboardAnalytics(analyzeGeneratedVaults(vaults));
    pushToast('Dashboard bijgewerkt met je gegenereerde WikiKluis-bundel.', 'info');
  }

  async function handleExportDashboardMarkdown() {
    if (!dashboardAnalytics) return;
    const md = buildObsidianDashboardMarkdown(dashboardAnalytics);
    const fileName = '00 - WikiKluis Dashboard.md';
    if (connectedDir) {
      try {
        await writeMarkdownFileToVaultRoot(connectedDir, fileName, md);
        pushToast(`${fileName} opgeslagen in "${connectedDir.name}".`);
        return;
      } catch {
        // Fallback to download if write permission was revoked
      }
    }
    downloadSingleMarkdownFile(fileName, md);
    trackAnalyticsEvent('dashboard_export');
    pushToast(`${fileName} gedownload.`);
  }

  async function handleConnectObsidianFolder(): Promise<ConnectedDirectory | null> {
    setFolderWarning(null);
    try {
      const handle = await pickObsidianDirectory();
      setConnectedDir(handle);
      if (isDesktopDirectoryHandle(handle)) {
        try {
          localStorage.setItem(STORAGE_KEYS.desktopDirPath, handle.path);
        } catch {
          // Ignore storage error
        }
      }
      const scanned = await rescanConnectedFolder(handle);
      trackAnalyticsEvent('folder_link', `${scanned.length} notities`);

      const destPrefix = useSubfolder ? `${handle.name}/Wikipedia NL/` : `${handle.name}/`;
      setFolderWarning({
        kind: 'success',
        message: `Gekoppeld aan "${handle.name}" (${scanned.length} bestaande notities gevonden). Nieuwe onderwerpen worden automatisch opgeslagen in "${destPrefix}".`,
      });

      if (vaults.length > 0) {
        setIsSyncingAll(true);
        try {
          const crossLinked = crossLinkVaultBundle(vaults, scanned);
          setVaults(crossLinked);
          for (const v of crossLinked) {
            await writeVaultToConnectedDirectory(handle, v, crossLinked, {
              useSubfolder,
              skipExisting,
            });
          }
          setQueue((prev) =>
            prev.map((q) => (q.status === 'done' ? {...q, syncedToFolder: true} : q)),
          );
        } finally {
          setIsSyncingAll(false);
        }
      }
      return handle;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Koppelen mislukt.';
      if (msg === 'IFRAME_BLOCKED') {
        setFolderWarning({
          kind: 'iframe',
          message:
            'Directe maptoegang wordt door de browser geblokkeerd binnen een ingebed venster. Open de app in een eigen tabblad om je Obsidian-map direct te koppelen.',
        });
      } else {
        setFolderWarning({kind: 'error', message: msg});
      }
      return null;
    }
  }

  async function generateSingleTopic(topicName: string): Promise<VaultResult> {
    const response = await fetch('/api/generate-vault', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        topic: topicName,
        size,
        detail,
        breadth,
        includeFlashcards,
        existingTitles,
      }),
    });

    if (!response.ok || !response.body) {
      const errPayload = await response.json().catch(() => null);
      throw new Error(
        errPayload?.error || `Server gaf een foutmelding (status ${response.status}).`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finishedVault: VaultResult | null = null;

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, {stream: true});
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;

        const payload = JSON.parse(line.slice(6)) as GenerationProgressEvent;

        if (payload.type === 'progress') {
          setLiveProgress({
            topic: topicName,
            phase: payload.phase || 'Bezig',
            message: payload.message || '',
            percent: payload.percent ?? 50,
          });
        } else if (payload.type === 'error') {
          throw new Error(payload.error || 'Genereren mislukt.');
        } else if (payload.type === 'complete' && payload.vault) {
          finishedVault = payload.vault;
        }
      }
    }

    if (!finishedVault) {
      throw new Error('Geen voltooide kluis ontvangen van de server.');
    }
    return finishedVault;
  }

  async function runQueue(itemsOverride?: QueueItem[]) {
    if (isRunningQueue) return;

    let workingQueue = itemsOverride ? [...itemsOverride] : [...queue];
    if (topicInput.trim().length >= 2) {
      const newlyAdded = addTopicsFromInput(topicInput);
      workingQueue = [...workingQueue, ...newlyAdded];
    }

    const pendingItems = workingQueue.filter(
      (item) => item.status === 'pending' || item.status === 'error',
    );
    if (pendingItems.length === 0) {
      topicInputRef.current?.focus();
      return;
    }

    pauseRequestedRef.current = false;
    setIsPausing(false);
    setIsRunningQueue(true);
    setErrorMsg(null);
    let currentVaults = [...vaults];

    for (const item of pendingItems) {
      if (pauseRequestedRef.current) {
        break;
      }

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? {...q, status: 'running', error: undefined} : q,
        ),
      );
      setLiveProgress({
        topic: item.topic,
        phase: 'Starten',
        message: `Bezig met "${item.topic}"...`,
        percent: 5,
      });

      try {
        const generated = await generateSingleTopic(item.topic);

        const existingIdx = currentVaults.findIndex(
          (v) => v.topic.toLowerCase() === generated.topic.toLowerCase(),
        );
        let newActiveIdx = 0;
        if (existingIdx >= 0) {
          currentVaults[existingIdx] = generated;
          newActiveIdx = existingIdx;
        } else {
          currentVaults = [...currentVaults, generated];
          newActiveIdx = currentVaults.length - 1;
        }

        // Cross-link across all topics in the bundle + existing Obsidian notes
        currentVaults = crossLinkVaultBundle(currentVaults, existingTitles);
        const latestVault = currentVaults[newActiveIdx];

        setVaults([...currentVaults]);
        setActiveVaultIdx(newActiveIdx);
        setSelectedPath(latestVault.files[0]?.path || null);

        const tree = buildVaultTree(latestVault.files);
        const expanded: Record<string, boolean> = {};
        tree.categories.forEach((c) => {
          expanded[c.folder] = true;
          c.subcategories.forEach((s) => {
            expanded[`${c.folder}/${s.folder}`] = true;
          });
        });
        setExpandedFolders((prev) => ({...prev, ...expanded}));

        let synced = false;
        let skippedCount = 0;
        if (connectedDir) {
          try {
            const writeRes = await writeVaultToConnectedDirectory(
              connectedDir,
              latestVault,
              currentVaults,
              {useSubfolder, skipExisting},
            );
            synced = true;
            skippedCount = writeRes.filesSkipped;
          } catch (syncErr) {
            setFolderWarning({
              kind: 'error',
              message:
                syncErr instanceof Error
                  ? `Kon "${latestVault.topic}" niet automatisch wegschrijven: ${syncErr.message}`
                  : 'Automatisch opslaan mislukt.',
            });
          }
        }

        const skipText = skippedCount > 0 ? ` · ${skippedCount} al aanwezig` : '';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'done',
                  syncedToFolder: synced,
                  statusText: `${latestVault.stats.totalArticles} artikelen · ${formatBytes(latestVault.stats.totalBytes)}${
                    synced ? ' · Opgeslagen' : ''
                  }${skipText}`,
                }
              : q,
          ),
        );
        pushToast(`Kluis voltooid: ${latestVault.topic}`);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Genereren van dit onderwerp is mislukt.';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? {...q, status: 'error', error: msg} : q,
          ),
        );
      }

      if (pauseRequestedRef.current) {
        break;
      }
    }

    pauseRequestedRef.current = false;
    setIsPausing(false);
    setLiveProgress(null);
    setIsRunningQueue(false);
  }

  async function handleZipDownload() {
    if (vaults.length === 0) return;
    try {
      await downloadCombinedVaultZip(vaults, useSubfolder);
      trackAnalyticsEvent('zip_download', `${vaults.length} onderwerp(en)`);
      pushToast('Obsidian-bundel gedownload als .zip.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Downloaden van .zip is mislukt.',
      );
    }
  }

  async function handleSyncAllToObsidian() {
    if (vaults.length === 0) return;
    let dir = connectedDir;
    if (!dir) {
      dir = await handleConnectObsidianFolder();
      if (!dir) return;
    }
    setIsSyncingAll(true);
    try {
      let totalWritten = 0;
      let totalSkipped = 0;
      for (const v of vaults) {
        const res = await writeVaultToConnectedDirectory(dir, v, vaults, {
          useSubfolder,
          skipExisting,
        });
        totalWritten += res.filesWritten;
        totalSkipped += res.filesSkipped;
      }
      setQueue((prev) =>
        prev.map((q) => (q.status === 'done' ? {...q, syncedToFolder: true} : q)),
      );
      const destPrefix = useSubfolder ? `${dir.name}/Wikipedia NL/` : `${dir.name}/`;
      setFolderWarning({
        kind: 'success',
        message: `${totalWritten} bestanden opgeslagen in "${destPrefix}"${
          totalSkipped > 0 ? ` (${totalSkipped} bestaande overgeslagen)` : ''
        }.`,
      });
    } catch (err: unknown) {
      setFolderWarning({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Wegschrijven naar map mislukt.',
      });
    } finally {
      setIsSyncingAll(false);
    }
  }

  function handleNavigateLink(targetTitle: string) {
    const targetLower = targetTitle.toLowerCase();
    // Search active vault first, then any other vault in the bundle
    const searchOrder = [
      activeVaultIdx,
      ...vaults.map((_, i) => i).filter((i) => i !== activeVaultIdx),
    ];

    for (const vIdx of searchOrder) {
      const v = vaults[vIdx];
      if (!v) continue;
      const match = v.files.find((f) => f.title.toLowerCase() === targetLower);
      if (match) {
        setActiveVaultIdx(vIdx);
        setSelectedPath(match.path);
        setExplorerTab('note');
        const parts = match.path.split('/');
        if (parts.length >= 2) {
          setExpandedFolders((prev) => ({
            ...prev,
            [parts[0]]: true,
            [`${parts[0]}/${parts[1]}`]: true,
          }));
        }
        return;
      }
    }
  }

  async function handleCopyMarkdown() {
    if (!selectedFile) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopiedPath(selectedFile.path);
      pushToast(`"${selectedFile.title}" gekopieerd als Markdown.`);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      pushToast('Kon tekst niet kopiëren naar klembord.', 'error');
    }
  }

  function toggleFolder(key: string) {
    setExpandedFolders((prev) => ({
      ...prev,
      [key]: prev[key] === false,
    }));
  }

  function toggleAllFolders() {
    if (allFolderKeys.length === 0) return;
    const nextState = areAllFoldersCollapsed;
    setExpandedFolders((prev) => {
      const updated = {...prev};
      for (const k of allFolderKeys) {
        updated[k] = nextState;
      }
      return updated;
    });
  }

  function handleRandomNote() {
    if (vaults.length === 0) return;
    const allCandidates: Array<{vIdx: number; file: VaultFile}> = [];
    vaults.forEach((v, vIdx) => {
      v.files.forEach((f) => {
        if (f.kind === 'article') {
          allCandidates.push({vIdx, file: f});
        }
      });
    });
    const pool =
      allCandidates.length > 0
        ? allCandidates
        : vaults.flatMap((v, vIdx) => v.files.map((file) => ({vIdx, file})));
    if (pool.length === 0) return;

    const filtered =
      pool.length > 1
        ? pool.filter(
            (c) =>
              !(c.vIdx === activeVaultIdx && c.file.path === selectedFile?.path),
          )
        : pool;
    const picked = filtered[Math.floor(Math.random() * filtered.length)];
    if (!picked) return;

    setActiveVaultIdx(picked.vIdx);
    setSelectedPath(picked.file.path);
    setExplorerTab('note');
    const parts = picked.file.path.split('/');
    if (parts.length >= 2) {
      setExpandedFolders((prev) => ({
        ...prev,
        [parts[0]]: true,
        [`${parts[0]}/${parts[1]}`]: true,
      }));
    }
    pushToast(`Willekeurige notitie: ${picked.file.title}`, 'info');
  }

  function handleConfirmAction() {
    if (!confirmAction) return;
    if (confirmAction.type === 'clear-queue') {
      setQueue([]);
    } else if (confirmAction.type === 'clear-vaults') {
      setVaults([]);
      setActiveVaultIdx(0);
      setSelectedPath(null);
      setTreeFilter('');
    } else if (
      confirmAction.type === 'remove-vault' &&
      typeof confirmAction.vaultIdx === 'number'
    ) {
      const removeIdx = confirmAction.vaultIdx;
      const nextVaults = vaults.filter((_, i) => i !== removeIdx);
      const nextIdx = Math.min(removeIdx, Math.max(0, nextVaults.length - 1));
      setVaults(nextVaults);
      setActiveVaultIdx(nextIdx);
      setSelectedPath(nextVaults[nextIdx]?.files[0]?.path || null);
      setTreeFilter('');
    }
    setConfirmAction(null);
  }

  function scrollToSection(ref: React.RefObject<HTMLElement | null>) {
    setMobileMenuOpen(false);
    if (activePage !== 'builder') {
      setActivePage('builder');
      setTimeout(() => ref.current?.scrollIntoView({behavior: 'smooth'}), 60);
      return;
    }
    ref.current?.scrollIntoView({behavior: 'smooth'});
  }

  function scrollToFaq() {
    setMobileMenuOpen(false);
    if (activePage !== 'builder') {
      setActivePage('builder');
      setTimeout(
        () => document.getElementById('faq')?.scrollIntoView({behavior: 'smooth'}),
        60,
      );
      return;
    }
    document.getElementById('faq')?.scrollIntoView({behavior: 'smooth'});
  }

  function handleAddTopicsArray(topics: string[]) {
    if (isRunningQueue || topics.length === 0) return;
    const existingLower = new Set(queue.map((q) => q.topic.toLowerCase()));
    const fresh: QueueItem[] = topics
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !existingLower.has(t.toLowerCase()))
      .map((t) => {
        existingLower.add(t.toLowerCase());
        return {id: makeId(), topic: t, status: 'pending' as const};
      });
    if (fresh.length > 0) {
      setQueue((prev) => [...prev, ...fresh]);
      pushToast(
        `${fresh.length} ${fresh.length === 1 ? 'onderwerp' : 'onderwerpen'} van vandaag in wachtrij gezet.`,
        'info',
      );
    } else {
      pushToast('Deze onderwerpen staan al in je wachtrij.', 'info');
    }
  }

  async function handleSaveDailyNote(data: OnThisDayResponse) {
    const fileName = `${data.dailyNoteTitle}.md`;
    const folder = '01. Dagnotities/Vandaag op Wikipedia NL';
    const filePath = `${folder}/${fileName}`;
    const bytes = new TextEncoder().encode(data.dailyNoteMarkdown).length;
    const words = data.dailyNoteMarkdown.trim().split(/\s+/).length;

    const noteFile: VaultFile = {
      path: filePath,
      name: fileName,
      title: data.dailyNoteTitle,
      kind: 'article',
      category: 'Dagnotities',
      subcategory: 'Vandaag op Wikipedia NL',
      wikiUrl: `https://nl.wikipedia.org/wiki/${encodeURIComponent(
        data.dateLabel.replace(/ /g, '_'),
      )}`,
      content: data.dailyNoteMarkdown,
      byteSize: bytes,
      wordCount: words,
      links: data.featuredTopics,
    };

    const existingIdx = vaults.findIndex((v) => v.topic === 'Dagnotities');
    let nextVaults: VaultResult[];
    let targetIdx: number;

    if (existingIdx >= 0) {
      const targetVault = vaults[existingIdx];
      const filteredFiles = targetVault.files.filter((f) => f.path !== filePath);
      const updatedFiles = [noteFile, ...filteredFiles];
      const updatedVault: VaultResult = {
        ...targetVault,
        generatedAt: new Date().toISOString(),
        files: updatedFiles,
        stats: {
          ...targetVault.stats,
          totalFiles: updatedFiles.length,
          totalArticles: updatedFiles.length,
          totalBytes: updatedFiles.reduce((s, f) => s + f.byteSize, 0),
          totalWords: updatedFiles.reduce((s, f) => s + f.wordCount, 0),
        },
      };
      nextVaults = vaults.map((v, i) => (i === existingIdx ? updatedVault : v));
      targetIdx = existingIdx;
    } else {
      const dailyVault: VaultResult = {
        topic: 'Dagnotities',
        rootFolder: 'Wikipedia - Dagnotities',
        generatedAt: new Date().toISOString(),
        detail: 'summary',
        files: [noteFile],
        stats: {
          totalFiles: 1,
          totalArticles: 1,
          totalCategories: 1,
          totalSubcategories: 1,
          totalBytes: bytes,
          totalWords: words,
        },
      };
      nextVaults = [dailyVault, ...vaults];
      targetIdx = 0;
    }

    const crossLinked = crossLinkVaultBundle(nextVaults, existingTitles);
    setVaults(crossLinked);
    setActiveVaultIdx(targetIdx);
    setSelectedPath(filePath);
    setExplorerTab('note');
    setActivePage('builder');

    if (connectedDir) {
      try {
        await writeMarkdownFileToVaultRoot(
          connectedDir,
          fileName,
          data.dailyNoteMarkdown,
        );
        pushToast(
          `Dagnotitie opgeslagen in "${connectedDir.name}" én toegevoegd aan de verkenner.`,
        );
        return;
      } catch {
        // Fallback below if directory handle permission expired
      }
    }

    pushToast(`Dagnotitie "${data.dateLabel}" toegevoegd aan je kluis.`);
    setTimeout(() => explorerRef.current?.scrollIntoView({behavior: 'smooth'}), 80);
  }

  function openDashboardPage() {
    setMobileMenuOpen(false);
    if (!dashboardAnalytics && vaults.length > 0 && !connectedDir) {
      setDashboardAnalytics(analyzeGeneratedVaults(vaults));
    }
    trackAnalyticsEvent('dashboard_open');
    setActivePage('dashboard');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }

  const pendingOrErrorCount = queue.filter(
    (q) => q.status === 'pending' || q.status === 'error',
  ).length;
  const canStartNow =
    !isRunningQueue &&
    (pendingOrErrorCount > 0 || topicInput.trim().length >= 2);

  const obsidianOpenHref = useMemo(() => {
    if (!connectedDir) return null;
    const targetFile =
      vaults.length > 1
        ? useSubfolder
          ? 'Wikipedia NL/00 - Wikipedia Hoofdoverzicht (MOC).md'
          : '00 - Wikipedia Hoofdoverzicht (MOC).md'
        : activeVault
          ? `${useSubfolder ? 'Wikipedia NL/' : ''}${activeVault.rootFolder}/00 - Overzicht (MOC).md`
          : undefined;
    return buildObsidianUri(connectedDir.name, targetFile);
  }, [connectedDir, vaults.length, activeVault, useSubfolder]);

  const readingMinutes = selectedFile
    ? Math.max(1, Math.round(selectedFile.wordCount / 200))
    : 1;

  const settingsSummary = `${breadth === 'niche' ? 'Veel niche' : 'Kern + niche'} · ${
    size === 'compact' ? 'Compact' : size === 'standard' ? 'Standaard' : 'Uitgebreid'
  } · ${detail === 'summary' ? 'Samenvatting' : 'Volledige tekst'}${
    includeFlashcards ? ' · Flashcards' : ''
  }`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#111318] dark:text-slate-100 transition-colors">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="bg-white dark:bg-[#181b23] border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActivePage('builder');
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 group"
          >
            <WikiKluisLogo className="w-6 h-6 transition-transform duration-200 group-hover:scale-105" />
            <span>WikiKluis</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => {
                setActivePage('builder');
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'builder'
                  ? 'text-indigo-700 dark:text-indigo-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Autopilot
            </button>
            <button
              type="button"
              onClick={openDashboardPage}
              className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'dashboard'
                  ? 'text-indigo-700 dark:text-indigo-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(explorerRef)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kluisverkenner
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(couplingRef)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Obsidian-koppeling
            </button>
            <button
              type="button"
              onClick={scrollToFaq}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Veelgestelde vragen
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton
              externalOpen={pwaInstallModalOpen}
              onExternalClose={() => setPwaInstallModalOpen(false)}
              onInstalled={() => pushToast('WikiKluis is geïnstalleerd als app.')}
            />

            {vaults.length > 0 ? (
              <button
                type="button"
                onClick={handleZipDownload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download bundel (.zip)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleConnectObsidianFolder()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOutput className="w-3.5 h-3.5" />
                <span>
                  {connectedDir ? connectedDir.name : 'Koppel Obsidian-map'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Sluit navigatiemenu' : 'Open navigatiemenu'}
              className="md:hidden p-2 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181b23] px-6 py-3 flex flex-col gap-1 text-sm font-medium text-slate-700 dark:text-slate-200 animate-wk-fade-up">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setActivePage('builder');
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="py-2 text-left hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              Autopilot
            </button>
            <button
              type="button"
              onClick={openDashboardPage}
              className="py-2 text-left inline-flex items-center gap-2 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Obsidian Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(explorerRef)}
              className="py-2 text-left hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              Kluisverkenner
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(couplingRef)}
              className="py-2 text-left hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              Obsidian-koppeling
            </button>
            <button
              type="button"
              onClick={scrollToFaq}
              className="py-2 text-left hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              Veelgestelde vragen
            </button>
          </nav>
        )}
      </header>

      <main
        id="top"
        className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 sm:py-8 space-y-6"
      >
        {isOffline && (
          <div
            role="status"
            className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl px-5 py-3 flex items-center gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>Offline-disclaimer:</strong> je bent momenteel offline. Eerder
              opgeslagen kluizen lezen, oefenen met Studiemodus en exporteren als .zip
              blijven werken; voor nieuwe Wikipedia-artikelen, Vandaag op Wikipedia NL
              en AI-suggesties is internet nodig.
            </span>
          </div>
        )}

        {activePage === 'dashboard' ? (
          <ObsidianDashboard
            analytics={dashboardAnalytics}
            isScanning={isAnalyzingVault || isScanningDir}
            connectedDir={connectedDir}
            hasGeneratedVaults={vaults.length > 0}
            onConnectDirectory={async () => {
              await handleConnectObsidianFolder();
            }}
            onUploadFolder={handleUploadDashboardFolder}
            onRescanDirectory={async () => {
              if (connectedDir) {
                await rescanConnectedFolder(connectedDir);
                pushToast('Obsidian-map opnieuw gescand.');
              }
            }}
            onUseGeneratedBundle={handleUseGeneratedBundleForDashboard}
            onExportDashboardMarkdown={handleExportDashboardMarkdown}
            onBackToBuilder={() => {
              setActivePage('builder');
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
          />
        ) : (
          <>
        {/* Obsidian Connection & Theme Toolbar */}
        <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl px-5 sm:px-6 py-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  connectedDir
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {connectedDir ? (
                  <FolderCheck className="w-4 h-4" />
                ) : (
                  <FolderOutput className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {connectedDir
                    ? `Gekoppeld aan: ${connectedDir.name}`
                    : 'Obsidian-map koppelen (eenmalig)'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {connectedDir ? (
                    <span className="font-mono tabular-nums">
                      {existingTitles.length} bestaande notities gescand · automatisch
                      opslaan in{' '}
                      {useSubfolder
                        ? `${connectedDir.name}/Wikipedia NL/`
                        : `${connectedDir.name}/`}
                    </span>
                  ) : (
                    'Kies eenmalig je lokale Obsidian-map om bestaande notities te scannen en nieuwe onderwerpen direct op te slaan.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {connectedDir ? (
                <>
                  <button
                    type="button"
                    disabled={isScanningDir || isRunningQueue}
                    onClick={() => rescanConnectedFolder(connectedDir)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isScanningDir ? 'animate-spin' : ''}`}
                    />
                    <span>Opnieuw scannen</span>
                  </button>

                  <button
                    type="button"
                    onClick={openDashboardPage}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-950 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>Open Dashboard</span>
                  </button>

                  {obsidianOpenHref && (
                    <a
                      href={obsidianOpenHref}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open in Obsidian</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={isRunningQueue}
                    onClick={() => {
                      setConnectedDir(null);
                      setExistingTitles([]);
                      setFolderWarning(null);
                      try {
                        localStorage.removeItem(STORAGE_KEYS.desktopDirPath);
                      } catch {
                        // Ignore storage error
                      }
                      setDashboardAnalytics((prev) =>
                        prev?.sourceKind === 'directory-handle' ? null : prev,
                      );
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Ontkoppel
                  </button>
                </>
              ) : (
                supportsDirectoryPicker() && (
                  <button
                    type="button"
                    onClick={() => handleConnectObsidianFolder()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOutput className="w-3.5 h-3.5" />
                    <span>Koppel Obsidian-map</span>
                  </button>
                )
              )}

              <button
                type="button"
                aria-label={isDark ? 'Schakel naar licht thema' : 'Schakel naar Obsidian donkere modus'}
                onClick={() => setIsDark((d) => !d)}
                className="group inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400 transition-transform duration-200 group-hover:rotate-45" />
                    <span>Licht</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-slate-600 transition-transform duration-200 group-hover:-rotate-12" />
                    <span>Donker</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {folderWarning && (
            <div
              className={`mt-3 px-4 py-2.5 text-xs rounded-lg border flex flex-wrap items-center justify-between gap-3 ${
                folderWarning.kind === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : folderWarning.kind === 'error'
                    ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300'
              }`}
            >
              <span>{folderWarning.message}</span>
              {folderWarning.kind === 'iframe' && (
                <a
                  href={
                    typeof window !== 'undefined' ? window.location.href : '#'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  <span>Open in eigen tabblad</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </section>

        {/* Cleaner Autopilot Builder */}
        <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <h1
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
                style={{textWrap: 'balance'}}
              >
                Automatisch Wikipedia NL in je Obsidian-kluis zetten
              </h1>
              <p className="mt-2 text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                Zet onderwerpen in de wachtrij of laat een gevarieerde reeks inclusief
                niche-onderwerpen samenstellen. Alles wordt opgeslagen als lichte
                platte tekst met categorieën, subcategorieën en onderlinge{' '}
                <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                  [[wikilinks]]
                </span>
                .
              </p>
            </div>

            <HeroVaultMotion />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (topicInput.trim().length >= 2) {
                addTopicsFromInput(topicInput);
              }
            }}
            className="mt-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={topicInputRef}
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  disabled={isRunningQueue}
                  placeholder="Typ één of meer onderwerpen gescheiden door komma's (bijv. Mycologie, Sterrenkunde)"
                  aria-label="Wikipedia-onderwerpen toevoegen"
                  className="w-full h-11 pl-10 pr-24 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600 disabled:bg-slate-50 dark:disabled:bg-slate-900/50"
                />
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  aria-label="Open snelzoek- en opdrachtenpalet (Ctrl+K)"
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
                >
                  <Command className="w-3 h-3" />
                  <span>K</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={isRunningQueue || topicInput.trim().length < 2}
                className="h-11 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" />
                <span>In wachtrij</span>
              </button>

              {isRunningQueue ? (
                <button
                  type="button"
                  disabled={isPausing}
                  onClick={() => {
                    pauseRequestedRef.current = true;
                    setIsPausing(true);
                  }}
                  className="h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-100 bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 dark:hover:bg-amber-900/80 border border-amber-300 dark:border-amber-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
                >
                  <Pause className="w-4 h-4" />
                  <span>
                    {isPausing ? 'Pauzeert na huidig...' : 'Pauzeer reeks'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canStartNow}
                  onClick={() => runQueue()}
                  className="h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>
                    {pendingOrErrorCount > 1
                      ? `Start reeks (${pendingOrErrorCount})`
                      : 'Automatisch genereren'}
                  </span>
                </button>
              )}
            </div>

            {/* Compact action bar + Collapsible Settings toggle */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={loadBasicEncyclopedia}
                  className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Basis-encyclopedie (8)</span>
                </button>

                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  |
                </span>

                <select
                  aria-label="Kies een thematisch starterspakket"
                  disabled={isRunningQueue}
                  value=""
                  onChange={(e) => {
                    const pack = TOPIC_PACKS.find((p) => p.id === e.target.value);
                    if (pack) loadTopicPack(pack.topics, pack.label);
                  }}
                  className="bg-transparent text-indigo-700 dark:text-indigo-400 font-semibold cursor-pointer focus:outline-none disabled:opacity-50"
                >
                  <option value="" disabled>
                    Themapakket laden...
                  </option>
                  {TOPIC_PACKS.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {p.label}
                    </option>
                  ))}
                </select>

                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  |
                </span>

                <button
                  type="button"
                  disabled={isRunningQueue || suggestMode !== null}
                  onClick={() => suggestTopicsWithAI('mixed')}
                  className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {suggestMode === 'mixed' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {suggestMode === 'mixed'
                      ? 'Mix bedenken...'
                      : 'AI: gevarieerde mix (8)'}
                  </span>
                </button>

                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  |
                </span>

                <button
                  type="button"
                  disabled={isRunningQueue || suggestMode !== null}
                  onClick={() => suggestTopicsWithAI('niche')}
                  className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {suggestMode === 'niche' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {suggestMode === 'niche'
                      ? 'Niche zoeken...'
                      : 'AI: pure niche-onderwerpen (8)'}
                  </span>
                </button>

                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  |
                </span>

                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={() => setOnThisDayOpen(true)}
                  className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Vandaag op Wikipedia NL</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Instellingen: {settingsSummary}</span>
                {showSettings ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Collapsible Settings Drawer */}
            {showSettings && (
              <div className="pt-4 mt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-wk-fade-up">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Diepgang
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        {id: 'balanced', label: 'Kern + niche'},
                        {id: 'niche', label: 'Veel niche'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isRunningQueue}
                        onClick={() => setBreadth(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          breadth === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Per onderwerp
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        {id: 'compact', label: 'Compact (~12)'},
                        {id: 'standard', label: 'Standaard (~24)'},
                        {id: 'deep', label: 'Uitgebreid (~40)'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isRunningQueue}
                        onClick={() => setSize(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          size === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Alleen tekst
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        {id: 'summary', label: 'Samenvatting (lichtst)'},
                        {id: 'full', label: 'Volledige tekst'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isRunningQueue}
                        onClick={() => setDetail(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          detail === opt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Doelmap in kluis
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setUseSubfolder(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        useSubfolder
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Submap Wikipedia NL/
                    </button>
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setUseSubfolder(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !useSubfolder
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Direct in hoofdmap
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Bestaande notities in kluis
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setSkipExisting(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        skipExisting
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Overslaan (geen dubbels)
                    </button>
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setSkipExisting(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !skipExisting
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Overschrijven
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Overhoorvragen (#flashcards)
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setIncludeFlashcards(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        includeFlashcards
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Aan (Spaced Repetition)
                    </button>
                    <button
                      type="button"
                      disabled={isRunningQueue}
                      onClick={() => setIncludeFlashcards(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !includeFlashcards
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Uit
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>

          {/* Queue list */}
          {queue.length > 0 && (
            <div className="mt-6 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden animate-wk-fade-up">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Onderwerpen-wachtrij ({queue.length})
                </span>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={handleShareQueueLink}
                    className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>Deel lijst</span>
                  </button>
                  {!isRunningQueue && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction({type: 'clear-queue'})}
                      className="text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    >
                      Wachtrij wissen
                    </button>
                  )}
                </div>
              </div>

              {liveProgress && (
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900/50">
                  <div className="px-4 py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SyncProgressAnimation className="w-7 h-7 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-indigo-900 dark:text-indigo-200 truncate">
                          {liveProgress.topic} · {liveProgress.phase}
                        </div>
                        <div className="text-[11px] text-indigo-700/90 dark:text-indigo-300/80 truncate">
                          {liveProgress.message}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
                      {liveProgress.percent}%
                    </span>
                  </div>
                  <div className="h-1 w-full bg-indigo-100 dark:bg-indigo-950 overflow-hidden relative">
                    <div
                      className="h-full w-full bg-indigo-600 dark:bg-indigo-500 origin-left transition-transform duration-300 ease-out relative overflow-hidden"
                      style={{
                        transform: `scaleX(${Math.max(0.05, Math.min(1, liveProgress.percent / 100))})`,
                      }}
                    >
                      <div className="absolute inset-y-0 w-1/3 bg-white/30 animate-wk-shimmer" />
                    </div>
                  </div>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[260px] overflow-y-auto">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.topic}
                      </span>
                      {item.status === 'running' && liveProgress?.topic === item.topic && (
                        <span className="text-indigo-700 dark:text-indigo-400 truncate">
                          {liveProgress.phase} — {liveProgress.message}
                        </span>
                      )}
                      {item.status === 'done' && item.statusText && (
                        <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                          {item.statusText}
                        </span>
                      )}
                      {item.status === 'error' && item.error && (
                        <span className="text-red-700 dark:text-red-400 truncate">
                          {item.error}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {item.status === 'pending' && (
                        <span className="text-slate-500 dark:text-slate-400">
                          Wachtend
                        </span>
                      )}
                      {item.status === 'running' && (
                        <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-medium font-mono tabular-nums">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          {liveProgress?.topic === item.topic
                            ? `${liveProgress.percent}%`
                            : 'Bezig'}
                        </span>
                      )}
                      {item.status === 'done' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <Check className="w-3.5 h-3.5" />
                          <span>Klaar</span>
                        </span>
                      )}
                      {item.status === 'error' && !isRunningQueue && (
                        <button
                          type="button"
                          onClick={() => runQueue([item])}
                          className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Opnieuw</span>
                        </button>
                      )}
                      {!isRunningQueue && item.status !== 'running' && (
                        <div className="inline-flex items-center gap-1">
                          {queue.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                aria-label={`Zet ${item.topic} omhoog`}
                                onClick={() => moveQueueItem(idx, -1)}
                                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === queue.length - 1}
                                aria-label={`Zet ${item.topic} omlaag`}
                                onClick={() => moveQueueItem(idx, 1)}
                                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            aria-label={`Verwijder ${item.topic}`}
                            onClick={() =>
                              setQueue((prev) => prev.filter((q) => q.id !== item.id))
                            }
                            className="p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 px-4 py-3 text-sm text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg"
            >
              {errorMsg}
            </div>
          )}
        </section>

        {/* Combined Multi-Topic Stats & Export Bar */}
        {vaults.length > 0 && (
          <section className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 animate-wk-fade-up">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 flex-1">
                <div className="pb-3 sm:pb-0 sm:pr-6">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Onderwerpen / Artikelen
                  </div>
                  <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                    {combinedStats.topics} / {combinedStats.articles}
                  </div>
                </div>
                <div className="pb-3 sm:pb-0 sm:px-6">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Categorieën / Sub
                  </div>
                  <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                    {combinedStats.categories} / {combinedStats.subcategories}
                  </div>
                </div>
                <div className="pt-3 sm:pt-0 sm:px-6">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Totale grootte (alleen tekst)
                  </div>
                  <div className="mt-1 text-xl font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    {formatBytes(combinedStats.bytes)}
                  </div>
                </div>
                <div className="pt-3 sm:pt-0 sm:pl-6">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Totaal .md bestanden
                  </div>
                  <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                    {combinedStats.files}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {supportsDirectoryPicker() && (
                  <button
                    type="button"
                    disabled={isSyncingAll}
                    onClick={handleSyncAllToObsidian}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <FolderOutput className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                    <span>
                      {isSyncingAll
                        ? 'Bezig met opslaan...'
                        : connectedDir
                          ? 'Nu naar gekoppelde map schrijven'
                          : 'Schrijf alles naar Obsidian-map'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleZipDownload}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {vaults.length > 1
                      ? `Download bundel (${vaults.length} onderwerpen .zip)`
                      : 'Download .zip'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    downloadBundleJson(vaults);
                    pushToast('Back-up opgeslagen als WikiKluis-backup.json.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  <span>Back-up .json</span>
                </button>

                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={() => jsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importeer</span>
                </button>

                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={() => setConfirmAction({type: 'clear-vaults'})}
                  aria-label="Alle gegenereerde kluizen wissen"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Wis alles</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Vault Explorer & Interactive Knowledge Graph */}
        <section
          ref={explorerRef}
          className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          {!activeVault ? (
            <div className="px-6 py-14 text-center max-w-lg mx-auto">
              <EmptyVaultAnimation />
              <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                Nog geen kluis gegenereerd
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Voeg onderwerpen toe in de wachtrij of vul ze meteen aan met de
                basis-encyclopedie of niche-onderwerpen. Je bekijkt hier daarna
                zowel alle notities als de interactieve kennisgraaf.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={loadBasicEncyclopedia}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Basis-encyclopedie (8)</span>
                </button>
                <button
                  type="button"
                  disabled={isRunningQueue || suggestMode !== null}
                  onClick={() => suggestTopicsWithAI('niche')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>AI: pure niche-onderwerpen</span>
                </button>
                <button
                  type="button"
                  disabled={isRunningQueue}
                  onClick={() => jsonInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importeer .json</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 min-h-[580px] ${
                focusReader ? '' : 'lg:grid-cols-[310px_minmax(0,1fr)]'
              }`}
            >
              {/* Left Sidebar */}
              <aside
                className={`${
                  focusReader ? 'hidden' : 'flex'
                } border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#14171f] flex-col`}
              >
                <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#181b23]">
                  {vaults.length > 1 ? (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="vault-topic-select"
                          className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                        >
                          Onderwerp in bundel ({vaults.length})
                        </label>
                        {!isRunningQueue && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: 'remove-vault',
                                vaultIdx: activeVaultIdx,
                              })
                            }
                            aria-label={`Verwijder ${activeVault.topic} uit bundel`}
                            className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                          >
                            Verwijder onderwerp
                          </button>
                        )}
                      </div>
                      <select
                        id="vault-topic-select"
                        value={activeVaultIdx}
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          setActiveVaultIdx(idx);
                          setSelectedPath(vaults[idx]?.files[0]?.path || null);
                          setTreeFilter('');
                        }}
                        className="w-full h-8 px-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                      >
                        {vaults.map((v, idx) => (
                          <option key={v.rootFolder} value={idx}>
                            {v.topic} ({v.stats.totalArticles} artikelen ·{' '}
                            {formatBytes(v.stats.totalBytes)})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {activeVault.rootFolder}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {activeVault.stats.totalFiles} bestanden
                        </span>
                        {!isRunningQueue && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: 'remove-vault',
                                vaultIdx: activeVaultIdx,
                              })
                            }
                            aria-label={`Verwijder ${activeVault.topic}`}
                            className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={treeFilter}
                        onChange={(e) => setTreeFilter(e.target.value)}
                        placeholder="Zoek op titel of inhoud..."
                        aria-label="Zoek op titel of inhoud in kluis"
                        className="w-full h-8 pl-8 pr-7 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-600 focus:bg-white dark:focus:bg-slate-900"
                      />
                      {treeFilter && (
                        <button
                          type="button"
                          onClick={() => setTreeFilter('')}
                          aria-label="Zoekopdracht wissen"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {treeFilter.trim().length > 0 && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 px-0.5">
                        {filteredMatchCount}{' '}
                        {filteredMatchCount === 1 ? 'resultaat' : 'resultaten'}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={toggleAllFolders}
                      disabled={allFolderKeys.length === 0}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      {areAllFoldersCollapsed ? (
                        <>
                          <ChevronsUpDown className="w-3.5 h-3.5" />
                          <span>Alles uitklappen</span>
                        </>
                      ) : (
                        <>
                          <ChevronsDownUp className="w-3.5 h-3.5" />
                          <span>Alles inklappen</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleRandomNote}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-400 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>Willekeurig</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-0.5 max-h-[620px]">
                  {filteredMatchCount === 0 && treeFilter.trim().length > 0 && (
                    <div className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Geen pagina’s gevonden voor “{treeFilter.trim()}”.
                    </div>
                  )}
                  {filteredTree.mocFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(filteredTree.mocFile!.path);
                        setExplorerTab('note');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-md text-left transition-colors cursor-pointer ${
                        selectedFile?.path === filteredTree.mocFile.path
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        <span className="truncate">{filteredTree.mocFile.name}</span>
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                        {formatBytes(filteredTree.mocFile.byteSize)}
                      </span>
                    </button>
                  )}

                  {filteredTree.categories.map((cat) => {
                    const isCatOpen =
                      treeFilter.trim().length > 0 ||
                      expandedFolders[cat.folder] !== false;
                    return (
                      <div key={cat.folder} className="pt-1">
                        <button
                          type="button"
                          onClick={() => toggleFolder(cat.folder)}
                          className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 rounded-md text-left cursor-pointer"
                        >
                          {isCatOpen ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          {isCatOpen ? (
                            <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          )}
                          <span className="truncate">{cat.folder}</span>
                        </button>

                        {isCatOpen && (
                          <div className="pl-4 space-y-0.5 mt-0.5">
                            {cat.indexFile && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPath(cat.indexFile!.path);
                                  setExplorerTab('note');
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-xs rounded-md text-left cursor-pointer ${
                                  selectedFile?.path === cat.indexFile.path
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-medium'
                                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <FileText className="w-3 h-3 shrink-0 text-slate-400" />
                                  <span className="truncate">{cat.indexFile.name}</span>
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                                  {formatBytes(cat.indexFile.byteSize)}
                                </span>
                              </button>
                            )}

                            {cat.subcategories.map((sub) => {
                              const subKey = `${cat.folder}/${sub.folder}`;
                              const isSubOpen =
                                treeFilter.trim().length > 0 ||
                                expandedFolders[subKey] !== false;

                              return (
                                <div key={subKey} className="pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleFolder(subKey)}
                                    className="w-full flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 rounded-md text-left cursor-pointer"
                                  >
                                    {isSubOpen ? (
                                      <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                                    )}
                                    <Folder className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span className="truncate">{sub.name}</span>
                                  </button>

                                  {isSubOpen && (
                                    <div className="pl-4 space-y-0.5 mt-0.5">
                                      {sub.indexFile && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedPath(sub.indexFile!.path);
                                            setExplorerTab('note');
                                          }}
                                          className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-xs rounded-md text-left cursor-pointer ${
                                            selectedFile?.path === sub.indexFile.path
                                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-medium'
                                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                                          }`}
                                        >
                                          <span className="flex items-center gap-1.5 min-w-0">
                                            <FileText className="w-3 h-3 shrink-0 text-slate-400" />
                                            <span className="truncate">
                                              {sub.indexFile.name}
                                            </span>
                                          </span>
                                        </button>
                                      )}

                                      {sub.articles.map((art) => (
                                        <button
                                          key={art.path}
                                          type="button"
                                          onClick={() => {
                                            setSelectedPath(art.path);
                                            setExplorerTab('note');
                                          }}
                                          className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-xs rounded-md text-left cursor-pointer ${
                                            selectedFile?.path === art.path
                                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-medium'
                                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                                          }`}
                                        >
                                          <span className="flex items-center gap-1.5 min-w-0">
                                            <FileText className="w-3 h-3 shrink-0 text-slate-400" />
                                            <span className="truncate">{art.title}</span>
                                          </span>
                                          <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                                            {formatBytes(art.byteSize)}
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Right Viewport: Note Reader OR Knowledge Graph */}
              <div className="flex flex-col min-w-0 bg-white dark:bg-[#181b23]">
                {selectedFile && (
                  <>
                    <div className="no-print px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {activeVault.rootFolder}/{selectedFile.path}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <span>{formatBytes(selectedFile.byteSize)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedFile.wordCount} woorden</span>
                          <span aria-hidden="true">·</span>
                          <span>~{readingMinutes} min leestijd</span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedFile.links.length} koppelingen</span>
                          {selectedFile.skippedExisting && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 dark:text-emerald-400">
                                al in kluis
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => setExplorerTab('note')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              explorerTab === 'note'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Notitie</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setExplorerTab('graph')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              explorerTab === 'graph'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <Network className="w-3.5 h-3.5" />
                            <span>Kennisgraaf</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setStudyOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Brain className="w-3.5 h-3.5" />
                          <span>Studiemodus</span>
                        </button>

                        {explorerTab === 'note' && (
                          <>
                            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                              <button
                                type="button"
                                onClick={() => setViewMode('rendered')}
                                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  viewMode === 'rendered'
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                Lezen
                              </button>
                              <button
                                type="button"
                                onClick={() => setViewMode('raw')}
                                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  viewMode === 'raw'
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                Markdown
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={handleCopyMarkdown}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {copiedPath === selectedFile.path ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>Gekopieerd</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Kopieer</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                downloadSingleMarkdownFile(
                                  selectedFile.name,
                                  selectedFile.content,
                                );
                                pushToast(`${selectedFile.name} gedownload.`);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>.md</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => window.print()}
                              aria-label="Notitie afdrukken of opslaan als PDF"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </button>

                            {selectedFile.wikiUrl && (
                              <a
                                href={selectedFile.wikiUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                              >
                                <span>Wikipedia</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => setFocusReader((f) => !f)}
                          aria-label={focusReader ? 'Zijbalk tonen' : 'Focusmodus (verberg zijbalk)'}
                          className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {focusReader ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5" />
                              <span>Zijbalk</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>Focus</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {explorerTab === 'note' && (
                      <div className="no-print h-0.5 w-full bg-slate-100 dark:bg-slate-800/80 overflow-hidden">
                        <div
                          className="h-full w-full bg-indigo-600 dark:bg-indigo-500 origin-left transition-transform duration-75"
                          style={{transform: `scaleX(${readProgress})`}}
                        />
                      </div>
                    )}

                    {explorerTab === 'graph' ? (
                      <KnowledgeGraph
                        vaults={vaults}
                        activeVaultIdx={activeVaultIdx}
                        selectedFilePath={selectedFile.path}
                        onSelectFile={(vIdx, filePath) => {
                          setActiveVaultIdx(vIdx);
                          setSelectedPath(filePath);
                          setExplorerTab('note');
                        }}
                      />
                    ) : (
                      <div
                        ref={noteScrollRef}
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          const scrollable = el.scrollHeight - el.clientHeight;
                          setReadProgress(
                            scrollable > 0
                              ? Math.min(1, Math.max(0, el.scrollTop / scrollable))
                              : 0,
                          );
                        }}
                        className="print-only-content p-6 sm:p-8 overflow-y-auto max-h-[620px]"
                      >
                        <div
                          key={`${activeVaultIdx}-${selectedFile.path}`}
                          className="animate-wk-note-enter"
                        >
                          {viewMode === 'rendered' ? (
                            <>
                              {noteHeadings.length >= 2 && (
                                <div className="no-print mb-6 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                                  <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mb-2">
                                    Inhoudsopgave
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                                    {noteHeadings.map((h) => (
                                      <button
                                        key={h.id}
                                        type="button"
                                        onClick={() =>
                                          document
                                            .getElementById(h.id)
                                            ?.scrollIntoView({behavior: 'smooth'})
                                        }
                                        className={`hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left ${
                                          h.level === 2
                                            ? 'font-medium text-slate-700 dark:text-slate-300'
                                            : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {h.text}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <MarkdownViewer
                                content={selectedFile.content}
                                onNavigateLink={handleNavigateLink}
                                availableTitles={availableTitles}
                              />

                              {noteBacklinks.length > 0 && (
                                <div className="no-print mt-8 pt-5 border-t border-slate-200 dark:border-slate-800">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                                    <Link2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                    <span>
                                      Terugverwijzingen in je kluis ({noteBacklinks.length})
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {noteBacklinks.map((bl) => (
                                      <button
                                        key={`${bl.vaultIdx}-${bl.path}`}
                                        type="button"
                                        onClick={() => {
                                          setActiveVaultIdx(bl.vaultIdx);
                                          setSelectedPath(bl.path);
                                          setExplorerTab('note');
                                        }}
                                        className="flex items-center justify-between gap-2 px-3 py-2 text-left text-xs bg-slate-50 dark:bg-slate-900/60 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-slate-200 dark:border-slate-800 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                          {bl.title}
                                        </span>
                                        <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                                          {bl.topic}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          ) : (
                            <pre className="text-xs leading-6 font-mono text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-lg p-4 overflow-x-auto whitespace-pre-wrap">
                              {selectedFile.content}
                            </pre>
                          )}

                          {(prevFile || nextFile) && (
                            <div className="no-print mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                              {prevFile ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedPath(prevFile.path)}
                                  className="group flex items-center gap-2.5 min-w-0 max-w-[48%] px-3 py-2 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-all duration-150 cursor-pointer"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
                                  <div className="min-w-0">
                                    <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                      Vorige
                                    </div>
                                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                      {prevFile.title}
                                    </div>
                                  </div>
                                </button>
                              ) : (
                                <span />
                              )}

                              {nextFile ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedPath(nextFile.path)}
                                  className="group flex items-center justify-end gap-2.5 min-w-0 max-w-[48%] px-3 py-2 text-right rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-all duration-150 cursor-pointer ml-auto"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                      Volgende
                                    </div>
                                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                      {nextFile.title}
                                    </div>
                                  </div>
                                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
                                </button>
                              ) : (
                                <span />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        {/* How to connect to Obsidian */}
        <section
          ref={couplingRef}
          className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8"
        >
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Automatisch synchroniseren met jouw Obsidian-vault
          </h2>
          <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            <div className="transition-transform duration-200 hover:-translate-y-0.5">
              <div className="w-8 h-8 mb-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <FolderOutput className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                01. Map koppelen & scannen
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Koppel eenmalig je Obsidian-folder in Chrome of Edge. De app leest
                direct welke notities er al staan zodat ze niet dubbel worden
                aangemaakt en automatisch gelinkt kunnen worden.
              </p>
            </div>
            <div className="transition-transform duration-200 hover:-translate-y-0.5">
              <div className="w-8 h-8 mb-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                02. Reeks draaien of pauzeren
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Start een reeks met kern- én niche-onderwerpen. Je wachtrij wordt
                bewaard bij verversen en onderwerpen in dezelfde bundel linken
                automatisch naar elkaar.
              </p>
            </div>
            <div className="transition-transform duration-200 hover:-translate-y-0.5">
              <div className="w-8 h-8 mb-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
                <Network className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                03. Direct openen in Obsidian
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Klik na het opslaan op “Open in Obsidian” of bekijk vooraf alle
                onderlinge verbindingen in de ingebouwde Kennisgraaf.
              </p>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <FaqSection />
          </>
        )}
      </main>

      {/* Website Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181b23] mt-8">
        <div className="max-w-[1440px] mx-auto px-6 py-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-md">
              <div className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                <WikiKluisLogo className="w-5 h-5" />
                <span>WikiKluis</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Automatisch Wikipedia NL omzetten naar een geordende, lichtgewicht
                Markdown-kluis voor Obsidian. Sneltoets: druk op{' '}
                <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                  /
                </kbd>{' '}
                om direct een onderwerp te typen.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <button
                type="button"
                onClick={openDashboardPage}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => scrollToSection(explorerRef)}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Kluisverkenner
              </button>
              <button
                type="button"
                onClick={() => scrollToSection(couplingRef)}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Obsidian-koppeling
              </button>
              <button
                type="button"
                onClick={scrollToFaq}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Veelgestelde vragen
              </button>
              <button
                type="button"
                onClick={() => setInfoModal('about')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Over WikiKluis
              </button>
              <button
                type="button"
                onClick={() => setInfoModal('privacy')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Privacy &amp; Gegevens
              </button>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span>
              &copy; {new Date().getFullYear()} WikiKluis · Tekstbronnen van
              nl.wikipedia.org (CC BY-SA 4.0)
            </span>

            <button
              type="button"
              onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors self-start sm:self-auto cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Naar boven</span>
            </button>
          </div>
        </div>
      </footer>

      <ConfirmModal
        open={confirmAction !== null}
        title={
          confirmAction?.type === 'clear-queue'
            ? 'Wachtrij wissen?'
            : confirmAction?.type === 'remove-vault'
              ? 'Onderwerp uit bundel verwijderen?'
              : 'Alle gegenereerde kluizen wissen?'
        }
        description={
          confirmAction?.type === 'clear-queue'
            ? `Alle ${queue.length} onderwerpen worden uit je wachtrij verwijderd. Reeds opgeslagen bestanden in je Obsidian-map blijven behouden.`
            : confirmAction?.type === 'remove-vault' &&
                typeof confirmAction.vaultIdx === 'number' &&
                vaults[confirmAction.vaultIdx]
              ? `Het onderwerp "${vaults[confirmAction.vaultIdx].topic}" verdwijnt uit de browser-weergave. Bestanden die al op je computer staan blijven intact.`
              : `Alle ${vaults.length} gegenereerde onderwerpen (${combinedStats.files} bestanden) worden uit de browser gewist. Bestanden die al naar je Obsidian-map zijn geschreven blijven behouden.`
        }
        confirmLabel={
          confirmAction?.type === 'clear-queue'
            ? 'Wachtrij wissen'
            : confirmAction?.type === 'remove-vault'
              ? 'Verwijderen'
              : 'Alles wissen'
        }
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      <InfoModal
        open={infoModal !== null}
        topic={infoModal}
        onClose={() => setInfoModal(null)}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        vaults={vaults}
        isDark={isDark}
        isRunningQueue={isRunningQueue}
        hasQueue={queue.length > 0}
        onSelectNote={(vIdx, path) => {
          setActiveVaultIdx(vIdx);
          setSelectedPath(path);
          setExplorerTab('note');
          explorerRef.current?.scrollIntoView({behavior: 'smooth'});
        }}
        onFocusInput={() => {
          window.scrollTo({top: 0, behavior: 'smooth'});
          setTimeout(() => topicInputRef.current?.focus(), 180);
        }}
        onLoadBasic={loadBasicEncyclopedia}
        onSuggestAI={suggestTopicsWithAI}
        onToggleTheme={() => setIsDark((d) => !d)}
        onDownloadZip={handleZipDownload}
        onDownloadJson={() => {
          downloadBundleJson(vaults);
          trackAnalyticsEvent('json_export');
          pushToast('Back-up opgeslagen als WikiKluis-backup.json.');
        }}
        onShareQueue={handleShareQueueLink}
        onConnectFolder={() => handleConnectObsidianFolder()}
        onOpenDashboard={openDashboardPage}
        onOpenStudyMode={() => setStudyOpen(true)}
        onOpenOnThisDay={() => setOnThisDayOpen(true)}
        onOpenInstallApp={() => setPwaInstallModalOpen(true)}
        onOpenGraph={() => {
          setActivePage('builder');
          setExplorerTab('graph');
          setTimeout(() => explorerRef.current?.scrollIntoView({behavior: 'smooth'}), 50);
        }}
        onOpenFaq={scrollToFaq}
        onOpenAbout={() => setInfoModal('about')}
      />

      <StudyModeModal
        open={studyOpen}
        onClose={() => setStudyOpen(false)}
        vaults={vaults}
        initialTopic={activeVault?.topic}
        onOpenNote={(topicName, path) => {
          const idx = vaults.findIndex((v) => v.topic === topicName);
          if (idx >= 0) {
            setActiveVaultIdx(idx);
            setSelectedPath(path);
            setExplorerTab('note');
          }
        }}
      />

      <OnThisDayModal
        open={onThisDayOpen}
        onClose={() => setOnThisDayOpen(false)}
        onAddTopicsToQueue={handleAddTopicsArray}
        onSaveDailyNote={handleSaveDailyNote}
        onDownloadDailyNote={(data) => {
          downloadSingleMarkdownFile(
            `${data.dailyNoteTitle}.md`,
            data.dailyNoteMarkdown,
          );
          pushToast(`${data.dailyNoteTitle}.md gedownload.`);
        }}
      />

      {showFloatingTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}
          aria-label="Scroll terug naar boven"
          className="fixed bottom-5 left-5 z-30 no-print hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/95 dark:bg-[#181b23]/95 backdrop-blur-xs border border-slate-200 dark:border-slate-700 rounded-lg shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-150 hover:-translate-y-0.5 cursor-pointer animate-wk-fade-up"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span>Naar boven</span>
        </button>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />

      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportJsonFile}
        className="hidden"
        aria-hidden="true"
      />
    </div>
  );
}
