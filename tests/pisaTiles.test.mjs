import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPisaTiles, PISA_MAX_LR_PIXELS } from '../src/main/ai/pisaTiles.js'

test('tiles pisa: núcleos particionam a entrada sem sobreposição', () => {
  const W = 500
  const H = 375
  const covered = new Set()
  for (const t of planPisaTiles(W, H)) {
    assert.ok(t.src.x <= t.dst.x && t.src.y <= t.dst.y)
    assert.ok(t.src.x + t.src.w >= t.dst.x + t.dst.w)
    assert.ok(t.src.x + t.src.w <= W && t.src.y + t.src.h <= H)
    for (let y = t.dst.y; y < t.dst.y + t.dst.h; y++) {
      for (let x = t.dst.x; x < t.dst.x + t.dst.w; x++) {
        const key = `${x},${y}`
        assert.ok(!covered.has(key), `pixel ${key} duas vezes`)
        covered.add(key)
      }
    }
  }
  assert.equal(covered.size, W * H)
})

test('tiles pisa: teto de pixels LR documentado', () => {
  assert.equal(PISA_MAX_LR_PIXELS, 260000)
  // 500x375 típico de pin: ceil(500/128) x ceil(375/128) = 4x3 tiles
  assert.equal(planPisaTiles(500, 375).length, 12)
})
