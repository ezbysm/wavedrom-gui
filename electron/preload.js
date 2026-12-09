const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
    open: () => ipcRenderer.invoke('file:open'),
    save: (path, text) => ipcRenderer.invoke('file:save', path, text),
    saveAs: (opts) => ipcRenderer.invoke('file:saveAs', opts),
    initialFile: () => ipcRenderer.invoke('file:initial'),
    setState: (st) => ipcRenderer.send('app:state', st),
    closeNow: () => ipcRenderer.send('app:close-now'),
    onCommand: (cb) => ipcRenderer.on('cmd', (_e, c, arg) => cb(c, arg))
});
