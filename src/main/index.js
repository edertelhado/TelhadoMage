import { app, BrowserWindow, ipcMain, shell, utilityProcess, nativeImage } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { nativeDirCandidates, findNativeBinary, runNativeUpscale } from './ai/nativeUpscale.js'
import { PISA_MAX_LR_PIXELS } from './ai/pisaTiles.js'

const STARTER_STICKERS = {
  'estrela.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><path fill="#FFC53D" stroke="#E8890C" stroke-width="8" stroke-linejoin="round" d="M128 14l27 63 68 7-51 46 15 67-59-34-59 34 15-67-51-46 68-7z"/></svg>`,
  'coracao.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><path fill="#FF5A76" stroke="#D92B4B" stroke-width="8" stroke-linejoin="round" d="M128 226S22 160 22 84C22 44 52 20 84 20c20 0 36 10 44 24 8-14 24-24 44-24 32 0 62 24 62 64 0 76-106 142-106 142z"/></svg>`,
  'sorriso.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><circle cx="128" cy="128" r="110" fill="#FFD93D" stroke="#E8890C" stroke-width="8"/><circle cx="90" cy="105" r="13" fill="#333"/><circle cx="166" cy="105" r="13" fill="#333"/><path d="M78 150c14 26 32 38 50 38s36-12 50-38" fill="none" stroke="#333" stroke-width="10" stroke-linecap="round"/></svg>`
}

function userDir() {
  return app.getPath('userData')
}
function stateFile() {
  return join(userDir(), 'telhado-mage.json')
}
function stickersDir() {
  return join(userDir(), 'stickers')
}

function ensureDirs() {
  mkdirSync(userDir(), { recursive: true })
  const dir = stickersDir()
  mkdirSync(dir, { recursive: true })
  // Kit inicial: só cria figurinhas padrão se a pasta estiver vazia.
  const existing = readdirSync(dir).filter((f) => /\.(png|svg|jpe?g|webp)$/i.test(f))
  if (existing.length === 0) {
    for (const [name, content] of Object.entries(STARTER_STICKERS)) {
      writeFileSync(join(dir, name), content, 'utf8')
    }
  }
}

function readState() {
  ensureDirs()
  const file = stateFile()
  if (!existsSync(file)) return { customFormats: [], locale: 'pt-BR' }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return {
      customFormats: Array.isArray(parsed.customFormats) ? parsed.customFormats : [],
      locale: typeof parsed.locale === 'string' ? parsed.locale : 'pt-BR'
    }
  } catch {
    return { customFormats: [], locale: 'pt-BR' }
  }
}

function writeState(partial) {
  ensureDirs()
  const current = readState()
  const next = { ...current, ...partial }
  writeFileSync(stateFile(), JSON.stringify(next, null, 2), 'utf8')
  return next
}

function listStickers() {
  ensureDirs()
  const dir = stickersDir()
  const mime = { png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const ext = name.split('.').pop()?.toLowerCase()
    if (!mime[ext]) continue
    const full = join(dir, name)
    try {
      const st = statSync(full)
      if (!st.isFile() || st.size > 8 * 1024 * 1024) continue
      const data = readFileSync(full).toString('base64')
      out.push({ name, dataUrl: `data:${mime[ext]};base64,${data}` })
    } catch { /* arquivo sumiu no meio da leitura */ }
  }
  return out
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    title: 'TelhadoMage',
    autoHideMenuBar: true,
    backgroundColor: '#f4f1fb',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

// NOTA (Linux/WebGPU): ligar a feature Vulkan expõe o adapter, mas em
// testes repetidos o processo GPU do Electron morreu de forma intermitente
// na inicialização com ela (Mesa/RADV, "GPU process isn't usable"), com e
// sem flags — ambiente instável após sessão pesada de Vulkan. Como no
// Linux o caminho primário de IA é o binário NCNN nativo, NÃO ligamos
// flags aqui: sem elas o WebGPU do renderer só não tem adapter e o
// fallback WASM assume. Se um dia o WebGPU for prioridade no Linux,
// revisitar com teste de estabilidade dedicado.

app.whenReady().then(() => {
  ensureDirs()

  ipcMain.handle('app:get-state', () => ({ ...readState(), stickers: listStickers(), stickersDir: stickersDir() }))
  ipcMain.handle('app:save-state', (_e, partial) => writeState(partial || {}))
  ipcMain.handle('app:list-stickers', () => (ensureDirs(), listStickers()))
  // Upscale nativo (NCNN Vulkan, Linux): binário filho isolado. Qualquer
  // falha aqui (SO/arquitetura/driver) é tratada no renderer com fallback
  // para WebGPU/WASM. O caminho fica aberto p/ outros providers depois.
  ipcMain.handle('ai:upscale-native', async (e, buffer) => {
    const found = await findNativeBinary(nativeDirCandidates(process.resourcesPath, app.getAppPath()))
    if (!found) throw new Error('Binário nativo de upscale não encontrado')
    return runNativeUpscale({
      ...found,
      inputBuffer: Buffer.from(buffer),
      onProgress: (pct) => {
        if (!e.sender.isDestroyed()) e.sender.send('ai:upscale-progress', pct)
      }
    })
  })
  // PiSA-SR (qualidade máxima, opcional): modelos convertidos pelo usuário
  // em userData/models/pisa/ (ver scripts/convert-pisa.py). Roda num
  // utilityProcess dedicado (inferência nativa síncrona não pode travar o
  // main). Sem modelos → erro rápido e o renderer cai para NCNN/WASM.
  let pisaProc = null
  let pisaJobSeq = 0
  const pisaJobs = new Map()
  const pisaModelsDir = () => join(userDir(), 'models', 'pisa')
  function getPisaWorker() {
    if (pisaProc && !pisaProc.killed) return pisaProc
    const child = utilityProcess.fork(join(__dirname, 'pisaWorker.js'), [], {
      serviceName: 'telhadomage-pisa',
      stdio: 'pipe'
    })
    child.stderr?.on('data', (d) => console.error('[pisa]', String(d).trim()))
    child.on('message', (msg) => {
      const job = pisaJobs.get(msg.jobId)
      if (!job) return
      if (msg.type === 'progress') {
        const mapped = Math.round((job.pctBase || 0) + msg.pct * (job.pctScale ?? 1))
        if (!job.sender.isDestroyed()) job.sender.send('ai:upscale-progress', mapped)
      } else if (msg.type === 'done') {
        pisaJobs.delete(msg.jobId)
        job.resolve(msg)
      } else if (msg.type === 'error') {
        pisaJobs.delete(msg.jobId)
        const err = new Error(msg.message || 'PiSA falhou')
        err.code = msg.code || 'PISA_FAIL'
        job.reject(err)
      }
    })
    const failAll = (err) => {
      for (const job of pisaJobs.values()) job.reject(err)
      pisaJobs.clear()
      if (pisaProc === child) pisaProc = null
    }
    child.on('exit', () => failAll(new Error('Worker do PiSA encerrou')))
    pisaProc = child
    return pisaProc
  }
  ipcMain.handle('ai:upscale-pisa', async (e, buffer) => {
    const dir = pisaModelsDir()
    if (!existsSync(join(dir, 'pisa-unet.onnx'))) {
      const err = new Error('Modelos do PiSA não encontrados (scripts/convert-pisa.py)')
      err.code = 'PISA_NO_MODELS'
      throw err
    }
    let img = nativeImage.createFromBuffer(Buffer.from(buffer))
    if (img.isEmpty()) throw new Error('Não consegui ler a imagem para o PiSA')
    const { width, height } = img.getSize()
    const pixels = width * height
    if (pixels > PISA_MAX_LR_PIXELS) {
      const s = Math.sqrt(PISA_MAX_LR_PIXELS / pixels)
      img = img.resize({ width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) })
    }
    const { width: w, height: h } = img.getSize()
    const bgra = img.toBitmap() // BGRA
    const rgba = new Uint8ClampedArray(bgra.length)
    for (let i = 0; i < bgra.length; i += 4) {
      rgba[i] = bgra[i + 2]; rgba[i + 1] = bgra[i + 1]; rgba[i + 2] = bgra[i]; rgba[i + 3] = 255
    }
    // Base fiel via NCNN (mesma entrada): frequências baixas dela evitam que
    // o difusivo troque identidade/pele/olhos. Falha aqui não bloqueia o PiSA.
    let faithfulRgba = null
    try {
      const found = await findNativeBinary(nativeDirCandidates(process.resourcesPath, app.getAppPath()))
      if (found) {
        const png = await runNativeUpscale({
          ...found,
          inputBuffer: img.toPNG(),
          onProgress: (pct) => {
            if (!e.sender.isDestroyed()) e.sender.send('ai:upscale-progress', Math.round(pct * 0.15))
          }
        })
        const fimg = nativeImage.createFromBuffer(png)
        if (!fimg.isEmpty()) {
          const fbgra = fimg.toBitmap()
          const frgba = new Uint8ClampedArray(fbgra.length)
          for (let i = 0; i < fbgra.length; i += 4) {
            frgba[i] = fbgra[i + 2]; frgba[i + 1] = fbgra[i + 1]; frgba[i + 2] = fbgra[i]; frgba[i + 3] = 255
          }
          faithfulRgba = frgba
        }
      }
    } catch { faithfulRgba = null }

    const child = getPisaWorker()
    const jobId = ++pisaJobSeq
    const done = new Promise((resolve, reject) => pisaJobs.set(jobId, {
      resolve, reject, sender: e.sender,
      pctBase: faithfulRgba ? 15 : 0, pctScale: faithfulRgba ? 0.85 : 1
    }))
    child.postMessage({
      jobId, modelsDir: dir, width: w, height: h, rgba: rgba.buffer,
      faithfulRgba: faithfulRgba ? faithfulRgba.buffer : undefined
    })
    const msg = await done
    // createFromBitmap espera BGRA (verificado empiricamente): o worker
    // devolve RGBA, então troca R/B de volta antes de montar a imagem.
    const rgbaOut = Buffer.from(msg.rgba)
    const bgraOut = Buffer.alloc(rgbaOut.length)
    for (let i = 0; i < rgbaOut.length; i += 4) {
      bgraOut[i] = rgbaOut[i + 2]; bgraOut[i + 1] = rgbaOut[i + 1]; bgraOut[i + 2] = rgbaOut[i]; bgraOut[i + 3] = 255
    }
    const outImg = nativeImage.createFromBitmap(bgraOut, { width: msg.width, height: msg.height })
    return outImg.toPNG()
  })
  ipcMain.handle('app:open-stickers-folder', async () => {
    ensureDirs()
    const err = await shell.openPath(stickersDir())
    return err || null
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
