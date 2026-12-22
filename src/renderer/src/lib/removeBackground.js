// Remoção de fundo local (WASM/ONNX na CPU, via @imgly/background-removal).
// O import é dinâmico: o chunk pesado só carrega quando a ação é usada.

export async function removeImageBackground(source, onProgress) {
  const mod = await import('@imgly/background-removal')
  const blob = await mod.removeBackground(source, {
    progress: (key, current, total) => {
      if (onProgress) onProgress(key, total > 0 ? Math.round((current / total) * 100) : 0)
    },
    output: { format: 'image/png', quality: 0.9 },
    rescale: true
  })
  return URL.createObjectURL(blob)
}

export async function sourceBlobOf({ file = null, url = null }) {
  if (file) return file
  const res = await fetch(url)
  return res.blob()
}
