// Formatos de fábrica (RF01). Medidas em mm.
// Botões: diâmetro visível; a arte impressa inclui a sangria (bleedMm por lado).
// Fotos: largura x altura visíveis (cm da spec convertidos para mm).

export const PRESET_FORMATS = [
  { id: 'btn-32', name: 'Botão 32mm', nameEn: 'Button 32mm', kind: 'round', diameterMm: 32, bleedMm: 3, preset: true },
  { id: 'btn-44', name: 'Botão 44mm', nameEn: 'Button 44mm', kind: 'round', diameterMm: 44, bleedMm: 3, preset: true },
  { id: 'btn-58', name: 'Botão 58mm', nameEn: 'Button 58mm', kind: 'round', diameterMm: 58, bleedMm: 3, preset: true },
  { id: 'photo-3x4', name: 'Foto 3×4', nameEn: 'Photo 3×4', kind: 'rect', widthMm: 30, heightMm: 40, bleedMm: 0, preset: true },
  { id: 'photo-10x15', name: 'Foto 10×15', nameEn: 'Photo 10×15', kind: 'rect', widthMm: 100, heightMm: 150, bleedMm: 0, preset: true },
  { id: 'photo-13x18', name: 'Foto 13×18', nameEn: 'Photo 13×18', kind: 'rect', widthMm: 130, heightMm: 180, bleedMm: 0, preset: true },
  { id: 'photo-15x21', name: 'Foto 15×21', nameEn: 'Photo 15×21', kind: 'rect', widthMm: 150, heightMm: 210, bleedMm: 0, preset: true },
  { id: 'photo-20x25', name: 'Foto 20×25', nameEn: 'Photo 20×25', kind: 'rect', widthMm: 200, heightMm: 250, bleedMm: 0, preset: true },
  { id: 'photo-20x30', name: 'Foto 20×30', nameEn: 'Photo 20×30', kind: 'rect', widthMm: 200, heightMm: 300, bleedMm: 0, preset: true }
]

export function visibleSizeMm(format) {
  if (format.kind === 'round') return { w: format.diameterMm, h: format.diameterMm }
  return { w: format.widthMm, h: format.heightMm }
}

// Tamanho externo da arte (área visível + sangria nos dois lados).
export function outerSizeMm(format) {
  const v = visibleSizeMm(format)
  const b = Number(format.bleedMm) || 0
  return { w: v.w + b * 2, h: v.h + b * 2 }
}

// Tamanho total ocupado na folha: arte + respiro até a linha de corte.
// A tesoura corta na tracejada, afastada da arte para não raspar o desenho.
export function cutSizeMm(format, cutOffsetMm) {
  const o = outerSizeMm(format)
  const off = Number(cutOffsetMm) || 0
  return { w: o.w + off * 2, h: o.h + off * 2 }
}

export function formatLabel(format, locale) {
  if (locale && locale.startsWith('en') && format.nameEn) return format.nameEn
  return format.name
}
