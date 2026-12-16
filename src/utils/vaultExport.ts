import JSZip from 'jszip';
import type {VaultResult} from '../types/vault';

export interface DesktopDirectoryHandle {
  kind: 'desktop-dir';
  path: string;
  name: string;
}

export type ConnectedDirectory = FileSystemDirectoryHandle | DesktopDirectoryHandle;

interface WikiKluisDesktopBridge {
  isDesktop: boolean;
  pickDirectory: () => Promise<{path: string; name: string} | null>;
  verifyDirectory: (dirPath: string) => Promise<{path: string; name: string} | null>;
  scanDirectory: (dirPath: string) => Promise<string[]>;
  analyzeDirectory: (dirPath: string) => Promise<{
    vaultName: string;
    rawNotes: Array<{
      path: string;
      name: string;
      content: string;
      byteSize: number;
      lastModified: number;
    }>;
  }>;
  writeVaultToDirectory: (payload: {
    dirPath: string;
    rootFolder: string;
    files: Array<{path: string; content: string; skippedExisting?: boolean}>;
    masterIndexMd: string | null;
    useSubfolder: boolean;
    skipExisting: boolean;
  }) => Promise<{filesWritten: number; filesSkipped: number}>;
  writeRootMarkdown: (payload: {
    dirPath: string;
    fileName: string;
    content: string;
  }) => Promise<void>;
}

declare global {
  interface Window {
    wikikluisDesktop?: WikiKluisDesktopBridge;
  }
}

export function isDesktopApp(): boolean {
  return (
    typeof window !== 'undefined' &&
    (Boolean(window.wikikluisDesktop?.isDesktop) ||
      /Electron\//i.test(navigator.userAgent))
  );
}

export function isDesktopDirectoryHandle(
  dir: ConnectedDirectory | null | undefined,
): dir is DesktopDirectoryHandle {
  return Boolean(dir && dir.kind === 'desktop-dir' && 'path' in dir);
}

export async function restoreDesktopDirectory(
  savedPath: string,
): Promise<DesktopDirectoryHandle | null> {
  if (!window.wikikluisDesktop?.verifyDirectory || !savedPath) return null;
  const verified = await window.wikikluisDesktop.verifyDirectory(savedPath);
  if (!verified) return null;
  return {kind: 'desktop-dir', path: verified.path, name: verified.name};
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

export function buildObsidianUri(vaultName: string, filePath?: string): string {
  const params = new URLSearchParams();
  params.set('vault', vaultName);
  if (filePath) {
    params.set('file', filePath);
  }
  return `obsidian://open?${params.toString()}`;
}

export function buildMasterIndexMarkdown(vaults: VaultResult[]): string {
  const totalArticles = vaults.reduce((s, v) => s + v.stats.totalArticles, 0);
  const totalBytes = vaults.reduce((s, v) => s + v.stats.totalBytes, 0);

  const lines = [
    '---',
    'titel: "Wikipedia NL Hoofdoverzicht"',
    `onderwerpen: ${vaults.length}`,
    `artikelen: ${totalArticles}`,
    `bijgewerkt: "${new Date().toISOString().slice(0, 10)}"`,
    '---',
    '',
    '# Wikipedia NL — Hoofdoverzicht',
    '',
    `Automatisch gesynchroniseerde kennisbank (${vaults.length} onderwerpen · ${totalArticles} artikelen · ${formatBytes(totalBytes)} alleen tekst).`,
    '',
    '## Onderwerpen in deze kluis',
    '',
    ...vaults.map(
      (v) =>
        `- [[${v.rootFolder}/00 - Overzicht (MOC)|${v.topic}]] (${v.stats.totalArticles} artikelen · ${v.stats.totalCategories} categorieën · ${formatBytes(v.stats.totalBytes)})`,
    ),
    '',
  ];

  return lines.join('\n');
}

export async function downloadCombinedVaultZip(
  vaults: VaultResult[],
  useSubfolder = true,
): Promise<void> {
  if (vaults.length === 0) return;

  if (vaults.length === 1 && !useSubfolder) {
    await downloadVaultAsZip(vaults[0]);
    return;
  }

  const zip = new JSZip();
  const root = useSubfolder ? zip.folder('Wikipedia NL') : zip;
  if (!root) {
    throw new Error('Kon geen zip-map aanmaken.');
  }

  if (vaults.length > 1) {
    root.file(
      '00 - Wikipedia Hoofdoverzicht (MOC).md',
      buildMasterIndexMarkdown(vaults),
    );
  }

  for (const vault of vaults) {
    const topicFolder = root.folder(vault.rootFolder);
    if (!topicFolder) continue;
    for (const file of vault.files) {
      topicFolder.file(file.path, file.content);
    }
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: {level: 9},
  });

  const filename =
    vaults.length === 1
      ? `${vaults[0].rootFolder}.zip`
      : 'Wikipedia NL (Obsidian Bundel).zip';
  triggerBlobDownload(blob, filename);
}

export async function downloadVaultAsZip(vault: VaultResult): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder(vault.rootFolder);
  if (!root) {
    throw new Error('Kon geen zip-map aanmaken.');
  }

  for (const file of vault.files) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: {level: 9},
  });

  triggerBlobDownload(blob, `${vault.rootFolder}.zip`);
}

export function downloadSingleMarkdownFile(fileName: string, content: string): void {
  const blob = new Blob([content], {type: 'text/markdown;charset=utf-8'});
  triggerBlobDownload(blob, fileName);
}

export function downloadBundleJson(vaults: VaultResult[]): void {
  if (vaults.length === 0) return;
  const payload = {
    app: 'WikiKluis',
    exportedAt: new Date().toISOString(),
    vaults,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, 'WikiKluis-backup.json');
}

export function parseImportedVaultJson(rawText: string): VaultResult[] {
  const parsed = JSON.parse(rawText) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as {vaults?: unknown}).vaults)
      ? (parsed as {vaults: unknown[]}).vaults
      : null;

  if (!list || list.length === 0) {
    throw new Error('Ongeldig back-upbestand: geen geldige WikiKluis-onderwerpen gevonden.');
  }

  const valid: VaultResult[] = [];
  for (const item of list) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as VaultResult).topic === 'string' &&
      typeof (item as VaultResult).rootFolder === 'string' &&
      Array.isArray((item as VaultResult).files) &&
      (item as VaultResult).stats
    ) {
      valid.push(item as VaultResult);
    }
  }

  if (valid.length === 0) {
    throw new Error('Geen geldige notities gevonden in dit JSON-bestand.');
  }
  return valid;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.wikikluisDesktop?.isDesktop) return true;
  return 'showDirectoryPicker' in window;
}

export async function pickObsidianDirectory(): Promise<ConnectedDirectory> {
  if (window.wikikluisDesktop?.isDesktop) {
    const picked = await window.wikikluisDesktop.pickDirectory();
    if (!picked) {
      throw new Error('Mapselectie geannuleerd.');
    }
    return {
      kind: 'desktop-dir',
      path: picked.path,
      name: picked.name,
    };
  }

  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  if (!picker) {
    throw new Error(
      'Je browser ondersteunt geen directe mapkoppeling. Gebruik Chrome of Edge, of download de .zip-bundel.',
    );
  }

  try {
    return await picker({id: 'obsidian-vault', mode: 'readwrite'});
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Mapselectie geannuleerd.');
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      throw new Error('IFRAME_BLOCKED');
    }
    throw err;
  }
}

/**
 * Recursively scans an Obsidian vault directory for existing .md note titles
 * (skipping .obsidian / .git / .trash folders) up to safe limits.
 */
export async function scanObsidianDirectory(
  baseDir: ConnectedDirectory,
  maxDepth = 5,
  maxNotes = 2500,
): Promise<string[]> {
  if (isDesktopDirectoryHandle(baseDir)) {
    if (!window.wikikluisDesktop?.scanDirectory) {
      throw new Error('Desktop-mapscan is niet beschikbaar.');
    }
    return window.wikikluisDesktop.scanDirectory(baseDir.path);
  }

  const titles = new Set<string>();

  async function walk(dir: FileSystemDirectoryHandle, depth: number): Promise<void> {
    if (depth > maxDepth || titles.size >= maxNotes) return;

    const entries = (dir as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    }).values();

    for await (const entry of entries) {
      if (titles.size >= maxNotes) break;
      if (entry.name.startsWith('.')) continue;

      if (entry.kind === 'file') {
        if (entry.name.toLowerCase().endsWith('.md')) {
          const baseName = entry.name.slice(0, -3).trim();
          if (baseName && !baseName.startsWith('_Overzicht') && !baseName.startsWith('00 - ')) {
            titles.add(baseName);
          }
        }
      } else if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, depth + 1);
      }
    }
  }

  await walk(baseDir, 0);
  return Array.from(titles);
}

export async function writeVaultToConnectedDirectory(
  baseDir: ConnectedDirectory,
  vault: VaultResult,
  allVaults: VaultResult[],
  options?: {useSubfolder?: boolean; skipExisting?: boolean},
): Promise<{filesWritten: number; filesSkipped: number}> {
  const useSubfolder = options?.useSubfolder ?? true;
  const skipExisting = options?.skipExisting ?? true;

  if (isDesktopDirectoryHandle(baseDir)) {
    if (!window.wikikluisDesktop?.writeVaultToDirectory) {
      throw new Error('Desktop-mapschrijven is niet beschikbaar.');
    }
    return window.wikikluisDesktop.writeVaultToDirectory({
      dirPath: baseDir.path,
      rootFolder: vault.rootFolder,
      files: vault.files.map((f) => ({
        path: f.path,
        content: f.content,
        skippedExisting: f.skippedExisting,
      })),
      masterIndexMd:
        allVaults.length > 0 ? buildMasterIndexMarkdown(allVaults) : null,
      useSubfolder,
      skipExisting,
    });
  }

  const wikiRoot = useSubfolder
    ? await baseDir.getDirectoryHandle('Wikipedia NL', {create: true})
    : baseDir;

  const topicDir = await wikiRoot.getDirectoryHandle(vault.rootFolder, {
    create: true,
  });

  let filesWritten = 0;
  let filesSkipped = 0;

  for (const file of vault.files) {
    if (skipExisting && file.skippedExisting) {
      filesSkipped += 1;
      continue;
    }

    const segments = file.path.split('/').filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;

    let currentDir = topicDir;
    for (const dirSegment of segments) {
      currentDir = await currentDir.getDirectoryHandle(dirSegment, {
        create: true,
      });
    }

    const fileHandle = await currentDir.getFileHandle(fileName, {create: true});
    const writable = await fileHandle.createWritable();
    await writable.write(file.content);
    await writable.close();
    filesWritten += 1;
  }

  if (allVaults.length > 0) {
    const mocHandle = await wikiRoot.getFileHandle(
      '00 - Wikipedia Hoofdoverzicht (MOC).md',
      {create: true},
    );
    const mocWritable = await mocHandle.createWritable();
    await mocWritable.write(buildMasterIndexMarkdown(allVaults));
    await mocWritable.close();
  }

  return {filesWritten, filesSkipped};
}

export interface ScannedNoteMeta {
  path: string;
  title: string;
  folder: string;
  wordCount: number;
  byteSize: number;
  lastModified: number;
  outgoingLinks: string[];
  incomingCount: number;
  tags: string[];
  excerpt: string;
  content: string;
}

export interface ObsidianVaultAnalytics {
  vaultName: string;
  sourceKind: 'directory-handle' | 'uploaded-folder' | 'generated-bundle';
  scannedAt: number;
  totalNotes: number;
  totalFolders: number;
  totalBytes: number;
  totalWords: number;
  totalWikilinks: number;
  totalTags: number;
  mocCount: number;
  orphanCount: number;
  connectedRatio: number;
  healthScore: number;
  topFolders: Array<{name: string; count: number; percent: number}>;
  topTags: Array<{tag: string; count: number}>;
  topHubs: ScannedNoteMeta[];
  recentNotes: ScannedNoteMeta[];
  notes: ScannedNoteMeta[];
}

interface RawNoteInput {
  path: string;
  name: string;
  content: string;
  byteSize: number;
  lastModified: number;
}

function parseNoteMetadata(raw: RawNoteInput): Omit<ScannedNoteMeta, 'incomingCount'> {
  const cleanTitle = raw.name.replace(/\.md$/i, '').trim() || raw.path;
  const parts = raw.path.split('/').filter(Boolean);
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Hoofdmap';

  const bodyWithoutFrontmatter = raw.content.replace(/^---[\s\S]*?---\s*/, '');
  const words = bodyWithoutFrontmatter
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const linkSet = new Set<string>();
  const linkRegex = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(raw.content)) !== null) {
    const target = match[1].trim();
    if (target && target.toLowerCase() !== cleanTitle.toLowerCase()) {
      linkSet.add(target);
    }
  }

  const tagSet = new Set<string>();
  const frontmatterMatch = raw.content.match(/^---\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const fmTagsMatch = frontmatterMatch[1].match(/tags:\s*\[([^\]]+)\]/i);
    if (fmTagsMatch) {
      fmTagsMatch[1]
        .split(',')
        .map((t) => t.trim().replace(/^["'#]+|["']+$/g, ''))
        .filter(Boolean)
        .forEach((t) => tagSet.add(t));
    }
  }
  const inlineTagRegex = /(?:^|\s)#([A-Za-zÀ-ÖØ-öø-ÿ0-9/_-]{2,32})/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = inlineTagRegex.exec(bodyWithoutFrontmatter)) !== null) {
    tagSet.add(tagMatch[1]);
  }

  const plainLines = bodyWithoutFrontmatter
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/[*_`>\[\]]/g, '').trim())
    .filter((l) => l.length >= 20);
  const excerpt = (plainLines[0] || '').slice(0, 140);

  return {
    path: raw.path,
    title: cleanTitle,
    folder,
    wordCount: words.length,
    byteSize: raw.byteSize,
    lastModified: raw.lastModified,
    outgoingLinks: Array.from(linkSet),
    tags: Array.from(tagSet),
    excerpt,
    content: raw.content,
  };
}

function buildAnalyticsFromRawNotes(
  vaultName: string,
  sourceKind: ObsidianVaultAnalytics['sourceKind'],
  rawNotes: RawNoteInput[],
): ObsidianVaultAnalytics {
  const parsed = rawNotes.map(parseNoteMetadata);
  const incomingCounts = new Map<string, number>();

  for (const note of parsed) {
    for (const target of note.outgoingLinks) {
      const key = target.toLowerCase();
      incomingCounts.set(key, (incomingCounts.get(key) || 0) + 1);
    }
  }

  const notes: ScannedNoteMeta[] = parsed.map((n) => ({
    ...n,
    incomingCount: incomingCounts.get(n.title.toLowerCase()) || 0,
  }));

  const folderCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();
  let totalBytes = 0;
  let totalWords = 0;
  let totalWikilinks = 0;
  let mocCount = 0;
  let orphanCount = 0;

  for (const n of notes) {
    totalBytes += n.byteSize;
    totalWords += n.wordCount;
    totalWikilinks += n.outgoingLinks.length;

    const topFolder = n.folder.split('/')[0] || 'Hoofdmap';
    folderCounts.set(topFolder, (folderCounts.get(topFolder) || 0) + 1);

    for (const t of n.tags) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }

    if (
      n.title.startsWith('00 -') ||
      n.title.startsWith('_Overzicht') ||
      n.outgoingLinks.length >= 10
    ) {
      mocCount += 1;
    }

    if (n.outgoingLinks.length === 0 && n.incomingCount === 0) {
      orphanCount += 1;
    }
  }

  const totalNotes = notes.length;
  const connectedCount = Math.max(0, totalNotes - orphanCount);
  const connectedRatio =
    totalNotes > 0 ? Math.round((connectedCount / totalNotes) * 100) : 0;

  const avgLinksPerNote = totalNotes > 0 ? totalWikilinks / totalNotes : 0;
  const avgWordsPerNote = totalNotes > 0 ? totalWords / totalNotes : 0;
  const healthScore =
    totalNotes === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            connectedRatio * 0.52 +
              Math.min(25, avgLinksPerNote * 6) +
              Math.min(15, avgWordsPerNote / 18) +
              (mocCount > 0 ? 8 : 0),
          ),
        );

  const topFolders = Array.from(folderCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([name, count]) => ({
      name,
      count,
      percent: totalNotes > 0 ? Math.round((count / totalNotes) * 100) : 0,
    }));

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([tag, count]) => ({tag, count}));

  const topHubs = [...notes]
    .sort(
      (a, b) =>
        b.incomingCount +
        b.outgoingLinks.length -
        (a.incomingCount + a.outgoingLinks.length),
    )
    .slice(0, 6);

  const recentNotes = [...notes]
    .sort((a, b) => b.lastModified - a.lastModified)
    .slice(0, 8);

  return {
    vaultName,
    sourceKind,
    scannedAt: Date.now(),
    totalNotes,
    totalFolders: new Set(notes.map((n) => n.folder)).size,
    totalBytes,
    totalWords,
    totalWikilinks,
    totalTags: tagCounts.size,
    mocCount,
    orphanCount,
    connectedRatio,
    healthScore,
    topFolders,
    topTags,
    topHubs,
    recentNotes,
    notes,
  };
}

export async function analyzeObsidianDirectory(
  baseDir: ConnectedDirectory,
  maxDepth = 5,
  maxReadNotes = 750,
): Promise<ObsidianVaultAnalytics> {
  if (isDesktopDirectoryHandle(baseDir)) {
    if (!window.wikikluisDesktop?.analyzeDirectory) {
      throw new Error('Desktop-kluisanalyse is niet beschikbaar.');
    }
    const res = await window.wikikluisDesktop.analyzeDirectory(baseDir.path);
    return buildAnalyticsFromRawNotes(
      res.vaultName,
      'directory-handle',
      res.rawNotes,
    );
  }

  const rawNotes: RawNoteInput[] = [];

  async function walk(
    dir: FileSystemDirectoryHandle,
    prefix: string,
    depth: number,
  ): Promise<void> {
    if (depth > maxDepth || rawNotes.length >= maxReadNotes) return;
    const entries = (dir as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    }).values();

    for await (const entry of entries) {
      if (rawNotes.length >= maxReadNotes) break;
      if (entry.name.startsWith('.')) continue;

      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.md')) {
        try {
          const file = await (entry as FileSystemFileHandle).getFile();
          const content = file.size <= 350_000 ? await file.text() : '';
          rawNotes.push({
            path: relPath,
            name: entry.name,
            content,
            byteSize: file.size,
            lastModified: file.lastModified || Date.now(),
          });
        } catch {
          // Skip unreadable file handle
        }
      } else if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, relPath, depth + 1);
      }
    }
  }

  await walk(baseDir, '', 0);
  return buildAnalyticsFromRawNotes(baseDir.name, 'directory-handle', rawNotes);
}

export async function analyzeUploadedVaultFiles(
  fileList: FileList,
  maxReadNotes = 750,
): Promise<ObsidianVaultAnalytics> {
  const mdFiles = Array.from(fileList)
    .filter((f) => {
      const rel = f.webkitRelativePath || f.name;
      return (
        f.name.toLowerCase().endsWith('.md') &&
        !rel.split('/').some((seg) => seg.startsWith('.'))
      );
    })
    .slice(0, maxReadNotes);

  const firstPath = mdFiles[0]?.webkitRelativePath || '';
  const vaultName = firstPath.includes('/')
    ? firstPath.split('/')[0]
    : 'Obsidian Kluis';

  const rawNotes: RawNoteInput[] = await Promise.all(
    mdFiles.map(async (f) => {
      const rel = f.webkitRelativePath || f.name;
      const strippedPath = rel.includes('/')
        ? rel.split('/').slice(1).join('/')
        : rel;
      const content = f.size <= 350_000 ? await f.text() : '';
      return {
        path: strippedPath,
        name: f.name,
        content,
        byteSize: f.size,
        lastModified: f.lastModified || Date.now(),
      };
    }),
  );

  return buildAnalyticsFromRawNotes(vaultName, 'uploaded-folder', rawNotes);
}

export function analyzeGeneratedVaults(vaults: VaultResult[]): ObsidianVaultAnalytics {
  const now = Date.now();
  const rawNotes: RawNoteInput[] = [];
  for (const v of vaults) {
    for (const f of v.files) {
      rawNotes.push({
        path: `${v.rootFolder}/${f.path}`,
        name: f.name,
        content: f.content,
        byteSize: f.byteSize,
        lastModified: now,
      });
    }
  }
  const vaultName =
    vaults.length === 1 ? vaults[0].topic : `WikiKluis Bundel (${vaults.length})`;
  return buildAnalyticsFromRawNotes(vaultName, 'generated-bundle', rawNotes);
}

export function buildObsidianDashboardMarkdown(
  analytics: ObsidianVaultAnalytics,
): string {
  const today = new Date().toISOString().slice(0, 10);
  const readingHours = Math.max(1, Math.round(analytics.totalWords / 12000));

  const lines = [
    '---',
    `titel: "${analytics.vaultName} — Kluis Dashboard"`,
    'cssclasses: ["dashboard"]',
    `bijgewerkt: "${today}"`,
    `notities: ${analytics.totalNotes}`,
    `gezondheid: ${analytics.healthScore}`,
    '---',
    '',
    `# ${analytics.vaultName} — Obsidian Dashboard`,
    '',
    `> Overzicht gegenereerd met **WikiKluis** op ${today}.`,
    '',
    '## Kernstatistieken',
    '',
    `| Onderdeel | Waarde |`,
    `| :--- | :--- |`,
    `| Totaal notities | **${analytics.totalNotes}** (${analytics.totalFolders} mappen) |`,
    `| Woorden & leestijd | **${analytics.totalWords.toLocaleString('nl-NL')}** woorden (~${readingHours} uur lezen) |`,
    `| Kennisverbindingen | **${analytics.totalWikilinks}** \`[[wikilinks]]\` (${analytics.connectedRatio}% gekoppeld) |`,
    `| Kluisgezondheid | **${analytics.healthScore}/100** |`,
    `| Bestandsgrootte | **${formatBytes(analytics.totalBytes)}** |`,
    '',
    '## Belangrijkste Kennis-Hubs',
    '',
    ...(analytics.topHubs.length > 0
      ? analytics.topHubs.map(
          (hub) =>
            `- [[${hub.title}]] — ${hub.incomingCount + hub.outgoingLinks.length} koppelingen (${hub.wordCount} woorden)`,
        )
      : ['- Nog geen gekoppelde notities gevonden.']),
    '',
    '## Mappenverdeling',
    '',
    ...analytics.topFolders.map(
      (f) => `- **${f.name}**: ${f.count} notities (${f.percent}%)`,
    ),
    '',
    ...(analytics.topTags.length > 0
      ? [
          '## Veelgebruikte Tags',
          '',
          analytics.topTags.map((t) => `#${t.tag} (${t.count})`).join(' · '),
          '',
        ]
      : []),
    '## Recent Bijgewerkt',
    '',
    ...analytics.recentNotes.map((n) => `- [[${n.title}]] · *${n.folder}*`),
    '',
  ];

  return lines.join('\n');
}

export async function writeMarkdownFileToVaultRoot(
  baseDir: ConnectedDirectory,
  fileName: string,
  content: string,
): Promise<void> {
  if (isDesktopDirectoryHandle(baseDir)) {
    if (!window.wikikluisDesktop?.writeRootMarkdown) {
      throw new Error('Desktop-bestand schrijven is niet beschikbaar.');
    }
    await window.wikikluisDesktop.writeRootMarkdown({
      dirPath: baseDir.path,
      fileName,
      content,
    });
    return;
  }

  const fileHandle = await baseDir.getFileHandle(fileName, {create: true});
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}
