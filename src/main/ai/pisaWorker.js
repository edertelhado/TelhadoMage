// Worker do PiSA-SR em utilityProcess (isolado: inferência nativa é
// síncrona e não pode travar o main; se travar/crashar, o main mata e o
// renderer cai para NCNN/WASM).
//
// Pipeline por tile (HR = LR ×4 nearest, latente /8):
//   VAE-encode → UNet 1 passo (t=1, prompt vazio embutido no grafo)
//   → subtrai predição → VAE-decode → AdaIN vs. tile de entrada → cola núcleo.
// Modelos (convertidos por scripts/convert-pisa.py) em userData/models/pisa/.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import ort from 'onnxruntime-node'
import { planPisaTiles, PISA_SCALE } from './pisaTiles.js'

const MODEL_FILES = {
  enc: 'pisa-vae-enc.onnx',
  unet: 'pisa-unet.onnx',
  dec: 'pisa-vae-dec.onnx'
}

let sessions = null
let sessionsDir = null

async function loadSessions(dir) {
  if (sessions && sessionsDir === dir) return sessions
  for (const f of Object.values(MODEL_FILES)) {
    if (!existsSync(join(dir, f))) {
      const err = new Error(`Modelo PiSA ausente: ${f} (converta com scripts/convert-pisa.py)`)
      err.code = 'PISA_NO_MODELS'
      throw err
    }
  }
  const mk = async (file) => {
    const path = join(dir, file)
    try {
      return await ort.InferenceSession.create(path, { executionProviders: ['webgpu'] })
    } catch {
      return ort.InferenceSession.create(path, { executionProviders: ['cpu'] })
    }
  }
  sessions = {
    enc: await mk(MODEL_FILES.enc),
    unet: await mk(MODEL_FILES.unet),
    dec: await mk(MODEL_FILES.dec)
  }
  sessionsDir = dir
  return sessions
}

// Blur de caixa separável (2 passadas ≈ gaussiana) sobre RGB planar 0..255.
function boxBlurRgb(plane, w, h, radius) {
  let src = plane
  for (let pass = 0; pass < 2; pass++) {
    const dst = new Float32Array(src.length)
    const horizontal = pass === 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) {
          let sum = 0
          let cnt = 0
          for (let k = -radius; k <= radius; k++) {
            const xx = horizontal ? x + k : x
            const yy = horizontal ? y : y + k
            if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue
            sum += src[(yy * w + xx) * 3 + c]
            cnt++
          }
          dst[(y * w + x) * 3 + c] = sum / cnt
        }
      }
    }
    src = dst
  }
  return src
}

// Fusão por frequência: frequências baixas (identidade/cor) do fiel (NCNN),
// altas (textura) do PiSA. Reduz a "pele trocada"/olhos inventados do difusivo.
export function blendFrequency(pisa, faithful, w, h) {
  const plane = new Float32Array(w * h * 3)
  for (let i = 0; i < w * h; i++) {
    plane[i * 3] = pisa[i * 4]
    plane[i * 3 + 1] = pisa[i * 4 + 1]
    plane[i * 3 + 2] = pisa[i * 4 + 2]
  }
  const blur = boxBlurRgb(plane, w, h, 3)
  const out = new Uint8ClampedArray(pisa.length)
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      const hf = pisa[i * 4 + c] - blur[i * 3 + c]
      out[i * 4 + c] = Math.max(0, Math.min(255, faithful[i * 4 + c] + hf))
    }
    out[i * 4 + 3] = 255
  }
  return out
}

// Executa o pipeline completo sobre pixels RGBA8. Retorna RGBA8 em 4x.
export async function runPisa({ modelsDir, rgba, width, height, onProgress, faithfulRgba = null }) {
  const { enc, unet, dec } = await loadSessions(modelsDir)
  const outW = width * PISA_SCALE
  const outH = height * PISA_SCALE
  const out = new Uint8ClampedArray(outW * outH * 4)
  const tiles = planPisaTiles(width, height)

  for (let ti = 0; ti < tiles.length; ti++) {
    const t = tiles[ti]
    // Tile HR (nearest ×4 do LR, com clamp nas bordas) arredondado a
    // múltiplo de 64: a UNet quebra (Concat) se o latente não for múltiplo de 8.
    const tw = Math.ceil(t.src.w * PISA_SCALE / 64) * 64
    const th = Math.ceil(t.src.h * PISA_SCALE / 64) * 64
    const hr = new Float32Array(3 * tw * th)
    for (let y = 0; y < th; y++) {
      const sy = Math.min(t.src.y + Math.floor(y / PISA_SCALE), t.src.y + t.src.h - 1)
      for (let x = 0; x < tw; x++) {
        const sx = Math.min(t.src.x + Math.floor(x / PISA_SCALE), t.src.x + t.src.w - 1)
        const si = (sy * width + sx) * 4
        const di = y * tw + x
        hr[di] = rgba[si] / 127.5 - 1
        hr[tw * th + di] = rgba[si + 1] / 127.5 - 1
        hr[2 * tw * th + di] = rgba[si + 2] / 127.5 - 1
      }
    }

    const z = (await enc.run({ input: new ort.Tensor('float32', hr, [1, 3, th, tw]) }))[enc.outputNames[0]]
    const zp = (await unet.run({ input: z }))[unet.outputNames[0]]
    const sub = new Float32Array(z.data.length)
    for (let i = 0; i < sub.length; i++) sub[i] = z.data[i] - zp.data[i]
    const y = (await dec.run({ input: new ort.Tensor('float32', sub, zp.dims) }))[dec.outputNames[0]]

    // AdaIN no núcleo: casa média/desvio do decodificado com o tile de entrada.
    const core = { x: t.crop.x * PISA_SCALE, y: t.crop.y * PISA_SCALE, w: t.dst.w * PISA_SCALE, h: t.dst.h * PISA_SCALE, hrW: tw }
    const yd = y.data
    for (let c = 0; c < 3; c++) {
      let sMean = 0, sStd = 0, tMean = 0, tStd = 0
      const n = core.w * core.h
      for (let yy = core.y; yy < core.y + core.h; yy++) {
        for (let xx = core.x; xx < core.x + core.w; xx++) {
          const i = yy * tw + xx
          const si = (Math.min(t.src.y + Math.floor(yy / PISA_SCALE), t.src.y + t.src.h - 1) * width
            + Math.min(t.src.x + Math.floor(xx / PISA_SCALE), t.src.x + t.src.w - 1)) * 4
          sMean += rgba[si + c] / 255
          tMean += yd[c * tw * th + i] * 0.5 + 0.5
        }
      }
      sMean /= n; tMean /= n
      for (let yy = core.y; yy < core.y + core.h; yy++) {
        for (let xx = core.x; xx < core.x + core.w; xx++) {
          const i = yy * tw + xx
          const si = (Math.min(t.src.y + Math.floor(yy / PISA_SCALE), t.src.y + t.src.h - 1) * width
            + Math.min(t.src.x + Math.floor(xx / PISA_SCALE), t.src.x + t.src.w - 1)) * 4
          sStd += (rgba[si + c] / 255 - sMean) ** 2
          const tv = yd[c * tw * th + i] * 0.5 + 0.5
          tStd += (tv - tMean) ** 2
        }
      }
      sStd = Math.sqrt(sStd / n); tStd = Math.sqrt(tStd / n)
      for (let yy = core.y; yy < core.y + core.h; yy++) {
        for (let xx = core.x; xx < core.x + core.w; xx++) {
          const i = yy * tw + xx
          const idx = c * tw * th + i
          const v = yd[idx] * 0.5 + 0.5
          yd[idx] = ((v - tMean) / (tStd + 1e-5)) * sStd + sMean
        }
      }
    }

    // Cola o núcleo na saída (valores já em [0,1] após AdaIN).
    for (let yy = 0; yy < core.h; yy++) {
      for (let xx = 0; xx < core.w; xx++) {
        const si = (core.y + yy) * tw + (core.x + xx)
        const di = ((t.dst.y * PISA_SCALE + yy) * outW + (t.dst.x * PISA_SCALE + xx)) * 4
        out[di] = Math.round(Math.max(0, Math.min(1, yd[si])) * 255)
        out[di + 1] = Math.round(Math.max(0, Math.min(1, yd[tw * th + si])) * 255)
        out[di + 2] = Math.round(Math.max(0, Math.min(1, yd[2 * tw * th + si])) * 255)
        out[di + 3] = 255
      }
    }
    if (onProgress) onProgress(Math.round(((ti + 1) / tiles.length) * 100))
  }
  if (faithfulRgba && faithfulRgba.length === out.length) {
    return { rgba: blendFrequency(out, faithfulRgba, outW, outH), width: outW, height: outH }
  }
  return { rgba: out, width: outW, height: outH }
}

// Fiação utilityProcess (ausente em Node puro — aí só exporta o core p/ teste).
if (process.parentPort) {
  process.parentPort.on('message', async (e) => {
    const { jobId, modelsDir, width, height } = e.data
    try {
      const rgba = new Uint8ClampedArray(e.data.rgba)
      const faithfulRgba = e.data.faithfulRgba ? new Uint8ClampedArray(e.data.faithfulRgba) : null
      const out = await runPisa({
        modelsDir, rgba, width, height, faithfulRgba,
        onProgress: (pct) => process.parentPort.postMessage({ type: 'progress', jobId, pct })
      })
      process.parentPort.postMessage({ type: 'done', jobId, width: out.width, height: out.height, rgba: out.rgba.buffer })
    } catch (err) {
      process.parentPort.postMessage({
        type: 'error', jobId,
        code: err.code || 'PISA_FAIL',
        message: String(err && err.message || err)
      })
    }
  })
}
