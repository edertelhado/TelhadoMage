import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/renderer/src/stores/app.js'

function freshStore() {
  setActivePinia(createPinia())
  return useAppStore()
}

test('resetAll limpa imagens e restaura os ajustes da folha', () => {
  const store = freshStore()
  store.images = [
    { id: 'a', name: 'a.png', url: 'blob:fake-a', copies: 3, copiesAuto: false, version: 2, edit: {} },
    { id: 'b', name: 'b.png', url: 'blob:fake-b', copies: 0, copiesAuto: true, version: 0, edit: {} }
  ]
  store.selectedImageId = 'b'
  store.activeFormatId = 'photo-10x15'
  store.mode = 'manual'
  store.marginMm = 12
  store.gapMm = 0
  store.cutOffsetMm = 3
  store.guideMode = 'both'
  store.printVisibleGuide = true
  assert.equal(store.canReset, true)

  store.resetAll()

  assert.deepEqual(store.images, [])
  assert.equal(store.selectedImageId, null)
  assert.equal(store.activeFormatId, 'btn-44')
  assert.equal(store.mode, 'sequential')
  assert.equal(store.marginMm, 5)
  assert.equal(store.gapMm, 3)
  assert.equal(store.cutOffsetMm, 0.6)
  assert.equal(store.guideMode, 'cut')
  assert.equal(store.printVisibleGuide, false)
  assert.equal(store.canReset, false)
})

test('canReset fica ativo só com ajuste alterado (sem imagens)', () => {
  const store = freshStore()
  assert.equal(store.canReset, false)
  store.marginMm = 6
  assert.equal(store.canReset, true)
  store.marginMm = 5
  assert.equal(store.canReset, false)
})

test('resetAll mantém formatos personalizados e idioma', () => {
  const store = freshStore()
  store.customFormats = [{ id: 'custom-1', name: 'Meu', kind: 'round', diameterMm: 50, bleedMm: 3, preset: false }]
  store.locale = 'en'
  store.activeFormatId = 'custom-1'
  store.resetAll()
  assert.deepEqual(store.customFormats.map((f) => f.id), ['custom-1'])
  assert.equal(store.locale, 'en')
  assert.equal(store.activeFormatId, 'btn-44')
})
