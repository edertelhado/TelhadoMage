import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  UINT_SCALE, MAX_INPUT_SIDE, MAX_INPUT_PIXELS, scaledInputSize, fitInputSize, planTiles, needsUpscale
} from '../src/renderer/src/lib/upscaleTiles.js'

test('escala 4x: imagem pequena passa inteira, sem redução', () => {
  assert.deepEqual(scaledInputSize(640, 480), { w: 640, h: 480 })
  assert.equal(UINT_SCALE, 4)
})

test('tetos: maior lado limitado, proporção mantida', () => {
  assert.deepEqual(scaledInputSize(4000, 3000), { w: 1280, h: 960 })
  assert.deepEqual(scaledInputSize(300, 4000), { w: 96, h: 1280 })
  assert.deepEqual(scaledInputSize(MAX_INPUT_SIDE, 10), { w: 1280, h: 10 })
})

test('fitInputSize: teto de tempo (~30s no WASM) limita os pixels', () => {
  const big = fitInputSize(4000, 3000)
  assert.ok(big.w * big.h <= MAX_INPUT_PIXELS, `${big.w}x${big.h}`)
  assert.ok(big.w <= 1280 && big.h <= 960)
  const small = fitInputSize(600, 450)
  assert.deepEqual(small, { w: 600, h: 450 }) // nativo preservado
  const sq = fitInputSize(2000, 2000, 1280)
  assert.ok(sq.w * sq.h <= MAX_INPUT_PIXELS)
})

test('needsUpscale: fonte que já resolve a impressão não é degradada', () => {
  // pin 44mm a 300 DPI ≈ 605px; fonte de 1600px já resolve com folga
  assert.equal(needsUpscale(1600, 605), false)
  assert.equal(needsUpscale(700, 605), true)
  // foto 20x30 ≈ 3685px: fonte de 2000px ainda precisa
  assert.equal(needsUpscale(2000, 3685), true)
  assert.equal(needsUpscale(5000, 3685), false)
  // sem alvo: teto absoluto
  assert.equal(needsUpscale(3000, null), false)
  assert.equal(needsUpscale(1000, null), true)
})

test('tiles: imagem menor que o tile vira um tile só, sem crop', () => {
  const tiles = planTiles(100, 80)
  assert.equal(tiles.length, 1)
  assert.deepEqual(tiles[0], {
    src: { x: 0, y: 0, w: 100, h: 80 },
    dst: { x: 0, y: 0, w: 100, h: 80 },
    crop: { x: 0, y: 0 }
  })
})

test('tiles: núcleos particionam a imagem sem sobreposição nem buracos', () => {
  const W = 700
  const H = 300
  const tiles = planTiles(W, H)
  const covered = new Set()
  for (const t of tiles) {
    for (let y = t.dst.y; y < t.dst.y + t.dst.h; y++) {
      for (let x = t.dst.x; x < t.dst.x + t.dst.w; x++) {
        const key = `${x},${y}`
        assert.ok(!covered.has(key), `pixel ${key} coberto duas vezes`)
        covered.add(key)
      }
    }
    // src contém o núcleo inteiro, dentro da imagem
    assert.ok(t.src.x <= t.dst.x && t.src.y <= t.dst.y)
    assert.ok(t.src.x + t.src.w >= t.dst.x + t.dst.w)
    assert.ok(t.src.y + t.src.h >= t.dst.y + t.dst.h)
    assert.ok(t.src.x >= 0 && t.src.y >= 0)
    assert.ok(t.src.x + t.src.w <= W && t.src.y + t.src.h <= H)
    // crop aponta do início do src até o núcleo
    assert.equal(t.crop.x, t.dst.x - t.src.x)
    assert.equal(t.crop.y, t.dst.y - t.src.y)
  }
  assert.equal(covered.size, W * H)
})

test('tiles: margem de contexto só onde há vizinho (bordas clampadas)', () => {
  const tiles = planTiles(512, 256, { tile: 256, overlap: 16 })
  assert.equal(tiles.length, 2)
  // tile da esquerda: sem margem à esquerda, com margem à direita
  assert.deepEqual(tiles[0].src, { x: 0, y: 0, w: 272, h: 256 })
  assert.deepEqual(tiles[1].src, { x: 240, y: 0, w: 272, h: 256 })
  assert.deepEqual(tiles[1].crop, { x: 16, y: 0 })
})

test('tiles: última linha/coluna menor não estoura a imagem', () => {
  const tiles = planTiles(300, 300, { tile: 256, overlap: 16 })
  const last = tiles[tiles.length - 1]
  assert.deepEqual(last.dst, { x: 256, y: 256, w: 44, h: 44 })
  assert.deepEqual(last.src, { x: 240, y: 240, w: 60, h: 60 })
})
