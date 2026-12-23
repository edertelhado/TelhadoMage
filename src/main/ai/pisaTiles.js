// Planejamento puro dos tiles do PiSA (testável em Node, sem Electron/ORT).
//
// O pipeline roda em HR 512² (latente 64²): a entrada LR é ampliada ×4 (nearest,
// como no prepare() do PiSA) e fatiada em tiles HR com overlap, porque a
// imagem inteira em VRAM de 4GB não cabe. Cada tile devolve 512² e só o núcleo
// (sem a margem) é colado na saída — costuras resolvidas pelo contexto.

export const PISA_TILE_HR = 512
export const PISA_OVERLAP_HR = 64
export const PISA_SCALE = 4
// Teto de pixels LR: ~25 tiles 512² ≈ 25-30s numa GPU integrada forte
// (medido 1,1s/tile numa RX 6650 XT; ~3-4s estimados numa RX 570).
export const PISA_MAX_LR_PIXELS = 260000

// Grade de tiles em coordenadas LR: core particiona a entrada; src inclui o
// overlap (16px LR = 64px HR) clampado às bordas. Quem executa multiplica
// por PISA_SCALE para obter retângulos HR.
export function planPisaTiles(w, h) {
  const core = PISA_TILE_HR / PISA_SCALE // 128
  const overlap = PISA_OVERLAP_HR / PISA_SCALE // 16
  const tiles = []
  for (let y = 0; y < h; y += core) {
    for (let x = 0; x < w; x += core) {
      const cw = Math.min(core, w - x)
      const ch = Math.min(core, h - y)
      const sx = Math.max(0, x - overlap)
      const sy = Math.max(0, y - overlap)
      const ex = Math.min(w, x + cw + overlap)
      const ey = Math.min(h, y + ch + overlap)
      tiles.push({
        src: { x: sx, y: sy, w: ex - sx, h: ey - sy },
        dst: { x, y, w: cw, h: ch },
        crop: { x: x - sx, y: y - sy }
      })
    }
  }
  return tiles
}

export function pisaTileCount(w, h) {
  return planPisaTiles(w, h).length
}
