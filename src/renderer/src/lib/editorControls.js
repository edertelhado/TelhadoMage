// Alças de redimensionar sempre visíveis no editor (Fabric).
//
// A foto cobre o molde (cover) e quase sempre transborda o canvas do editor;
// as alças nasceriam nos cantos da foto, fora da área visível/clicável, e a
// seleção pareceria "sumida". Prender cada controle dentro do canvas resolve:
// renderização e hit-test usam o mesmo positionHandler (oCoords no Fabric 6)
// e a matemática do resize/girar usa o ponteiro, não a posição renderizada
// da alça, então arrastar continua funcionando.

export function clampControlPoint(p, width, height, inset) {
  const maxX = Math.max(inset, width - inset)
  const maxY = Math.max(inset, height - inset)
  return {
    x: Math.min(Math.max(p.x, inset), maxX),
    y: Math.min(Math.max(p.y, inset), maxY),
  }
}

export function wrapControlsClamped(obj) {
  for (const control of Object.values(obj.controls ?? {})) {
    const original = control.positionHandler.bind(control)
    control.positionHandler = (dim, finalMatrix, fabricObject, currentControl) => {
      const p = original(dim, finalMatrix, fabricObject, currentControl)
      const canvas = fabricObject.canvas
      if (!canvas) return p
      const inset = (fabricObject.cornerSize || 13) / 2 + 1
      const clamped = clampControlPoint(p, canvas.getWidth(), canvas.getHeight(), inset)
      p.x = clamped.x
      p.y = clamped.y
      return p
    }
  }
  return obj
}
