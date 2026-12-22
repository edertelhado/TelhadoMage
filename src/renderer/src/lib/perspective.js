// Matemática pura de perspectiva (sem DOM/Canvas — testável em Node).
//
// Uma homografia (matriz 3×3) mapeia os 4 cantos de um quadrilátero da foto
// "torta" para um retângulo. Endireitar = warp inversa: para cada pixel do
// retângulo de saída, volta-se à foto original. Pixels cuja origem cai fora
// do quadrilátero ficam transparentes — são exatamente os triângulos que o
// preenchimento de fundo (blur/reflexo) ou um modelo de inpainting cobrem.

function solveLinear(A, b) {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < n; col++) {
    let piv = col
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r
    if (Math.abs(M[piv][col]) < 1e-12) return null
    ;[M[col], M[piv]] = [M[piv], M[col]]
    const d = M[col][col]
    for (let j = col; j <= n; j++) M[col][j] /= d
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const f = M[r][col]
      if (f === 0) continue
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j]
    }
  }
  return M.map((row) => row[n])
}

export function solveHomography(src, dst) {
  const A = []
  const b = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]
    const [u, v] = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  const h = solveLinear(A, b)
  if (!h) return null
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]
}

export function applyHomography(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8]
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]
}

export function invertHomography(h) {
  const [a, b, c, d, e, f, g, i, j] = h
  const A = e * j - f * i
  const B = -(d * j - f * g)
  const C = d * i - e * g
  const det = a * A + b * B + c * C
  if (Math.abs(det) < 1e-12) return null
  const s = 1 / det
  return [
    A * s, (c * i - b * j) * s, (b * f - c * e) * s,
    B * s, (a * j - c * g) * s, (c * d - a * f) * s,
    C * s, (b * g - a * i) * s, (a * e - b * d) * s
  ]
}

// Retângulo destino do endireitamento: centrado no centroide do quadrilátero,
// com largura/altura médias das arestas opostas (compensa o encurtamento
// pela perspectiva sem inventar tamanho). Ordem: TL, TR, BR, BL.
export function straightenDstQuad(srcQuad) {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
  const w = (dist(srcQuad[0], srcQuad[1]) + dist(srcQuad[3], srcQuad[2])) / 2
  const h = (dist(srcQuad[0], srcQuad[3]) + dist(srcQuad[1], srcQuad[2])) / 2
  const cx = srcQuad.reduce((s, p) => s + p[0], 0) / 4
  const cy = srcQuad.reduce((s, p) => s + p[1], 0) / 4
  return [
    [cx - w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2],
    [cx + w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2]
  ]
}

// Quadrilátero convexo (qualquer sentido): sinais das áreas das arestas iguais.
export function pointInQuad(px, py, quad) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i]
    const [bx, by] = quad[(i + 1) % 4]
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
    if (Math.abs(cross) < 1e-9) continue
    const s = cross > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}

function sampleBilinear(src, sw, sh, x, y, out, oi) {
  const x0 = Math.max(0, Math.min(sw - 1, Math.floor(x)))
  const y0 = Math.max(0, Math.min(sh - 1, Math.floor(y)))
  const x1 = Math.min(x0 + 1, sw - 1)
  const y1 = Math.min(y0 + 1, sh - 1)
  const fx = Math.max(0, Math.min(1, x - x0))
  const fy = Math.max(0, Math.min(1, y - y0))
  for (let c = 0; c < 4; c++) {
    const v00 = src[(y0 * sw + x0) * 4 + c]
    const v10 = src[(y0 * sw + x1) * 4 + c]
    const v01 = src[(y1 * sw + x0) * 4 + c]
    const v11 = src[(y1 * sw + x1) * 4 + c]
    out[oi + c] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy
  }
}

// Índice espelhado dentro de [lo, hi): triângulo contínuo nas bordas.
export function reflectIndex(i, lo, hi) {
  const len = hi - lo
  if (len <= 1) return lo
  let t = (i - lo) % (2 * len)
  if (t < 0) t += 2 * len
  if (t >= len) t = 2 * len - 1 - t
  return lo + t
}

// Preenche fora de `rect` ({x0,y0,x1,y1} em pixels, x1/y1 exclusivos)
// amostrando dentro do retângulo: 'edge' estica a borda, 'reflect' espelha.
// O interior fica intacto. Retorna um array novo.
export function extendedPixels(data, w, h, rect, mode) {
  const out = new Uint8ClampedArray(data)
  const x0 = Math.max(0, Math.min(w, Math.floor(rect.x0)))
  const y0 = Math.max(0, Math.min(h, Math.floor(rect.y0)))
  const x1 = Math.max(x0 + 1, Math.min(w, Math.ceil(rect.x1)))
  const y1 = Math.max(y0 + 1, Math.min(h, Math.ceil(rect.y1)))
  const mapX = (x) => mode === 'reflect'
    ? reflectIndex(x, x0, x1)
    : Math.max(x0, Math.min(x1 - 1, x))
  const mapY = (y) => mode === 'reflect'
    ? reflectIndex(y, y0, y1)
    : Math.max(y0, Math.min(y1 - 1, y))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) continue
      const si = (mapY(y) * w + mapX(x)) * 4
      const di = (y * w + x) * 4
      out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = data[si + 3]
    }
  }
  return out
}

// Warp inversa completa sobre pixels RGBA crus.
// srcQuad/dstQuad em pixels da imagem fonte (espaço "source"); a saída tem
// outW×outH com a mesma proporção (escala uniforme ou por eixo). Retorna
// RGBA novo, transparente onde a origem está fora do quadrilátero.
export function warpPixels(src, sw, sh, srcQuad, dstQuad, outW, outH) {
  const h = solveHomography(dstQuad, srcQuad)
  if (!h) return null
  const out = new Uint8ClampedArray(outW * outH * 4)
  const sx = outW / sw
  const sy = outH / sh
  for (let oy = 0; oy < outH; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      const [psx, psy] = applyHomography(h, (ox + 0.5) / sx - 0.5, (oy + 0.5) / sy - 0.5)
      if (!pointInQuad(psx, psy, srcQuad)) continue
      const oi = (oy * outW + ox) * 4
      sampleBilinear(src, sw, sh, psx, psy, out, oi)
    }
  }
  return out
}
