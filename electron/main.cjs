const {app, BrowserWindow, Menu, dialog, shell} = require('electron');
const path = require('node:path');

const DEFAULT_APP_URL =
  'https://ais-pre-v6xywugwayrslzlvgd2smd-945069459750.europe-west2.run.app';

function resolveTargetUrl() {
  const raw = (process.env.WIKIKLUIS_URL || DEFAULT_APP_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback to default URL
  }
  return DEFAULT_APP_URL;
}

const APP_URL = resolveTargetUrl();
const APP_ORIGIN = new URL(APP_URL).origin;

let mainWindow = null;

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createWindow() {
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

  // Allow File System Access API & clipboard inside the trusted app origin
  mainWindow.webContents.session.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      const url = webContents.getURL();
      const allowed =
        url.startsWith(APP_ORIGIN) &&
        (permission === 'clipboard-read' ||
          permission === 'clipboard-sanitized-write');
      callback(allowed);
    },
  );

  // Open external links (Wikipedia, Obsidian URIs, docs) safely outside the Electron shell
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    if (url.startsWith('obsidian://') || isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(APP_ORIGIN) || url.startsWith('file://')) {
      return;
    }
    event.preventDefault();
    if (url.startsWith('obsidian://') || isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, _errorDescription, validatedURL) => {
      // -3 is ERR_ABORTED (ignored when navigating intentionally)
      if (errorCode === -3) return;
      if (validatedURL && validatedURL.startsWith(APP_ORIGIN)) {
        void mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
          query: {target: APP_URL},
        });
      }
    },
  );

  const menuTemplate = [
    {
      label: 'Bestand',
      submenu: [
        {
          label: 'Vernieuwen',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) {
              void mainWindow.loadURL(APP_URL);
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
              message: 'Offline gebruik & internetverbinding',
              detail:
                'Eerder opgeslagen kluizen in je browser of lokale Obsidian-map kun je offline lezen, doorzoeken, oefenen (Studiemodus) en exporteren.\n\nVoor het ophalen van nieuwe Wikipedia NL-artikelen, Vandaag op Wikipedia NL en AI-onderwerpsuggesties is wel een actieve internetverbinding vereist.',
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));
  void mainWindow.loadURL(APP_URL);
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

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
