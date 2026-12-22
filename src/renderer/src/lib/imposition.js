// Imposição (RF04): distribuição automática das imagens na folha A4.
// Funções puras — testadas em tests/imposition.test.mjs.

export const PAPER = { wMm: 210, hMm: 297 }

export function computeGrid(formatOuter, marginMm, gapMm) {
  const availW = PAPER.wMm - marginMm * 2
  const availH = PAPER.hMm - marginMm * 2
  const cols = Math.max(1, Math.floor((availW + gapMm) / (formatOuter.w + gapMm)))
  const rows = Math.max(1, Math.floor((availH + gapMm) / (formatOuter.h + gapMm)))
  return { cols, rows, perPage: cols * rows }
}

/**
 * Cópias automáticas ao entrar/sair do modo manual.
 * `copiesAuto` = o valor atual de `copies` é o padrão do sistema para o modo
 * (0 nos modos de preenchimento, 1 no manual) e não foi escolhido pelo usuário.
 * Ao sair do manual, só as automáticas voltam para 0 — senão o 1 viraria um
 * limite finito e os modos de preenchimento parariam de cobrir a folha
 * (o usuário era obrigado a remover e re-adicionar as imagens).
 * Limites definidos pelo usuário (copiesAuto=false) são sempre respeitados.
 */
export function enterManualCopies(images) {
  for (const img of images) {
    if (img.copiesAuto && !img.copies) img.copies = 1
  }
}

export function leaveManualCopies(images) {
  for (const img of images) {
    if (img.copiesAuto && img.copies === 1) img.copies = 0
  }
}

/**
 * Monta as páginas de slots.
 * images: [{ id, copies }] copies = 0/undefined significa "sem limite".
 * mode:
 *  - 'manual'        sem preencher: só as cópias definidas por imagem, em sequência;
 *                    copies = 0 significa "não imprimir esta imagem"
 *  - 'fill-single'   todas as casas com a imagem selecionada (ou a primeira)
 *  - 'page-per-image' uma folha inteira para cada imagem, em sequência
 *  - 'half'          cada folha dividida ao meio: 1ª metade = uma imagem, 2ª = outra
 *  - 'sequential'    1 em cada bloco, alternando as imagens em ordem
 * Retorna: Array<Array<imageId|null>> (uma entrada por página)
 */
export function buildPages({ images, mode, perPage, selectedId = null }) {
  if (!images || images.length === 0 || perPage <= 0) return []

  // Manual: nunca completa a grade. Sequência linear = cada imagem repetida
  // `copies` vezes seguidas; o resto da folha fica em branco (null).
  if (mode === 'manual') {
    const flat = []
    for (const img of images) {
      const n = img.copies && img.copies > 0 ? Math.floor(img.copies) : 0
      for (let k = 0; k < n; k++) flat.push(img.id)
    }
    if (flat.length === 0) return [Array(perPage).fill(null)]
    const pages = []
    for (let s = 0; s < flat.length; s += perPage) {
      const chunk = flat.slice(s, s + perPage)
      while (chunk.length < perPage) chunk.push(null)
      pages.push(chunk)
    }
    return pages
  }
  const remaining = new Map(images.map((i) => [i.id, (i.copies && i.copies > 0) ? i.copies : Infinity]))
  const take = (id) => {
    if (id == null) return null
    const left = remaining.get(id)
    if (left === undefined || left <= 0) return null
    if (left !== Infinity) remaining.set(id, left - 1)
    return id
  }
  const MAX_PAGES = 500
  const pages = []
  if (mode === 'fill-single') {
    const target = images.some((i) => i.id === selectedId) ? selectedId : images[0].id
    // Página até esgotar as cópias da alvo (antes parava na primeira página
    // e truncava cópias finitas maiores que uma folha). Ilimitada = 1 folha.
    while (pages.length < MAX_PAGES) {
      const left = remaining.get(target)
      if (left <= 0) break
      const n = left === Infinity ? perPage : Math.min(perPage, left)
      const page = []
      for (let s = 0; s < perPage; s++) page.push(s < n ? take(target) : null)
      if (!page.some(Boolean)) break
      pages.push(page)
      if (left === Infinity) break
    }
    return pages
  }

  if (mode === 'page-per-image') {
    for (const img of images) {
      let left = remaining.get(img.id)
      if (left <= 0) continue
      while (left > 0) {
        const page = []
        const n = left === Infinity ? perPage : Math.min(perPage, left)
        for (let s = 0; s < perPage; s++) page.push(s < n ? take(img.id) : null)
        pages.push(page)
        left = remaining.get(img.id)
        if (left === Infinity) break
      }
    }
    return pages
  }

  // Páginas mínimas quando há cópias ilimitadas: páginas suficientes para
  // cada imagem aparecer ao menos uma vez — sem isto, com cópias ilimitadas
  // e poucas casas por folha (ex.: foto 10x15, 2 por folha, 4 imagens) as
  // últimas imagens nunca entravam na folha. No 'half' cada página só
  // apresenta duas imagens (uma, se houver 1 casa por folha).
  // ATENÇÃO: esse piso NÃO é teto. Com imagens finitas misturadas às
  // ilimitadas, os slots das ilimitadas "roubam" casas das finitas e a
  // contagem só fecha continuando até a última cópia finita sair — parar
  // no piso truncava cópias (bug: [∞, 2] a 2/folha gerava 1 só).
  const finiteTotal = images.reduce((acc, i) => {
    const left = remaining.get(i.id)
    return acc + (left === Infinity ? 0 : left)
  }, 0)
  const finiteLeft = () => images.reduce((acc, i) => {
    const left = remaining.get(i.id)
    return acc + (left === Infinity ? 0 : left)
  }, 0)
  const minPages = mode === 'half'
    ? Math.max(1, Math.ceil(finiteTotal / perPage), Math.ceil(images.length / (perPage === 1 ? 1 : 2)))
    : Math.max(1, Math.ceil(finiteTotal / perPage), Math.ceil(images.length / perPage))

  if (mode === 'half') {
    const half = Math.ceil(perPage / 2)
    const step = perPage === 1 ? 1 : 2 // 1 casa/folha: a 2ª do par nunca seria sorteada
    let idx = 0
    let guard = 0
    while (pages.length < MAX_PAGES && guard++ < 10000 && (pages.length < minPages || finiteLeft() > 0)) {
      const first = images[idx % images.length].id
      const second = images[(idx + 1) % images.length].id
      idx += step
      const page = []
      for (let s = 0; s < perPage; s++) {
        page.push(take(s < half ? first : second) ?? take(second) ?? take(first))
      }
      // Página vazia = par esgotado neste ciclo; o próximo par pode ter
      // cópias — só para se não resta mais nenhuma finita.
      if (page.some(Boolean)) pages.push(page)
      else if (finiteLeft() === 0) break
    }
    return pages
  }

  // sequential (padrão)
  let idx = 0
  let guard = 0
  while (pages.length < MAX_PAGES && guard++ < 10000 && (pages.length < minPages || finiteLeft() > 0)) {
    const page = []
    for (let s = 0; s < perPage; s++) {
      let placed = null
      let tries = 0
      while (!placed && tries++ < images.length) {
        placed = take(images[idx % images.length].id)
        idx++
      }
      page.push(placed)
    }
    if (page.some(Boolean)) pages.push(page)
    else if (finiteLeft() === 0) break
  }
  return pages
}
