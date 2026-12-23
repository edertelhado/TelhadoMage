// Upscale local com IA (4xNomosUni SPAN, ONNX — WebGPU quando há GPU,
// senão WASM na CPU).
//
// Modelo: SPAN (~430k parâmetros) treinado com degradação JPEG real,
// exportado em ONNX de entrada fixa 256×256 (1,7 MB, SHA-256 no README),
// licença CC-BY-4.0 — crédito a Philip Hofmann (Phips), texto em
// ./models/LICENSE-CC-BY-4.0.txt. Substitui o Real-ESRGAN general-x4v3,
// que deixava a foto com aspecto de pintura a óleo (modelo "denoise"
// alisa demais cabelo/pele); o x4plus GAN foi descartado por não rodar
// em tempo útil no WASM (não concluiu tiles em teste local).
// Vem EMPACOTADO no app; só o runtime WASM do onnxruntime-web (MIT, mesma
// versão do @imgly/background-removal) é baixado na 1ª vez, via CDN pinado,
// e fica em cache do Chromium — mesmo padrão da remoção de fundo.
//
// O import do onnxruntime-web é dinâmico: o chunk pesado só carrega quando
// a ação é usada.

import modelUrl from './models/4x-nomosuni-span-multijpg.onnx?url'
import {
  UINT_SCALE, MAX_INPUT_SIDE, TILE_SIZE, TILE_OVERLAP, MODEL_TILE, NATIVE_MAX_PIXELS,
  fitInputSize, planTiles, needsUpscale
} from './upscaleTiles.js'
import { PISA_MAX_LR_PIXELS } from '../../../main/ai/pisaTiles.js'

export { needsUpscale }

const ORT_VERSION = '1.21.0'
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist`

let modelBufferPromise = null
function getModelBuffer() {
  if (!modelBufferPromise) {
    modelBufferPromise = (async () => {
      const res = await fetch(modelUrl)
      if (!res.ok) throw new Error(`Falha ao carregar o modelo (${res.status})`)
      return res.arrayBuffer()
    })()
    modelBufferPromise.catch(() => { modelBufferPromise = null })
  }
  return modelBufferPromise
}

// Baixa o runtime do ort-web como BLOBS e devolve URLs blob:: NÃO apontar
// wasmPaths para URLs https — o import() dinâmico de módulo HTTPS falha a
// partir da página file:// do app empacotado (funciona no dev server).
// Mesmo padrão do @imgly/background-removal.
async function blobWasmPaths(base) {
  const [wasmRes, mjsRes] = await Promise.all([
    fetch(`${ORT_CDN}/${base}.wasm`),
    fetch(`${ORT_CDN}/${base}.mjs`)
  ])
  if (!wasmRes.ok || !mjsRes.ok) {
    throw new Error('Não foi possível baixar o runtime de IA. Verifique a conexão e tente de novo.')
  }
  return { wasm: URL.createObjectURL(await wasmRes.blob()), mjs: URL.createObjectURL(await mjsRes.blob()) }
}

let wasmSessionPromise = null
function getWasmSession() {
  if (!wasmSessionPromise) {
    wasmSessionPromise = (async () => {
      const ort = (await import('onnxruntime-web')).default
      ort.env.wasm.wasmPaths = await blobWasmPaths('ort-wasm-simd-threaded')
      // Teto de threads; sem SharedArrayBuffer o ort cai para 1 sozinho.
      ort.env.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 1)
      const model = await getModelBuffer()
      const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
      return { ort, session, kind: 'wasm' }
    })()
    wasmSessionPromise.catch(() => { wasmSessionPromise = null })
  }
  return wasmSessionPromise
}

let webgpuSessionPromise = null
let webgpuBroken = false
function markWebgpuBroken() {
  webgpuBroken = true
  webgpuSessionPromise = null
}

// GPU quando disponível (Intel integrada basta: ~1,9s/tile no WASM vira
// dezenas de ms na GPU). Qualquer falha — adapter ausente, kernel que o
// JSEP não gera, download do runtime JSEP — cai para o WASM.
async function getSession() {
  if (!webgpuBroken) {
    try {
      if (!webgpuSessionPromise) {
        webgpuSessionPromise = (async () => {
          const ort = (await import('onnxruntime-web/webgpu')).default
          ort.env.wasm.wasmPaths = await blobWasmPaths('ort-wasm-simd-threaded.jsep')
          const model = await getModelBuffer()
          const session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] })
          return { ort, session, kind: 'webgpu' }
        })()
        webgpuSessionPromise.catch(() => { webgpuSessionPromise = null })
      }
      return await webgpuSessionPromise
    } catch {
      markWebgpuBroken()
    }
  }
  return getWasmSession()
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

function canvasOf(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao preparar a imagem'))), 'image/png')
  })
}

function drawScaledWhite(bitmap, w, h) {
  const c = canvasOf(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  return c
}

async function runTiles(ort, session, input, inW, inH, onProgress) {
  const inputName = session.inputNames[0]
  const out = canvasOf(inW * UINT_SCALE, inH * UINT_SCALE)
  const octx = out.getContext('2d')

  const tiles = planTiles(inW, inH, { tile: TILE_SIZE, overlap: TILE_OVERLAP })
  // Modelo de entrada FIXA 256×256: cada tile de entrada (núcleo+overlap,
  // menor nas bordas) é centralizado num canvas 256 com padding branco —
  // o padding cai fora do núcleo colado, então não vaza para a saída.
  const tileCanvas = canvasOf(MODEL_TILE, MODEL_TILE)
  const tctx = tileCanvas.getContext('2d', { willReadFrequently: true })

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]
    const ox = Math.round((MODEL_TILE - t.src.w) / 2)
    const oy = Math.round((MODEL_TILE - t.src.h) / 2)
    tctx.fillStyle = '#ffffff'
    tctx.fillRect(0, 0, MODEL_TILE, MODEL_TILE)
    tctx.drawImage(input, t.src.x, t.src.y, t.src.w, t.src.h, ox, oy, t.src.w, t.src.h)
    const { data } = tctx.getImageData(0, 0, MODEL_TILE, MODEL_TILE)

    // RGBA -> NCHW float32 em 0..1
    const n = MODEL_TILE * MODEL_TILE
    const tensor = new Float32Array(n * 3)
    for (let p = 0; p < n; p++) {
      tensor[p] = data[p * 4] / 255
      tensor[n + p] = data[p * 4 + 1] / 255
      tensor[n * 2 + p] = data[p * 4 + 2] / 255
    }
    const feeds = { [inputName]: new ort.Tensor('float32', tensor, [1, 3, MODEL_TILE, MODEL_TILE]) }
    const results = await session.run(feeds)
    const outTensor = results[session.outputNames[0]]
    const od = outTensor.data
    const ow = MODEL_TILE * UINT_SCALE
    const oh = MODEL_TILE * UINT_SCALE

    // NCHW -> RGBA8 (o modelo pode passar um pouco de 0/1: clamp na conversão)
    const tileOut = canvasOf(ow, oh)
    const tileCtx = tileOut.getContext('2d')
    const imgData = tileCtx.createImageData(ow, oh)
    const px = ow * oh
    const od8 = imgData.data
    for (let p = 0; p < px; p++) {
      od8[p * 4] = od[p] * 255
      od8[p * 4 + 1] = od[px + p] * 255
      od8[p * 4 + 2] = od[px * 2 + p] * 255
      od8[p * 4 + 3] = 255
    }
    tileCtx.putImageData(imgData, 0, 0)

    // Cola só o núcleo (descarta contexto e padding do tile).
    octx.drawImage(
      tileOut,
      (ox + t.crop.x) * UINT_SCALE, (oy + t.crop.y) * UINT_SCALE, t.dst.w * UINT_SCALE, t.dst.h * UINT_SCALE,
      t.dst.x * UINT_SCALE, t.dst.y * UINT_SCALE, t.dst.w * UINT_SCALE, t.dst.h * UINT_SCALE
    )
    if (onProgress) onProgress(Math.round(((i + 1) / tiles.length) * 100))
  }

  const blob = await new Promise((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem ampliada'))), 'image/png')
  })
  return URL.createObjectURL(blob)
}

// Amplia a imagem (blob) em até 4x. Progresso por tile (0–100).
// `targetLongestPx` = lado maior necessário na impressão (300 DPI no tamanho
// do molde): se a fonte já resolve esse tamanho, ampliar só degradaria
// (reduzir → IA suaviza → resultado "ceroso" pior que o original). Nesses
// casos lança erro com code === 'ALREADY_SHARP' e a UI mantém a original.
export async function upscaleImageBlob(sourceBlob, onProgress, targetLongestPx = null) {
  const bitmap = await decodeBitmap(sourceBlob)
  const srcW = bitmap.width
  const srcH = bitmap.height
  if (!needsUpscale(Math.max(srcW, srcH), targetLongestPx)) {
    const err = new Error('Imagem já está em alta resolução')
    err.code = 'ALREADY_SHARP'
    throw err
  }

  const telhadoAPI = typeof window !== 'undefined' ? window.telhadoAPI : null

  // 0º caminho (qualidade máxima, quando o usuário converteu os modelos):
  // PiSA-SR via utilityProcess. Sem modelos em userData/models/pisa o main
  // recusa na hora e seguimos para o NCNN abaixo.
  if (telhadoAPI?.upscalePisa) {
    try {
      let blobToSend = sourceBlob
      if (srcW * srcH > PISA_MAX_LR_PIXELS) {
        const fit = fitInputSize(srcW, srcH, MAX_INPUT_SIDE, PISA_MAX_LR_PIXELS)
        blobToSend = await canvasToPngBlob(drawScaledWhite(bitmap, fit.w, fit.h))
      }
      const out = await telhadoAPI.upscalePisa(await blobToSend.arrayBuffer(), onProgress)
      return URL.createObjectURL(new Blob([out], { type: 'image/png' }))
    } catch { /* sem modelos/falhou: continua a cadeia */ }
  }

  // 1º caminho (quando disponível): binário NCNN Vulkan no processo main
  // (hoje Linux; outros SO/GPU caem para os providers abaixo). Qualquer
  // falha — sem binário, sem Vulkan, erro de spawn — segue para o renderer.
  if (telhadoAPI?.upscaleNative) {
    try {
      let blobToSend = sourceBlob
      if (srcW * srcH > NATIVE_MAX_PIXELS) {
        const fit = fitInputSize(srcW, srcH, MAX_INPUT_SIDE, NATIVE_MAX_PIXELS)
        blobToSend = await canvasToPngBlob(drawScaledWhite(bitmap, fit.w, fit.h))
      }
      const out = await telhadoAPI.upscaleNative(await blobToSend.arrayBuffer(), onProgress)
      return URL.createObjectURL(new Blob([out], { type: 'image/png' }))
    } catch { /* nativo indisponível/falhou: continua no renderer */ }
  }

  // Entrada limitada: teto de lado e de pixels (≈30s no WASM) nesta máquina.
  // Nunca reduz abaixo do necessário para a impressão quando dá para
  // processar no tamanho nativo dentro dos tetos.
  const cap = Math.max(1024, Math.min(targetLongestPx || MAX_INPUT_SIDE, MAX_INPUT_SIDE))
  const { w: inW, h: inH } = fitInputSize(srcW, srcH, cap)
  const input = canvasOf(inW, inH)
  const ictx = input.getContext('2d')
  ictx.fillStyle = '#ffffff'
  ictx.fillRect(0, 0, inW, inH)
  ictx.imageSmoothingEnabled = true
  ictx.imageSmoothingQuality = 'high'
  ictx.drawImage(bitmap, 0, 0, inW, inH)

  let attempt = await getSession()
  try {
    return await runTiles(attempt.ort, attempt.session, input, inW, inH, onProgress)
  } catch (e) {
    // A criação da sessão WebGPU pode passar e o 1º tile falhar (kernel
    // não suportado neste adapter/driver): refaz tudo no WASM.
    if (attempt.kind !== 'webgpu') throw e
    markWebgpuBroken()
    const wasm = await getWasmSession()
    return runTiles(wasm.ort, wasm.session, input, inW, inH, onProgress)
  }
}
