const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  nativeImage,
  shell,
} = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const PREFERRED_PORTS = [43120, 43121, 43122, 0];

let mainWindow = null;
let activeServer = null;
let localOrigin = null;
let localUrl = null;
let authorizedFoldersCache = null;

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getAuthorizedFoldersFile() {
  return path.join(app.getPath('userData'), 'authorized-folders.json');
}

function loadAuthorizedFolders() {
  if (authorizedFoldersCache) return authorizedFoldersCache;
  const set = new Set();
  try {
    const file = getAuthorizedFoldersFile();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (typeof p === 'string' && p.trim()) {
            set.add(path.resolve(p));
          }
        }
      }
    }
  } catch {
    // Ignore corrupt cache file
  }
  authorizedFoldersCache = set;
  return set;
}

function authorizeFolder(dirPath) {
  const resolved = path.resolve(dirPath);
  const set = loadAuthorizedFolders();
  set.add(resolved);
  try {
    fs.mkdirSync(app.getPath('userData'), {recursive: true});
    fs.writeFileSync(
      getAuthorizedFoldersFile(),
      JSON.stringify(Array.from(set), null, 2),
      'utf8',
    );
  } catch {
    // Non-fatal
  }
  return resolved;
}

function assertAuthorizedFolder(dirPath) {
  if (typeof dirPath !== 'string' || !dirPath.trim()) {
    throw new Error('Ongeldig mappad.');
  }
  const resolved = path.resolve(dirPath);
  const set = loadAuthorizedFolders();
  if (!set.has(resolved)) {
    throw new Error(
      'Deze map is niet geautoriseerd. Kies de map opnieuw via Koppel Obsidian-map.',
    );
  }
  return resolved;
}

function sanitizeRelativeSegments(relPath) {
  const parts = String(relPath || '')
    .split(/[\\/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error('Leeg bestandspad.');
  }
  for (const part of parts) {
    if (part === '.' || part === '..') {
      throw new Error('Ongeldig relatieve padverwijzing.');
    }
  }
  return parts;
}

function ensureInsideBase(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Bestandspad valt buiten de gekoppelde kluismap.');
  }
  return resolvedTarget;
}

function resolveAppDistPaths() {
  const baseDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app-dist')
    : path.join(__dirname, 'app-dist');

  return {
    baseDir,
    serverBundlePath: path.join(baseDir, 'server.cjs'),
    distDir: path.join(baseDir, 'dist'),
  };
}

function resolveAppIcon() {
  const buildDir = app.isPackaged
    ? path.join(process.resourcesPath, 'build')
    : path.join(__dirname, 'build');

  for (const candidate of [
    path.join(buildDir, 'icon.png'),
    path.join(buildDir, 'icon.ico'),
    path.join(__dirname, 'build', 'icon.png'),
    path.join(__dirname, 'build', 'icon.ico'),
  ]) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        return img;
      }
    }
  }
  return undefined;
}

async function startEmbeddedServer() {
  process.env.NODE_ENV = 'production';
  process.env.WIKIKLUIS_EMBEDDED = '1';
  process.env.WIKIKLUIS_DESKTOP = '1';

  const {serverBundlePath, distDir} = resolveAppDistPaths();
  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(
      `De ingebouwde serverbundel ontbreekt (${serverBundlePath}). Bouw de .exe opnieuw via GitHub Actions.`,
    );
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(
      `De ingebouwde app-bestanden ontbreken (${distDir}). Bouw de .exe opnieuw via GitHub Actions.`,
    );
  }

  const serverModule = require(serverBundlePath);
  if (typeof serverModule.startServer !== 'function') {
    throw new Error('De ingebouwde WikiKluis-server kon niet worden geïnitialiseerd.');
  }

  let lastError = null;
  for (const port of PREFERRED_PORTS) {
    try {
      const started = await serverModule.startServer({
        host: '127.0.0.1',
        port,
        distDir,
        skipViteDev: true,
      });
      activeServer = started;
      localOrigin = `http://127.0.0.1:${started.port}`;
      localUrl = `${localOrigin}/`;
      return;
    } catch (err) {
      lastError = err;
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Kon geen vrije lokale poort vinden voor WikiKluis.');
}

function loadErrorScreen(errorMessage) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  void mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
    query: {
      ...(localUrl ? {target: localUrl} : {}),
      ...(errorMessage ? {error: errorMessage} : {}),
    },
  });
}

function registerDesktopIpcHandlers() {
  ipcMain.handle('wikikluis:pick-directory', async () => {
    const win =
      mainWindow && !mainWindow.isDestroyed()
        ? mainWindow
        : BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Kies je Obsidian-kluismap',
      buttonLabel: 'Map koppelen',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return null;
    }
    const chosen = authorizeFolder(res.filePaths[0]);
    return {
      path: chosen,
      name: path.basename(chosen) || chosen,
    };
  });

  ipcMain.handle('wikikluis:verify-directory', async (_event, dirPath) => {
    try {
      const resolved = assertAuthorizedFolder(dirPath);
      const stat = await fsp.stat(resolved);
      if (!stat.isDirectory()) return null;
      return {
        path: resolved,
        name: path.basename(resolved) || resolved,
      };
    } catch {
      return null;
    }
  });

  ipcMain.handle('wikikluis:scan-directory', async (_event, dirPath) => {
    const baseDir = assertAuthorizedFolder(dirPath);
    const titles = new Set();
    const maxDepth = 5;
    const maxNotes = 2500;

    async function walk(currentDir, depth) {
      if (depth > maxDepth || titles.size >= maxNotes) return;
      let entries = [];
      try {
        entries = await fsp.readdir(currentDir, {withFileTypes: true});
      } catch {
        return;
      }

      for (const entry of entries) {
        if (titles.size >= maxNotes) break;
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          const baseName = entry.name.slice(0, -3).trim();
          if (
            baseName &&
            !baseName.startsWith('_Overzicht') &&
            !baseName.startsWith('00 - ')
          ) {
            titles.add(baseName);
          }
        } else if (entry.isDirectory()) {
          await walk(fullPath, depth + 1);
        }
      }
    }

    await walk(baseDir, 0);
    return Array.from(titles);
  });

  ipcMain.handle('wikikluis:analyze-directory', async (_event, dirPath) => {
    const baseDir = assertAuthorizedFolder(dirPath);
    const rawNotes = [];
    const maxDepth = 5;
    const maxReadNotes = 750;

    async function walk(currentDir, prefix, depth) {
      if (depth > maxDepth || rawNotes.length >= maxReadNotes) return;
      let entries = [];
      try {
        entries = await fsp.readdir(currentDir, {withFileTypes: true});
      } catch {
        return;
      }

      for (const entry of entries) {
        if (rawNotes.length >= maxReadNotes) break;
        if (entry.name.startsWith('.')) continue;
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        const fullPath = path.join(currentDir, entry.name);

        if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          try {
            const stat = await fsp.stat(fullPath);
            const content =
              stat.size <= 350_000 ? await fsp.readFile(fullPath, 'utf8') : '';
            rawNotes.push({
              path: relPath,
              name: entry.name,
              content,
              byteSize: stat.size,
              lastModified: stat.mtimeMs || Date.now(),
            });
          } catch {
            // Skip unreadable note
          }
        } else if (entry.isDirectory()) {
          await walk(fullPath, relPath, depth + 1);
        }
      }
    }

    await walk(baseDir, '', 0);
    return {
      vaultName: path.basename(baseDir) || 'Obsidian Kluis',
      rawNotes,
    };
  });

  ipcMain.handle('wikikluis:write-vault', async (_event, payload) => {
    const baseDir = assertAuthorizedFolder(payload?.dirPath);
    const useSubfolder = payload?.useSubfolder !== false;
    const skipExisting = payload?.skipExisting !== false;
    const rootFolderSegments = sanitizeRelativeSegments(payload?.rootFolder);

    const wikiRoot = useSubfolder
      ? ensureInsideBase(baseDir, path.join(baseDir, 'Wikipedia NL'))
      : baseDir;
    const topicDir = ensureInsideBase(
      wikiRoot,
      path.join(wikiRoot, ...rootFolderSegments),
    );
    await fsp.mkdir(topicDir, {recursive: true});

    let filesWritten = 0;
    let filesSkipped = 0;
    const files = Array.isArray(payload?.files) ? payload.files : [];

    for (const file of files) {
      if (skipExisting && file?.skippedExisting) {
        filesSkipped += 1;
        continue;
      }
      const segs = sanitizeRelativeSegments(file?.path);
      const targetPath = ensureInsideBase(topicDir, path.join(topicDir, ...segs));
      await fsp.mkdir(path.dirname(targetPath), {recursive: true});
      await fsp.writeFile(targetPath, String(file?.content ?? ''), 'utf8');
      filesWritten += 1;
    }

    if (typeof payload?.masterIndexMd === 'string' && payload.masterIndexMd) {
      const mocPath = ensureInsideBase(
        wikiRoot,
        path.join(wikiRoot, '00 - Wikipedia Hoofdoverzicht (MOC).md'),
      );
      await fsp.mkdir(path.dirname(mocPath), {recursive: true});
      await fsp.writeFile(mocPath, payload.masterIndexMd, 'utf8');
    }

    return {filesWritten, filesSkipped};
  });

  ipcMain.handle('wikikluis:write-root-markdown', async (_event, payload) => {
    const baseDir = assertAuthorizedFolder(payload?.dirPath);
    const safeName = path.basename(String(payload?.fileName || '').trim());
    if (!safeName || safeName === '.' || safeName === '..') {
      throw new Error('Ongeldige bestandsnaam.');
    }
    const targetPath = ensureInsideBase(baseDir, path.join(baseDir, safeName));
    await fsp.writeFile(targetPath, String(payload?.content ?? ''), 'utf8');
  });
}

function createWindow(startupError = '') {
  const windowIcon = resolveAppIcon();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: 'WikiKluis — Wikipedia naar Obsidian',
    backgroundColor: '#111318',
    ...(windowIcon ? {icon: windowIcon} : {}),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  if (windowIcon && typeof mainWindow.setIcon === 'function') {
    mainWindow.setIcon(windowIcon);
  }

  // Allow clipboard inside the local embedded origin
  mainWindow.webContents.session.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      let matchesLocal = false;
      try {
        matchesLocal =
          Boolean(localOrigin) &&
          new URL(webContents.getURL()).origin === localOrigin;
      } catch {
        matchesLocal = false;
      }
      const allowed =
        matchesLocal &&
        (permission === 'clipboard-read' ||
          permission === 'clipboard-sanitized-write');
      callback(allowed);
    },
  );

  // Open external links (Wikipedia, Obsidian URIs) safely outside the Electron shell
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    if (url.startsWith('obsidian://') || isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) {
      return;
    }
    try {
      if (localOrigin && new URL(url).origin === localOrigin) {
        return;
      }
    } catch {
      // Block malformed URLs from navigating in-app
    }
    event.preventDefault();
    if (url.startsWith('obsidian://') || isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL) => {
      if (errorCode === -3) return; // ERR_ABORTED
      let isLocalTarget = !validatedURL;
      if (validatedURL && localOrigin) {
        try {
          isLocalTarget = new URL(validatedURL).origin === localOrigin;
        } catch {
          isLocalTarget = false;
        }
      }
      if (isLocalTarget) {
        loadErrorScreen(
          errorDescription
            ? `Kon lokaal venster niet laden (${errorDescription}).`
            : 'Kon het lokale WikiKluis-venster niet laden.',
        );
      }
    },
  );

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    loadErrorScreen(`Het app-venster is onverwacht gestopt (${details.reason}).`);
  });

  const menuTemplate = [
    {
      label: 'Bestand',
      submenu: [
        {
          label: 'Vernieuwen',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (!mainWindow) return;
            if (localUrl) {
              void mainWindow.loadURL(localUrl);
            } else {
              mainWindow.reload();
            }
          },
        },
        {type: 'separator'},
        {
          label: 'Afsluiten',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Offline-disclaimer & info',
          click: () => {
            if (!mainWindow) return;
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'WikiKluis — Offline-disclaimer',
              message: 'Zelfstandige desktop-app & internetgebruik',
              detail:
                'WikiKluis draait zelfstandig op je eigen Windows-pc. Eerder opgeslagen kluizen en gekoppelde lokale Obsidian-mappen kun je offline lezen, doorzoeken, oefenen (Studiemodus), in de Kennisgraaf bekijken en exporteren.\n\nMet een actieve internetverbinding haal je live nieuwe Nederlandse Wikipedia-artikelen, Vandaag op Wikipedia NL en onderwerpsuggesties op.',
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  if (startupError || !localUrl) {
    loadErrorScreen(startupError || 'Lokale server niet beschikbaar.');
  } else {
    void mainWindow.loadURL(localUrl);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  if (typeof app.setAppUserModelId === 'function') {
    app.setAppUserModelId('app.wikikluis.desktop');
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    registerDesktopIpcHandlers();

    let startupError = '';
    try {
      await startEmbeddedServer();
    } catch (err) {
      startupError =
        err instanceof Error
          ? err.message
          : 'Kon de lokale WikiKluis-server niet opstarten.';
    }

    createWindow(startupError);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow(startupError);
      }
    });
  });

  app.on('will-quit', () => {
    if (activeServer && typeof activeServer.close === 'function') {
      void activeServer.close().catch(() => {});
      activeServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
