import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('telhadoAPI', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  saveState: (partial) => ipcRenderer.invoke('app:save-state', partial),
  listStickers: () => ipcRenderer.invoke('app:list-stickers'),
  openStickersFolder: () => ipcRenderer.invoke('app:open-stickers-folder'),
  upscalePisa: (buffer, onProgress) => {
    const listener = (_e, pct) => { if (onProgress) onProgress(pct) }
    ipcRenderer.on('ai:upscale-progress', listener)
    return ipcRenderer.invoke('ai:upscale-pisa', buffer)
      .finally(() => ipcRenderer.removeListener('ai:upscale-progress', listener))
  },
  upscaleNative: (buffer, onProgress) => {
    const listener = (_e, pct) => { if (onProgress) onProgress(pct) }
    ipcRenderer.on('ai:upscale-progress', listener)
    return ipcRenderer.invoke('ai:upscale-native', buffer)
      .finally(() => ipcRenderer.removeListener('ai:upscale-progress', listener))
  }
})
