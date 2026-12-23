import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('telhadoAPI', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  saveState: (partial) => ipcRenderer.invoke('app:save-state', partial),
  listStickers: () => ipcRenderer.invoke('app:list-stickers'),
  openStickersFolder: () => ipcRenderer.invoke('app:open-stickers-folder')
})
