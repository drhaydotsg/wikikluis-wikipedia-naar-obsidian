const {app, BrowserWindow, Menu, dialog, shell} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PREFERRED_PORTS = [43120, 43121, 43122, 0];

let mainWindow = null;
let activeServer = null;
let localOrigin = null;
let localUrl = null;

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

function createWindow(startupError = '') {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: 'WikiKluis — Wikipedia naar Obsidian',
    backgroundColor: '#111318',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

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
                'WikiKluis draait zelfstandig op je eigen Windows-pc. Eerder opgeslagen kluizen en gekoppelde lokale Obsidian-mappen kun je offline lezen, doorzoeken, oefenen (Studiemodus), in de Kennisgraaf bekijken en exporteren.\n\nVoor het ophalen van nieuwe Nederlandse Wikipedia-artikelen, Vandaag op Wikipedia NL en onderwerpsuggesties is wel een actieve internetverbinding vereist.',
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
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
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
