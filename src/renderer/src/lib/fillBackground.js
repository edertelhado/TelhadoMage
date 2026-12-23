// Completar o fundo quando a foto não cobre o molde inteiro.
//
// Caso típico do pin redondo: para caber a pessoa inteira, afasta-se o zoom
// e sobram áreas do círculo sem foto — que saíam brancas na impressão.
// O fundo é a própria foto em modo "cobrir" (cover): desfocada (padrão de
// apps de foto) ou espelhada nas bordas. Determinístico, instantâneo,
// offline — sem modelo. (Inpainting/outpainting com IA tipo MI-GAN é
// outra técnica, avaliada e adiada; ver README.)

export const FILL_MODES = ['blur', 'reflect', 'solid', 'linear', 'radial']
export const DEFAULT_FILL_COLOR = '#ffffff'
export const DEFAULT_FILL_COLOR2 = '#999999'
export const DEFAULT_RADIAL = 0.75

// Normaliza o estado de preenchimento salvo (inclui o legado 'white').
// Puro — testável em Node.
export function normalizeFill(edit = {}) {
  let mode = edit.fillMode || 'white'
  if (mode === 'white') mode = 'solid'
  if (!FILL_MODES.includes(mode)) mode = 'solid'
  const radial = Number(edit.fillRadial)
  return {
    mode,
    color1: edit.fillColor || DEFAULT_FILL_COLOR,
    color2: edit.fillColor2 || DEFAULT_FILL_COLOR2,
    radial: Number.isFinite(radial) ? Math.min(2, Math.max(0.1, radial)) : DEFAULT_RADIAL
  }
}

export function imgSize(img) {
  return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }
}

// Retângulo (no espaço da imagem) que o "cover" mostra para caber em W×H.
export function coverRect(imgW, imgH, W, H) {
  const scale = Math.max(W / imgW, H / imgH)
  const sw = W / scale
  const sh = H / scale
  return { sx: (imgW - sw) / 2, sy: (imgH - sh) / 2, sw, sh }
}

function canvasOf(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

// Canvas W×H com a foto em modo cover (cobre tudo, cortando o excesso).
export function coverTileCanvas(img, W, H) {
  const { w: iw, h: ih } = imgSize(img)
  const { sx, sy, sw, sh } = coverRect(iw, ih, W, H)
  const c = canvasOf(W, H)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H)
  return c
}

function mirroredTiles(tile, W, H, ctx) {
  for (const oy of [-1, 0, 1]) {
    for (const ox of [-1, 0, 1]) {
      if (ox === 0 && oy === 0) continue
      ctx.save()
      ctx.translate(ox * W + (ox !== 0 ? W : 0), oy * H + (oy !== 0 ? H : 0))
      ctx.scale(ox !== 0 ? -1 : 1, oy !== 0 ? -1 : 1)
      ctx.drawImage(tile, 0, 0)
      ctx.restore()
    }
  }
}

// Canvas W×H de fundo já preenchido: blur/reflect da foto, cor sólida ou
// degradê (linear cima→baixo / radial) nas cores escolhidas.
export function fillUnderlayCanvas(img, W, H, mode, opts = {}) {
  const { mode: m, color1, color2, radial } = normalizeFill({ fillMode: mode, fillColor: opts.color1, fillColor2: opts.color2, fillRadial: opts.radial })
  const out = canvasOf(W, H)
  const ctx = out.getContext('2d')
  if (m === 'solid') {
    ctx.fillStyle = color1
    ctx.fillRect(0, 0, W, H)
    return out
  }
  if (m === 'linear') {
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, color1)
    g.addColorStop(1, color2)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    return out
  }
  if (m === 'radial') {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * radial)
    g.addColorStop(0, color1)
    g.addColorStop(1, color2)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    return out
  }
  const tile = coverTileCanvas(img, W, H)
  if (mode === 'reflect') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, W, H)
    mirroredTiles(tile, W, H, ctx)
    ctx.drawImage(tile, 0, 0)
    return out
  }
  // blur: amplia um pouco a foto cover antes de borrar, para a borda do
  // blur não vazar transparência para dentro da área visível.
  const pad = 0.12
  const dw = W * (1 + pad * 2)
  const dh = H * (1 + pad * 2)
  ctx.filter = `blur(${Math.max(6, Math.round(W * 0.02))}px) saturate(1.08) brightness(0.97)`
  ctx.drawImage(tile, (W - dw) / 2, (H - dh) / 2, dw, dh)
  ctx.filter = 'none'
  return out
}
