// Completar o fundo quando a foto não cobre o molde inteiro.
//
// Caso típico do pin redondo: para caber a pessoa inteira, afasta-se o zoom
// e sobram áreas do círculo sem foto — que saíam brancas na impressão.
// O fundo é a própria foto em modo "cobrir" (cover): desfocada (padrão de
// apps de foto) ou espelhada nas bordas. Determinístico, instantâneo,
// offline — sem modelo. (Inpainting/outpainting com IA tipo MI-GAN é
// outra técnica, avaliada e adiada; ver README.)

export const FILL_MODES = ['blur', 'reflect', 'white']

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

// Canvas W×H de fundo já preenchido (blur ou reflect). 'white' → null
// (quem chama só pinta branco, como antes).
export function fillUnderlayCanvas(img, W, H, mode) {
  if (mode === 'white' || !mode) return null
  const tile = coverTileCanvas(img, W, H)
  const out = canvasOf(W, H)
  const ctx = out.getContext('2d')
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
