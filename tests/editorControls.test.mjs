import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampControlPoint, wrapControlsClamped } from '../src/renderer/src/lib/editorControls.js'

test('ponto dentro do canvas fica onde está', () => {
  assert.deepEqual(clampControlPoint({ x: 100, y: 200 }, 640, 560, 7.5), { x: 100, y: 200 })
})

test('ponto fora do canvas (foto em cover transbordando) é preso na borda', () => {
  assert.deepEqual(clampControlPoint({ x: -300, y: -40 }, 640, 560, 7.5), { x: 7.5, y: 7.5 })
  assert.deepEqual(clampControlPoint({ x: 1200, y: 900 }, 640, 560, 7.5), { x: 632.5, y: 552.5 })
})

test('canvas menor que o inset não inverte o intervalo', () => {
  const p = clampControlPoint({ x: 500, y: 500 }, 10, 8, 7.5)
  assert.equal(p.x, 7.5)
  assert.equal(p.y, 7.5)
})

function fakeObject() {
  return {
    cornerSize: 13,
    controls: {
      // positionHandler real do Fabric usa `this` (o controle)
      br: {
        x: -100,
        positionHandler() { return { x: this.x, y: 9999 } }
      },
      tl: {
        x: 50,
        positionHandler() { return { x: this.x, y: 60 } }
      }
    }
  }
}

const fabricObject = {
  cornerSize: 13,
  canvas: { getWidth: () => 640, getHeight: () => 560 }
}

test('wrapControlsClamped prende as alças no canvas preservando o handler original', () => {
  const obj = wrapControlsClamped(fakeObject())
  const inset = 13 / 2 + 1
  assert.deepEqual(
    obj.controls.br.positionHandler(null, null, fabricObject, obj.controls.br),
    { x: inset, y: 560 - inset }
  )
  assert.deepEqual(
    obj.controls.tl.positionHandler(null, null, fabricObject, obj.controls.tl),
    { x: 50, y: 60 }
  )
})

test('sem canvas no objeto, a posição original é devolvida intacta', () => {
  const obj = wrapControlsClamped(fakeObject())
  assert.deepEqual(
    obj.controls.br.positionHandler(null, null, { cornerSize: 13, canvas: null }, obj.controls.br),
    { x: -100, y: 9999 }
  )
})

test('objeto sem controles não quebra e é devolvido', () => {
  const obj = {}
  assert.equal(wrapControlsClamped(obj), obj)
})
