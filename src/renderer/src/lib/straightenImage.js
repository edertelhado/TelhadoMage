// Endireitar perspectiva + completar o fundo (sem modelo de IA).
//
// O usuário marca os 4 cantos da foto torta; a homografia (perspective.js)
// leva esse quadrilátero a um retângulo. Os triângulos que sobram são
// preenchidos sobre a imagem já endireitada:
//   - 'blur'    fundo desfocado da própria imagem (padrão de apps de foto)
//   - 'reflect' reflexo espelhado das bordas
//   - 'white'   branco
//
// Alternativa futura avaliada: inpainting com MI-GAN (MIT, ONNX ~14–28 MB,
// ~1s/crop no WASM) sobre a máscara transparente que o warp deixa — mais
// "inventado" e com download; o preenchimento determinístico cobre o caso
// comum (cantos de parede/mesa/céu) instantaneamente e offline.

import { straightenDstQuad, warpPixels, extendedPixels } from './perspective.js'

export const FILL_MODES = ['blur', 'reflect', 'white']

function canvasOf(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

async function decodeBitmap(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob) } catch { /* cai para <img> */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = () => reject(new Error('Não consegui ler a imagem'))
      img.src = url
    })
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Bitmap -> canvas limitado ao maior lado (aspecto preservado).
export async function loadCanvasFromBlob(blob, maxSide = 2000) {
  const bmp = await decodeBitmap(blob)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const c = canvasOf(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  return c
}

function blurUnderlay(srcCanvas, w, h) {
  // Fundo desfocado a partir da foto ORIGINAL (opaca): blur sobre canvas
  // transparente geraria alpha ~0 nos cantos.
  const under = canvasOf(w, h)
  const ctx = under.getContext('2d')
  const scale = Math.max(w / srcCanvas.width, h / srcCanvas.height) * 1.15
  const dw = srcCanvas.width * scale
  const dh = srcCanvas.height * scale
  ctx.filter = `blur(${Math.max(6, Math.round(w * 0.018))}px) saturate(1.08) brightness(0.97)`
  ctx.drawImage(srcCanvas, (w - dw) / 2, (h - dh) / 2, dw, dh)
  ctx.filter = 'none'
  return under
}

// cornersNorm: [{x,y} ×4] TL,TR,BR,BL em frações 0..1 da imagem fonte.
// Retorna canvas no mesmo tamanho da fonte (triângulos já preenchidos).
export function warpStraightenCanvas(srcCanvas, cornersNorm, fillMode = 'blur') {
  const sw = srcCanvas.width
  const sh = srcCanvas.height
  const sctx = srcCanvas.getContext('2d')
  const { data } = sctx.getImageData(0, 0, sw, sh)
  const srcQuad = cornersNorm.map((c) => [
    Math.max(0, Math.min(1, c.x)) * (sw - 1),
    Math.max(0, Math.min(1, c.y)) * (sh - 1)
  ])
  const dstQuad = straightenDstQuad(srcQuad)
  const warpedData = warpPixels(data, sw, sh, srcQuad, dstQuad, sw, sh)
  if (!warpedData) throw new Error('Não consegui endireitar com esses cantos')
  const warped = canvasOf(sw, sh)
  const wctx = warped.getContext('2d')

  if (fillMode === 'reflect') {
    // Espelha o CONTEÚDO do retângulo destino para fora (pixel a pixel);
    // espelhar a imagem inteira traria os cantos transparentes do warp.
    const rect = {
      x0: Math.min(dstQuad[0][0], dstQuad[2][0]),
      y0: Math.min(dstQuad[0][1], dstQuad[2][1]),
      x1: Math.max(dstQuad[1][0], dstQuad[3][0]),
      y1: Math.max(dstQuad[1][1], dstQuad[3][1])
    }
    wctx.putImageData(new ImageData(extendedPixels(warpedData, sw, sh, rect, 'reflect'), sw, sh), 0, 0)
    return warped
  }

  wctx.putImageData(new ImageData(warpedData, sw, sh), 0, 0)
  const out = canvasOf(sw, sh)
  const octx = out.getContext('2d')
  if (fillMode === 'white') {
    octx.fillStyle = '#ffffff'
    octx.fillRect(0, 0, sw, sh)
  } else { // blur
    octx.drawImage(blurUnderlay(srcCanvas, sw, sh), 0, 0)
  }
  octx.drawImage(warped, 0, 0)
  return out
}

// Blob -> URL de objeto PNG endireitado e com fundo completado.
export async function straightenBlob(blob, cornersNorm, fillMode = 'blur', maxSide = 2000) {
  const src = await loadCanvasFromBlob(blob, maxSide)
  const out = warpStraightenCanvas(src, cornersNorm, fillMode)
  const result = await new Promise((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem endireitada'))), 'image/png')
  })
  return URL.createObjectURL(result)
}
