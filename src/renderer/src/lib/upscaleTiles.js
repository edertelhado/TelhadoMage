// Planejamento puro do upscale (testável em Node, sem ONNX/Canvas).
//
// O modelo (Real-ESRGAN general-x4v3) amplia 4x e roda em tiles de entrada
// para não estourar a memória em fotos grandes. Cada tile ganha uma margem
// de contexto (overlap) dos vizinhos; ao montar a saída, só o núcleo do tile
// é colado, descartando a margem — sem costuras visíveis.
//
// Os tetos existem para hardware modesto: imagens gigantes são reduzidas
// antes da IA (o resultado 4x continua maior do que a folha impressa a
// 300 DPI precisa) e imagens já enormes nem passam pela IA.

export const UINT_SCALE = 4
export const MAX_INPUT_SIDE = 1280
export const ALREADY_SHARP_SIDE = 2600
export const TILE_SIZE = 256
export const TILE_OVERLAP = 16

// A imagem já resolve a impressão? `targetLongestPx` = lado maior necessário
// em pixels no tamanho real (300 DPI). Margem de 25% para zoom leve no editor.
// Sem alvo (uso genérico), vale o teto absoluto ALREADY_SHARP_SIDE.
export function needsUpscale(srcLongestPx, targetLongestPx) {
  if (targetLongestPx && targetLongestPx > 0) return srcLongestPx < targetLongestPx * 1.25
  return srcLongestPx <= ALREADY_SHARP_SIDE
}

// Redimensiona (só para baixo) para caber em maxSide no maior lado.
export function scaledInputSize(width, height, maxSide = MAX_INPUT_SIDE) {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const longest = Math.max(w, h)
  if (longest <= maxSide) return { w, h }
  const s = maxSide / longest
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }
}

// Grade de tiles: `core` particiona a imagem sem sobreposição; `src` é o
// retângulo de entrada do tile (core + overlap, clampado às bordas) e
// `dst` onde o núcleo colado começa na imagem de entrada (x/y) com o
// tamanho do núcleo — quem monta multiplica por UINT_SCALE.
export function planTiles(width, height, { tile = TILE_SIZE, overlap = TILE_OVERLAP } = {}) {
  const tiles = []
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) {
      const cw = Math.min(tile, width - x)
      const ch = Math.min(tile, height - y)
      const sx = Math.max(0, x - overlap)
      const sy = Math.max(0, y - overlap)
      const ex = Math.min(width, x + cw + overlap)
      const ey = Math.min(height, y + ch + overlap)
      tiles.push({
        src: { x: sx, y: sy, w: ex - sx, h: ey - sy },
        dst: { x, y, w: cw, h: ch },
        // Quanto do tile de entrada (e da saída do modelo) cortar até o núcleo.
        crop: { x: x - sx, y: y - sy }
      })
    }
  }
  return tiles
}
