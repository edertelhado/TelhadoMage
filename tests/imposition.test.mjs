import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeGrid, buildPages, enterManualCopies, leaveManualCopies } from '../src/renderer/src/lib/imposition.js'
import { outerSizeMm, cutSizeMm, PRESET_FORMATS } from '../src/renderer/src/lib/presets.js'

const btn44 = PRESET_FORMATS.find((f) => f.id === 'btn-44') // 44 + 3mm*2 = 50mm externo
const btn58 = PRESET_FORMATS.find((f) => f.id === 'btn-58')

test('grade A4 para botão 44mm (externo 50mm), margem 5 e gap 3', () => {
  assert.deepEqual(outerSizeMm(btn44), { w: 50, h: 50 })
  const g = computeGrid(outerSizeMm(btn44), 5, 3)
  // largura útil 200mm: floor((200+3)/(50+3)) = 3 ; altura útil 287: floor(290/53)=5
  assert.equal(g.cols, 3)
  assert.equal(g.rows, 5)
  assert.equal(g.perPage, 15)
})

test('tamanho de corte = arte + respiro dos dois lados', () => {
  assert.deepEqual(cutSizeMm(btn44, 2.5), { w: 55, h: 55 }) // 44 + 3*2 sangria + 2.5*2 respiro
  assert.deepEqual(cutSizeMm(btn44, 0), { w: 50, h: 50 })
  const g = computeGrid(cutSizeMm(btn44, 2.5), 5, 3)
  assert.equal(g.perPage, 15) // 3 x 5 continua cabendo
})

test('botão 58mm externo 64mm cabe 3x4 na A4', () => {
  const g = computeGrid(outerSizeMm(btn58), 5, 3)
  assert.equal(g.cols, 3) // floor(203/67)=3
  assert.equal(g.rows, 4) // floor(290/67)=4
})

test('sequential alterna as imagens em cada bloco', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }, { id: 'c', copies: 0 }],
    mode: 'sequential', perPage: 6, selectedId: null
  })
  assert.deepEqual(pages[0], ['a', 'b', 'c', 'a', 'b', 'c'])
})

test('sequential respeita limite de cópias por imagem', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 2 }, { id: 'b', copies: 0 }],
    mode: 'sequential', perPage: 4, selectedId: null
  })
  const flat = pages.flat()
  assert.equal(flat.filter((x) => x === 'a').length, 2)
  assert.ok(flat.includes('b'))
})

test('page-per-image: primeira folha só da primeira imagem', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'page-per-image', perPage: 3, selectedId: null
  })
  assert.deepEqual(pages[0], ['a', 'a', 'a'])
  assert.deepEqual(pages[1], ['b', 'b', 'b'])
})

test('fill-single repete a imagem selecionada', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'fill-single', perPage: 4, selectedId: 'b'
  })
  assert.deepEqual(pages, [['b', 'b', 'b', 'b']])
})

test('half divide a folha ao meio entre duas imagens', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'half', perPage: 6, selectedId: null
  })
  assert.deepEqual(pages[0], ['a', 'a', 'a', 'b', 'b', 'b'])
})

test('foto 20x30 (200x300mm) não cabe na A4: grade mínima 1x1', () => {
  const f = PRESET_FORMATS.find((x) => x.id === 'photo-20x30')
  const g = computeGrid(outerSizeMm(f), 5, 3)
  assert.equal(g.perPage, 1)
})

test('sequential sem limite de cópias: exatamente 1 folha cheia (termina)', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'sequential', perPage: 15, selectedId: null
  })
  assert.equal(pages.length, 1)
  assert.equal(pages[0].length, 15)
  assert.ok(pages[0].every(Boolean))
})

test('sequential com cópias finitas pagina exatamente o total', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 3 }, { id: 'b', copies: 3 }],
    mode: 'sequential', perPage: 4, selectedId: null
  })
  assert.equal(pages.flat().filter(Boolean).length, 6)
  assert.equal(pages.length, 2)
})

test('half sem limite: 1 folha', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'half', perPage: 10, selectedId: null
  })
  assert.equal(pages.length, 1)
})

test('manual: 3 imagens com 1 cópia cada ocupam só o início da folha', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 1 }, { id: 'b', copies: 1 }, { id: 'c', copies: 1 }],
    mode: 'manual', perPage: 15, selectedId: null
  })
  assert.equal(pages.length, 1)
  assert.deepEqual(pages[0].slice(0, 3), ['a', 'b', 'c'])
  assert.ok(pages[0].slice(3).every((x) => x === null))
})

test('manual: cópias 0 não imprime a imagem; cópias repetem em sequência', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 2 }, { id: 'c', copies: 1 }],
    mode: 'manual', perPage: 6, selectedId: null
  })
  assert.deepEqual(pages[0], ['b', 'b', 'c', null, null, null])
})

test('manual: pagina quando as cópias passam de uma folha', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 5 }],
    mode: 'manual', perPage: 2, selectedId: null
  })
  assert.equal(pages.length, 3)
  assert.equal(pages.flat().filter(Boolean).length, 5)
})

test('manual: tudo zerado = uma folha em branco', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }],
    mode: 'manual', perPage: 4, selectedId: null
  })
  assert.deepEqual(pages, [[null, null, null, null]])
})

test('entrar no manual: só cópias automáticas 0 viram 1', () => {
  const images = [
    { id: 'a', copies: 0, copiesAuto: true },
    { id: 'b', copies: 0, copiesAuto: false }, // usuário escolheu "não imprime" no manual
    { id: 'c', copies: 3, copiesAuto: true },
    { id: 'd', copies: 2, copiesAuto: false }
  ]
  enterManualCopies(images)
  assert.deepEqual(images.map((i) => i.copies), [1, 0, 3, 2])
})

test('sair do manual: só automáticas em 1 voltam para 0', () => {
  const images = [
    { id: 'a', copies: 1, copiesAuto: true },
    { id: 'b', copies: 5, copiesAuto: true }, // editada pelo usuário: não é mais o padrão
    { id: 'c', copies: 1, copiesAuto: false }, // limite escolhido pelo usuário: respeita
    { id: 'd', copies: 0, copiesAuto: false }
  ]
  leaveManualCopies(images)
  assert.deepEqual(images.map((i) => i.copies), [0, 5, 1, 0])
})

test('bug: ir ao manual e voltar não impede a folha de ser preenchida', () => {
  const images = [
    { id: 'a', copies: 0, copiesAuto: true },
    { id: 'b', copies: 0, copiesAuto: true }
  ]
  enterManualCopies(images)
  assert.deepEqual(images.map((i) => i.copies), [1, 1])
  leaveManualCopies(images)
  assert.deepEqual(images.map((i) => i.copies), [0, 0])

  const seq = buildPages({ images, mode: 'sequential', perPage: 15 })
  assert.equal(seq.flat().filter(Boolean).length, 15)
  const fill = buildPages({ images, mode: 'fill-single', perPage: 15, selectedId: 'a' })
  assert.deepEqual(fill, [Array(15).fill('a')])

  // ida e volta de novo: o manual continua funcionando
  enterManualCopies(images)
  const manual = buildPages({ images, mode: 'manual', perPage: 15 })
  assert.deepEqual(manual[0].slice(0, 2), ['a', 'b'])
  assert.ok(manual[0].slice(2).every((x) => x === null))
})

test('bug: imagem adicionada no manual volta a preencher ao sair dele', () => {
  const images = [{ id: 'a', copies: 1, copiesAuto: true }] // criada com o modo manual ativo
  leaveManualCopies(images)
  assert.equal(images[0].copies, 0)
  const pages = buildPages({ images, mode: 'fill-single', perPage: 12, selectedId: 'a' })
  assert.deepEqual(pages, [Array(12).fill('a')])
})

test('limite de cópias do usuário atravessa a ida e volta do manual', () => {
  const images = [
    { id: 'a', copies: 2, copiesAuto: false },
    { id: 'b', copies: 0, copiesAuto: true }
  ]
  enterManualCopies(images)
  leaveManualCopies(images)
  assert.deepEqual(images.map((i) => i.copies), [2, 0])
  const pages = buildPages({ images, mode: 'sequential', perPage: 6 })
  assert.equal(pages.flat().filter((x) => x === 'a').length, 2)
  assert.equal(pages.flat().filter(Boolean).length, 6)
})

test('bug: foto 10x15 (2 por folha) com 4 imagens gera a página 2', () => {
  const images = ['a', 'b', 'c', 'd'].map((id) => ({ id, copies: 0 }))
  assert.deepEqual(
    buildPages({ images, mode: 'sequential', perPage: 2 }),
    [['a', 'b'], ['c', 'd']]
  )
  assert.deepEqual(
    buildPages({ images, mode: 'half', perPage: 2 }),
    [['a', 'b'], ['c', 'd']]
  )
})

test('sequential ilimitado: resto na última folha continua preenchendo', () => {
  const images = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, copies: 0 }))
  const pages = buildPages({ images, mode: 'sequential', perPage: 2 })
  assert.deepEqual(pages, [['a', 'b'], ['c', 'd'], ['e', 'a']])
})

test('misto finito+ilimitado: todas aparecem, limite finito respeitado', () => {
  const images = [
    { id: 'a', copies: 1 }, { id: 'b', copies: 0 },
    { id: 'c', copies: 0 }, { id: 'd', copies: 0 }
  ]
  const pages = buildPages({ images, mode: 'sequential', perPage: 2 })
  assert.equal(pages.length, 2)
  assert.equal(pages.flat().filter((x) => x === 'a').length, 1)
  assert.deepEqual([...new Set(pages.flat())].sort(), ['a', 'b', 'c', 'd'])
})

test('fill-single: cópias finitas além de uma folha geram as outras páginas', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 30 }, { id: 'b', copies: 0 }],
    mode: 'fill-single', perPage: 15, selectedId: 'a'
  })
  assert.equal(pages.length, 2)
  assert.equal(pages.flat().filter((x) => x === 'a').length, 30)
  assert.ok(pages[1].every((x) => x === 'a'))
})

test('fill-single: 5 cópias a 2 por folha = 3 páginas (última parcial)', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 5 }],
    mode: 'fill-single', perPage: 2, selectedId: 'a'
  })
  assert.deepEqual(pages, [['a', 'a'], ['a', 'a'], ['a', null]])
})

test('sequential misto: cópia finita não é truncada pelas ilimitadas', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 2 }],
    mode: 'sequential', perPage: 2, selectedId: null
  })
  assert.equal(pages.flat().filter((x) => x === 'b').length, 2)
  assert.ok(pages.flat().includes('a'))
})

test('sequential misto: [3, ∞, 2] fecha as contagens finitas', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 3 }, { id: 'b', copies: 0 }, { id: 'c', copies: 2 }],
    mode: 'sequential', perPage: 6, selectedId: null
  })
  assert.equal(pages.flat().filter((x) => x === 'a').length, 3)
  assert.equal(pages.flat().filter((x) => x === 'c').length, 2)
  assert.ok(pages.flat().includes('b'))
})

test('half com 1 casa por folha: a segunda imagem do par também sai', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 0 }],
    mode: 'half', perPage: 1, selectedId: null
  })
  assert.deepEqual(pages, [['a'], ['b']])
})

test('half com 1 casa por folha: finita da segunda imagem não some', () => {
  const pages = buildPages({
    images: [{ id: 'a', copies: 0 }, { id: 'b', copies: 2 }],
    mode: 'half', perPage: 1, selectedId: null
  })
  assert.equal(pages.flat().filter((x) => x === 'b').length, 2)
  assert.ok(pages.flat().includes('a'))
})

test('half ilimitado com 4 imagens: pares seguintes geram as outras páginas', () => {
  const images = ['a', 'b', 'c', 'd'].map((id) => ({ id, copies: 0 }))
  const pages = buildPages({ images, mode: 'half', perPage: 15, selectedId: null })
  assert.deepEqual([...new Set(pages.flat())].sort(), ['a', 'b', 'c', 'd'])
  assert.equal(pages.length, 2)
})

test('half finito [2,2,2,2]: contagens exatas, um par por folha', () => {
  const images = ['a', 'b', 'c', 'd'].map((id) => ({ id, copies: 2 }))
  const pages = buildPages({ images, mode: 'half', perPage: 15, selectedId: null })
  for (const id of ['a', 'b', 'c', 'd']) {
    assert.equal(pages.flat().filter((x) => x === id).length, 2)
  }
  assert.equal(pages.length, 2)
})

test('sem imagens: nenhuma página', () => {
  assert.deepEqual(buildPages({ images: [], mode: 'sequential', perPage: 4 }), [])
})
