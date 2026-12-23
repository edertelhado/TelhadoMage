// Upscale nativo via binário NCNN-Vulkan oficial (processo filho isolado,
// padrão Upscayl): sem addon, sem ABI de Electron para manter — o binário
// é um executável C++ comum spawnado pelo processo main.
//
// Escopo atual: Linux x64 + GPU Vulkan (AMD nas máquinas do projeto).
// Qualquer falha (binário ausente, SO/arquitetura incompatível, Vulkan
// indisponível) propaga erro e o renderer cai para WebGPU/WASM — o caminho
// fica aberto para adicionar Intel/NVIDIA/Windows depois (outro binário
// ou outro provider no mesmo ponto de integração).

import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const NATIVE_MODEL = 'realesrgan-x4plus'
export const NATIVE_TIMEOUT_MS = 600000

// O binário imprime o progresso como linhas "16.67%" no stderr.
export function parseNcnnProgress(line) {
  const m = /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(String(line))
  return m ? Math.round(parseFloat(m[1])) : null
}

// Onde procurar o binário: empacotado (extraResources → resources/native)
// ou, em desenvolvimento, build/native na raiz do projeto.
export function nativeDirCandidates(resourcesPath, appPath) {
  const out = []
  if (resourcesPath) out.push(join(resourcesPath, 'native'))
  if (appPath) out.push(join(appPath, 'build', 'native'))
  return out
}

export async function findNativeBinary(candidates) {
  for (const dir of candidates) {
    const bin = join(dir, 'realesrgan-ncnn-vulkan')
    try {
      await access(bin)
      return { binary: bin, modelDir: join(dir, 'models') }
    } catch { /* próximo candidato */ }
  }
  return null
}

// Amplia `inputBuffer` (bytes de imagem) e devolve os bytes PNG de saída.
// onProgress(pct 0–100) é opcional. Lança em qualquer falha — quem chama
// decide o fallback.
export async function runNativeUpscale({ binary, modelDir, inputBuffer, onProgress, timeoutMs = NATIVE_TIMEOUT_MS }) {
  const work = await mkdtemp(join(tmpdir(), 'telhadomage-upscale-'))
  const inputPath = join(work, 'input.png')
  const outputPath = join(work, 'output.png')
  try {
    await writeFile(inputPath, inputBuffer)
    await new Promise((resolve, reject) => {
      const child = spawn(binary, [
        '-i', inputPath,
        '-o', outputPath,
        '-n', NATIVE_MODEL,
        '-s', '4',
        '-f', 'png',
        '-m', modelDir
      ], { windowsHide: true })

      let stderrTail = ''
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error('Upscale nativo excedeu o tempo limite'))
      }, timeoutMs)

      child.stderr.on('data', (chunk) => {
        const text = chunk.toString()
        stderrTail = (stderrTail + text).slice(-2000)
        if (onProgress) {
          for (const line of text.split(/\r?\n/)) {
            const pct = parseNcnnProgress(line)
            if (pct !== null) onProgress(pct)
          }
        }
      })
      child.on('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        if (code === 0) resolve()
        else reject(new Error(`Upscale nativo falhou (exit ${code}): ${stderrTail.slice(-300)}`))
      })
    })
    const result = await readFile(outputPath)
    if (onProgress) onProgress(100)
    return result
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {})
  }
}
