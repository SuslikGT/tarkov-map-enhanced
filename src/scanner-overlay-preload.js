'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ov', {
  onShow: (cb) => ipcRenderer.on('scanner:show', (_e, p) => cb(p))
});
