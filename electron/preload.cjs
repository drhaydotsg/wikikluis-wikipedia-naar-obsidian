const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('wikikluisDesktop', {
  isDesktop: true,
  pickDirectory: () => ipcRenderer.invoke('wikikluis:pick-directory'),
  verifyDirectory: (dirPath) =>
    ipcRenderer.invoke('wikikluis:verify-directory', dirPath),
  scanDirectory: (dirPath) =>
    ipcRenderer.invoke('wikikluis:scan-directory', dirPath),
  analyzeDirectory: (dirPath) =>
    ipcRenderer.invoke('wikikluis:analyze-directory', dirPath),
  writeVaultToDirectory: (payload) =>
    ipcRenderer.invoke('wikikluis:write-vault', payload),
  writeRootMarkdown: (payload) =>
    ipcRenderer.invoke('wikikluis:write-root-markdown', payload),
});
