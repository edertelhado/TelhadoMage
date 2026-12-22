import { defineStore } from 'pinia'
import { PRESET_FORMATS } from '../lib/presets.js'
import { defaultEdit, loadImageEl } from '../lib/renderPlacement.js'

const LS_KEY = 'telhado-mage-state'
const fileById = new Map() // File não entra no estado reativo

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// Padrões da folha (usados na abertura e no "Resetar tudo").
const DEFAULT_SHEET = {
  activeFormatId: 'btn-44',
  mode: 'sequential',
  marginMm: 5,
  gapMm: 3,
  cutOffsetMm: 0.6,
  guideMode: 'cut',       // o que aparece na pré-visualização em tela (só a tracejada)
  printVisibleGuide: false // tamanho visível também sai no papel? (padrão: não)
}

export const useAppStore = defineStore('app', {
  state: () => ({
    ready: false,
    customFormats: [],
    locale: 'pt-BR',
    images: [],
    selectedImageId: null,
    stickers: [],
    stickersDir: '',
    ...DEFAULT_SHEET
  }),

  getters: {
    allFormats: (s) => [...PRESET_FORMATS, ...s.customFormats],
    activeFormat: (s) => s.allFormats.find((f) => f.id === s.activeFormatId) || PRESET_FORMATS[1],
    // Há algo a resetar: imagens na folha ou qualquer ajuste fora do padrão.
    canReset: (s) =>
      s.images.length > 0 ||
      s.activeFormatId !== DEFAULT_SHEET.activeFormatId ||
      s.mode !== DEFAULT_SHEET.mode ||
      s.marginMm !== DEFAULT_SHEET.marginMm ||
      s.gapMm !== DEFAULT_SHEET.gapMm ||
      s.cutOffsetMm !== DEFAULT_SHEET.cutOffsetMm ||
      s.guideMode !== DEFAULT_SHEET.guideMode ||
      s.printVisibleGuide !== DEFAULT_SHEET.printVisibleGuide
  },

  actions: {
    async init() {
      let saved = null
      try {
        if (window.telhadoAPI) {
          saved = await window.telhadoAPI.getState()
          this.stickers = saved.stickers || []
          this.stickersDir = saved.stickersDir || ''
        } else {
          const raw = localStorage.getItem(LS_KEY)
          if (raw) saved = JSON.parse(raw)
        }
      } catch { saved = null }
      if (saved) {
        if (Array.isArray(saved.customFormats)) this.customFormats = saved.customFormats
        if (saved.locale) this.locale = saved.locale
      }
      this.ready = true
    },

    async persist() {
      // Clone puro: proxies reativos do Pinia não serializam pelo IPC do Electron.
      const payload = JSON.parse(JSON.stringify({ customFormats: this.customFormats, locale: this.locale }))
      try {
        if (window.telhadoAPI) await window.telhadoAPI.saveState(payload)
        else localStorage.setItem(LS_KEY, JSON.stringify(payload))
      } catch { /* persistência é melhor-esforço */ }
    },

    setLocale(locale) {
      this.locale = locale
      this.persist()
    },

    async reloadStickers() {
      try {
        if (window.telhadoAPI) this.stickers = await window.telhadoAPI.listStickers()
      } catch { /* sem backend */ }
      return this.stickers
    },

    async openStickersFolder() {
      try { if (window.telhadoAPI) await window.telhadoAPI.openStickersFolder() } catch { /* noop */ }
    },

    getFile(id) {
      return fileById.get(id) || null
    },

    async addImages(fileList) {
      const accepted = []
      const rejected = []
      for (const file of [...fileList]) {
        if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) { rejected.push(file); continue }
        accepted.push(file)
      }
      const created = []
      for (const file of accepted) {
        const id = uid()
        const url = URL.createObjectURL(file)
        let naturalWidth = 0
        let naturalHeight = 0
        try {
          const img = await loadImageEl(url)
          naturalWidth = img.naturalWidth
          naturalHeight = img.naturalHeight
        } catch { /* mantém 0 */ }
        fileById.set(id, file)
        const image = {
          id, name: file.name, url, naturalWidth, naturalHeight,
          // No modo manual o padrão é 1 cópia por imagem (sem preencher a folha);
          // nos demais modos, 0 = automático (preenche). O valor nasce automático
          // (copiesAuto) e deixa de ser ao sair do manual — ver imposition.js.
          copies: this.mode === 'manual' ? 1 : 0,
          copiesAuto: true,
          version: 0, edit: defaultEdit()
        }
        this.images.push(image)
        created.push(image)
      }
      if (created.length && !this.selectedImageId) this.selectedImageId = created[0].id
      return { created, rejectedCount: rejected.length }
    },

    removeImage(id) {
      this.images = this.images.filter((i) => i.id !== id)
      fileById.delete(id)
      if (this.selectedImageId === id) this.selectedImageId = this.images[0]?.id || null
    },

    // "Resetar tudo": remove todas as imagens e restaura os ajustes da folha.
    // Formatos personalizados e idioma são mantidos (o diálogo avisa antes).
    resetAll() {
      for (const img of this.images) URL.revokeObjectURL(img.url)
      fileById.clear()
      this.images = []
      this.selectedImageId = null
      Object.assign(this, JSON.parse(JSON.stringify(DEFAULT_SHEET)))
    },

    saveEdit(id, edit) {
      const img = this.images.find((i) => i.id === id)
      if (!img) return
      img.edit = JSON.parse(JSON.stringify(edit))
      img.version++
    },

    saveCustomFormat(format) {
      const idx = this.customFormats.findIndex((f) => f.id === format.id)
      if (idx >= 0) this.customFormats[idx] = { ...format }
      else this.customFormats.push({ ...format })
      this.persist()
    },

    deleteCustomFormat(id) {
      this.customFormats = this.customFormats.filter((f) => f.id !== id)
      if (this.activeFormatId === id) this.activeFormatId = 'btn-44'
      this.persist()
    }
  }
})
