import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  solveHomography, applyHomography, invertHomography,
  straightenDstQuad, pointInQuad, warpPixels, reflectIndex, extendedPixels
} from '../src/renderer/src/lib/perspective.js'

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps

test('homografia identidade: cantos nos cantos', () => {
  const q = [[0, 0], [100, 0], [100, 100], [0, 100]]
  const h = solveHomography(q, q)
  for (const [x, y] of q) {
    const [u, v] = applyHomography(h, x, y)
    assert.ok(near(u, x) && near(v, y), `${x},${y} -> ${u},${v}`)
  }
})

test('homografia trapézio: mapeia cada canto ao destino', () => {
  const src = [[10, 30], [90, 30], [110, 110], [0, 110]] // topo mais curto (perspectiva)
  const dst = [[0, 0], [100, 0], [100, 100], [0, 100]]
  const h = solveHomography(src, dst)
  src.forEach(([x, y], i) => {
    const [u, v] = applyHomography(h, x, y)
    assert.ok(near(u, dst[i][0], 1e-5) && near(v, dst[i][1], 1e-5), `canto ${i}: ${u},${v}`)
  })
})

test('inversa: ida e volta reproduz o ponto', () => {
  const src = [[5, 40], [95, 25], [105, 120], [0, 95]]
  const dst = [[0, 0], [100, 0], [100, 100], [0, 100]]
  const h = solveHomography(src, dst)
  const hi = invertHomography(h)
  for (const [x, y] of [[50, 70], [20, 30], [80, 110]]) {
    const [u, v] = applyHomography(h, x, y)
    const [x2, y2] = applyHomography(hi, u, v)
    assert.ok(near(x2, x, 1e-5) && near(y2, y, 1e-5), `${x},${y} -> ${x2},${y2}`)
  }
})

test('dst do endireitamento: retângulo centrado, lados = média das arestas', () => {
  const src = [[20, 40], [80, 30], [90, 110], [10, 100]] // ~60×70 inclinado
  const dst = straightenDstQuad(src)
  // é retângulo axis-aligned?
  assert.ok(near(dst[0][1], dst[1][1]) && near(dst[3][1], dst[2][1]))
  assert.ok(near(dst[0][0], dst[3][0]) && near(dst[1][0], dst[2][0]))
  const w = dst[1][0] - dst[0][0]
  const h = dst[3][1] - dst[0][1]
  const top = Math.hypot(80 - 20, 30 - 40)
  const bot = Math.hypot(90 - 10, 110 - 100)
  assert.ok(near(w, (top + bot) / 2, 1e-9))
  assert.ok(h > 50 && h < 90)
  // centrado no centroide da fonte
  const cx = src.reduce((s, p) => s + p[0], 0) / 4
  assert.ok(near((dst[0][0] + dst[1][0]) / 2, cx))
})

test('pointInQuad: dentro, fora e nos dois sentidos de ordem', () => {
  const q = [[10, 10], [90, 10], [90, 90], [10, 90]]
  assert.ok(pointInQuad(50, 50, q))
  assert.ok(!pointInQuad(5, 50, q))
  assert.ok(!pointInQuad(50, 95, q))
  assert.ok(pointInQuad(50, 50, [...q].reverse()))
})

function solidImage(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y)
    const i = (y * w + x) * 4
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
  }
  return data
}
const px = (buf, w, x, y) => Array.from(buf.slice((y * w + x) * 4, (y * w + x) * 4 + 4))

test('warp: trapézio endireita e cantos fora do quad ficam transparentes', () => {
  const W = 40
  const H = 40
  // esquerda vermelha, direita azul (gradiente x simples p/ checar o centro)
  const img = solidImage(W, H, (x) => [x * 6, 0, 255 - x * 6])
  const srcQuad = [[6, 12], [33, 12], [39, 38], [0, 38]] // topo menor: inclinado p/ trás
  const dstQuad = straightenDstQuad(srcQuad)
  const out = warpPixels(img, W, H, srcQuad, dstQuad, W, H)
  assert.ok(out)
  const at = (x, y) => px(out, W, x, y)
  // centro do retângulo destino ~ centroide (20, 25): cor de x≈20
  const c = at(20, 25)
  assert.ok(Math.abs(c[0] - 120) < 25 && Math.abs(c[2] - 135) < 25, `centro: ${c}`)
  assert.equal(c[3], 255)
  // canto superior da saída está fora do destino (retângulo < foto): transparente
  assert.deepEqual(at(0, 0), [0, 0, 0, 0])
  assert.deepEqual(at(39, 0), [0, 0, 0, 0])
})

test('warp identidade: quadrilátero = imagem inteira reproduz a fonte', () => {
  const W = 20
  const H = 12
  const img = solidImage(W, H, (x, y) => [x * 12, y * 20, 128])
  const quad = [[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]]
  const out = warpPixels(img, W, H, quad, quad, W, H)
  for (let y = 0; y < H; y += 5) for (let x = 0; x < W; x += 7) {
    assert.deepEqual(px(out, W, x, y), px(img, W, x, y), `pixel ${x},${y}`)
  }
})

test('reflectIndex: espelha nas duas bordas', () => {
  assert.equal(reflectIndex(5, 2, 6), 5)
  assert.equal(reflectIndex(1, 2, 6), 2)
  assert.equal(reflectIndex(0, 2, 6), 3)
  assert.equal(reflectIndex(6, 2, 6), 5)
  assert.equal(reflectIndex(7, 2, 6), 4)
  assert.equal(reflectIndex(3, 3, 4), 3)
})

test('extendedPixels reflect: fora do retângulo copia o espelho do interior', () => {
  const W = 8
  const H = 6
  const img = solidImage(W, H, (x, y) => [x * 30, y * 40, 7])
  const rect = { x0: 2, y0: 1, x1: 6, y1: 5 }
  const out = extendedPixels(img, W, H, rect, 'reflect')
  // interior intacto
  assert.deepEqual(px(out, W, 3, 3), px(img, W, 3, 3))
  // esquerda: x=0 espelha x=3 (relativo a [2,6))
  assert.equal(px(out, W, 0, 3)[0], px(img, W, 3, 3)[0])
  // direita: x=7 espelha x=4
  assert.equal(px(out, W, 7, 3)[0], px(img, W, 4, 3)[0])
  // canto: espelha nos dois eixos
  assert.deepEqual(px(out, W, 0, 0), px(img, W, 3, 1))
  assert.equal(px(out, W, 0, 0)[3], 255)
})

test('extendedPixels edge: fora do retângulo estica a borda', () => {
  const W = 8
  const H = 6
  const img = solidImage(W, H, (x, y) => [x * 30, y * 40, 7])
  const rect = { x0: 2, y0: 1, x1: 6, y1: 5 }
  const out = extendedPixels(img, W, H, rect, 'edge')
  assert.deepEqual(px(out, W, 0, 0), px(img, W, 2, 1))
  assert.deepEqual(px(out, W, 7, 5), px(img, W, 5, 4))
})

test('warp: homografia degenerada retorna null', () => {
  const img = solidImage(10, 10, () => [0, 0, 0])
  const bad = [[5, 5], [5, 5], [5, 5], [5, 5]]
  assert.equal(warpPixels(img, 10, 10, bad, bad, 10, 10), null)
})
