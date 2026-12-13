const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadGameData: () => ipcRenderer.invoke('data:game'),
  readSvg: (file) => ipcRenderer.invoke('map:readSvg', file),
  loadMapsFull: () => ipcRenderer.invoke('data:mapsFull'),
  loadTasksFull: () => ipcRenderer.invoke('data:tasksFull'),
  loadQuestTree: () => ipcRenderer.invoke('data:questTree'),
  markerUrl: (file) => ipcRenderer.invoke('assets:marker', file),

  standLoad: () => ipcRenderer.invoke('stand:load'),
  standPrices: (force) => ipcRenderer.invoke('stand:prices', force),
  standIcon: (id) => ipcRenderer.invoke('stand:icon', id),

  mapsDir: () => ipcRenderer.invoke('maps:dir'),
  mapsStatus: (files) => ipcRenderer.invoke('maps:status', files),
  mapsDownload: (files) => ipcRenderer.invoke('maps:download', files),
  mapsRaster: (file) => ipcRenderer.invoke('maps:raster', file),
  questImage: (url) => ipcRenderer.invoke('quest:image', url),
  onMapsProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('maps:progress', h);
    return () => ipcRenderer.removeListener('maps:progress', h);
  },

  settingsAll: () => ipcRenderer.invoke('settings:all'),
  settingsSet: (patch) => ipcRenderer.invoke('settings:set', patch),
  setUiScale: (scale) => ipcRenderer.invoke('app:setUiScale', scale),

  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  startWatch: (dir) => ipcRenderer.invoke('screenshots:start', dir),
  stopWatch: () => ipcRenderer.invoke('screenshots:stop'),
  rescan: (dir) => ipcRenderer.invoke('screenshots:rescan', dir),
  deleteAll: (dir) => ipcRenderer.invoke('screenshots:deleteAll', dir),

  onScreenshots: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('screenshots:update', handler);
    return () => ipcRenderer.removeListener('screenshots:update', handler);
  },

  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  openExternal: (u) => ipcRenderer.invoke('shell:openExternal', u),

  appVersion: () => ipcRenderer.invoke('app:version'),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  checkUpdatesAuto: () => ipcRenderer.invoke('app:checkUpdatesAuto'),
  ttSync: (token) => ipcRenderer.invoke('tt:sync', token),
  scannerSetEnabled: (v) => ipcRenderer.invoke('scanner:set-enabled', v),
  scannerToggle: () => ipcRenderer.invoke('scanner:toggle'),
  scannerCaptureBinding: () => ipcRenderer.invoke('scanner:capture-binding'),
  scannerScan: () => ipcRenderer.invoke('scanner:scan'),
  scannerClear: () => ipcRenderer.invoke('scanner:clear'),
  scannerStatus: () => ipcRenderer.invoke('scanner:status'),
  diagReport: () => ipcRenderer.invoke('diag:report'),
  diagSave: () => ipcRenderer.invoke('diag:save'),
  diagCopy: () => ipcRenderer.invoke('diag:copy'),
  diagOpenIssue: () => ipcRenderer.invoke('diag:open-issue'),
  diagRecord: (name, data) => ipcRenderer.invoke('diag:record', name, data),
  diagCount: (name) => ipcRenderer.invoke('diag:count', name),
  downloadUpdate: (url) => ipcRenderer.invoke('app:downloadUpdate', url),
  installUpdate: (file) => ipcRenderer.invoke('app:installUpdate', file),
  onAutoUpdate: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('update:auto', h);
    return () => ipcRenderer.removeListener('update:auto', h);
  },
  onUpdateProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('update:progress', h);
    return () => ipcRenderer.removeListener('update:progress', h);
  }
});
