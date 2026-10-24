// Prepara a foto tirada no celular: gira conforme a câmera, reduz e converte para JPEG.
// Uma foto de 4–8 MB vira ~250 KB, que sobe rápido até no 4G fraco.
async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { /* navegador antigo */ }
  const url = URL.createObjectURL(file)
  try {
    return await new Promise((ok, fail) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => fail(new Error('Não deu para ler essa imagem.')); img.src = url })
  } finally { setTimeout(() => URL.revokeObjectURL(url), 4000) }
}

export async function compressImage(file, max = 1600, quality = 0.8) {
  if (!file || !String(file.type || '').startsWith('image/')) throw new Error('Escolha uma foto.')
  const src = await decode(file)
  const w = src.width || src.naturalWidth
  const h = src.height || src.naturalHeight
  if (!w || !h) throw new Error('Não deu para ler essa imagem.')
  const k = Math.min(1, max / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height)
  src.close?.()
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', quality))
  if (!blob) throw new Error('Não deu para preparar a foto.')
  return blob
}

export const blobToDataUrl = (blob) => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => fail(new Error('Não deu para ler a foto.')); r.readAsDataURL(blob) })
