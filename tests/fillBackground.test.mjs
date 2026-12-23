import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverRect, imgSize, normalizeFill } from '../src/renderer/src/lib/fillBackground.js'

test('cover: foto paisagem em molde quadrado corta os lados', () => {
  const r = coverRect(400, 200, 100, 100)
  assert.deepEqual(r, { sx: 100, sy: 0, sw: 200, sh: 200 })
})

test('cover: foto retrato em molde quadrado corta topo/base', () => {
  const r = coverRect(200, 400, 100, 100)
  assert.deepEqual(r, { sx: 0, sy: 100, sw: 200, sh: 200 })
})

test('cover: mesma proporção não corta nada', () => {
  assert.deepEqual(coverRect(300, 200, 150, 100), { sx: 0, sy: 0, sw: 300, sh: 200 })
})

test('cover: pin redondo usa o retângulo do molde (círculo corta depois)', () => {
  const r = coverRect(1000, 800, 520, 520)
  assert.equal(r.sw, 800)
  assert.ok(r.sx > 0)
})

test('normalizeFill: legado white vira sólida branca; padrões e repasse', () => {
  assert.deepEqual(normalizeFill({ fillMode: 'white' }), { mode: 'solid', color1: '#ffffff', color2: '#999999', radial: 0.75 })
  assert.deepEqual(normalizeFill({}), { mode: 'solid', color1: '#ffffff', color2: '#999999', radial: 0.75 })
  assert.deepEqual(
    normalizeFill({ fillMode: 'linear', fillColor: '#ff0000', fillColor2: '#0000ff' }),
    { mode: 'linear', color1: '#ff0000', color2: '#0000ff', radial: 0.75 }
  )
  assert.equal(normalizeFill({ fillMode: 'radial' }).mode, 'radial')
  assert.equal(normalizeFill({ fillMode: 'radial', fillRadial: 1.5 }).radial, 1.5)
  assert.equal(normalizeFill({ fillMode: 'radial', fillRadial: 0.01 }).radial, 0.1) // clamp inferior
  assert.equal(normalizeFill({ fillMode: 'radial', fillRadial: 99 }).radial, 2) // clamp superior
  assert.equal(normalizeFill({}).radial, 0.75)
  assert.equal(normalizeFill({ fillMode: 'blur' }).mode, 'blur')
  assert.equal(normalizeFill({ fillMode: 'lixo' }).mode, 'solid')
})

test('imgSize: prefere naturalWidth/naturalHeight', () => {
  assert.deepEqual(imgSize({ naturalWidth: 640, naturalHeight: 480, width: 320, height: 240 }), { w: 640, h: 480 })
  assert.deepEqual(imgSize({ width: 320, height: 240 }), { w: 320, h: 240 })
})
