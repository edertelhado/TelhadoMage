import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { nativeDirCandidates, findNativeBinary, runNativeUpscale } from './ai/nativeUpscale.js'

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

// WebGPU no Linux: sem a feature Vulkan o Chromium fica sem adapter
// (requestAdapter() → null). Só `Vulkan` (NÃO o trio VulkanFromANGLE/
// DefaultANGLEVulkan): forçar o compositor ANGLE para Vulkan derrubou o
// processo GPU de forma intermitente nesta máquina (Mesa/RADV); só a
// feature já expõe o adapter para o Dawn sem trocar o compositor.
// Em sessão Wayland o Vulkan pode deixar a janela em branco em alguns
// setups — nesse caso não ligamos e o upscale usa NCNN/WASM (fallback).
// As flags precisam ser registradas antes do app ficar pronto.
if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE !== 'wayland') {
  const current = app.commandLine.getSwitchValue('enable-features')
  const merged = [...new Set([...(current ? current.split(',') : []), 'Vulkan'])]
  app.commandLine.appendSwitch('enable-features', merged.join(','))
  if (!app.commandLine.hasSwitch('enable-unsafe-webgpu')) {
    app.commandLine.appendSwitch('enable-unsafe-webgpu')
  }
}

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
