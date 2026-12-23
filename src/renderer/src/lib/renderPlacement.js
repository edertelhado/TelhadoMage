// Composição final de um item (foto/boton) em 300 DPI para impressão.
// Espelha, em Canvas2D, o estado normalizado guardado pelo editor Fabric:
// zoom/offX/offY/rotação relativos ao quadro externo, filtro, figurinhas.

import { cutSizeMm } from './presets.js'
import { fillUnderlayCanvas } from './fillBackground.js'

const imgCache = new Map()

export function loadImageEl(url) {
  if (!url) return Promise.reject(new Error('URL vazia'))
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error(`Falha ao carregar imagem: ${url}`))
      img.src = url
    }))
  }
  return imgCache.get(url)
}

export function cssFilterString(edit) {
  const parts = []
  if (edit.filter === 'bw') parts.push('grayscale(1)')
  if (edit.filter === 'sepia') parts.push('sepia(1)')
  if (edit.filter === 'invert') parts.push('invert(1)')
  const b = Number(edit.brightness) || 0
  const c = Number(edit.contrast) || 0
  if (b) parts.push(`brightness(${(1 + b / 100).toFixed(3)})`)
  if (c) parts.push(`contrast(${(1 + c / 100).toFixed(3)})`)
  return parts.length ? parts.join(' ') : 'none'
}

export function defaultEdit() {
  return {
    zoom: 1, offX: 0, offY: 0, rot: 0,
    filter: 'none', brightness: 0, contrast: 0,
    useBgRemoved: false, bgRemovedUrl: null,
    useUpscaled: false, upscaledUrl: null,
    fillMode: 'white', fillColor: '#ffffff', fillColor2: '#999999', fillRadial: 0.75,
    stickers: []
  }
}

export const DPI = 300

export async function renderPlacementDataUrl({ format, image, cutOffsetMm = 0.6 }) {
  // A arte vai até a linha de corte (sem borda branca): o canvas é o tamanho
  // de corte (visível + sangria + margem do pontilhado).
  const outer = cutSizeMm(format, cutOffsetMm)
  const pxPerMm = DPI / 25.4
  const W = Math.max(8, Math.round(outer.w * pxPerMm))
  const H = Math.max(8, Math.round(outer.h * pxPerMm))
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const edit = image.edit

  ctx.save()
  ctx.beginPath()
  if (format.kind === 'round') ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2)
  else ctx.rect(0, 0, W, H)
  ctx.clip()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  const src = edit.useBgRemoved && edit.bgRemovedUrl ? edit.bgRemovedUrl
    : edit.useUpscaled && edit.upscaledUrl ? edit.upscaledUrl
    : image.url
  const main = await loadImageEl(src)

  // Fundo completado: se o enquadramento (zoom/off/rotação) não cobre o
  // molde inteiro — típico do pin ao afastar pra caber a pessoa — as áreas
  // descobertas mostram a foto desfocada/espelhada em vez de branco.
  if (edit.fillMode) {
    try {
      const under = fillUnderlayCanvas(main, W, H, edit.fillMode, { color1: edit.fillColor, color2: edit.fillColor2, radial: edit.fillRadial })
      if (under) {
        ctx.save()
        ctx.filter = cssFilterString(edit)
        ctx.drawImage(under, 0, 0, W, H)
        ctx.restore()
      }
    } catch { /* fundo falhou: segue com o branco */ }
  }
  const base = Math.max(W / main.naturalWidth, H / main.naturalHeight) * (edit.zoom || 1)
  const dw = main.naturalWidth * base
  const dh = main.naturalHeight * base
  const cx = W / 2 + (edit.offX || 0) * W
  const cy = H / 2 + (edit.offY || 0) * H
  ctx.filter = cssFilterString(edit)
  ctx.translate(cx, cy)
  ctx.rotate(((edit.rot || 0) * Math.PI) / 180)
  ctx.drawImage(main, -dw / 2, -dh / 2, dw, dh)
  ctx.restore()

  // Figurinhas por cima, sem herdar o filtro da foto.
  ctx.save()
  ctx.beginPath()
  if (format.kind === 'round') ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2)
  else ctx.rect(0, 0, W, H)
  ctx.clip()
  for (const st of edit.stickers || []) {
    try {
      const img = await loadImageEl(st.src)
      const sw = (st.wFrac || 0.3) * W
      const sh = (img.naturalHeight / img.naturalWidth) * sw
      ctx.save()
      ctx.translate(st.x * W, st.y * H)
      ctx.rotate(((st.rot || 0) * Math.PI) / 180)
      ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh)
      ctx.restore()
    } catch { /* figurinha ilegível: ignora */ }
  }
  ctx.restore()

  return canvas.toDataURL('image/jpeg', 0.92)
}
