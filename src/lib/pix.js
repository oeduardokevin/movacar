// =====================================================================
//  Pix "copia e cola" / QR Code com valor (padrão BR Code do Banco Central)
//  Gera o código estático da chave da empresa com o valor da lavagem.
// =====================================================================

const clean = (v, max) => String(v || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9 .\-/]/g, '')
  .toUpperCase().trim().slice(0, max)

const field = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`

// CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF)
export function crc16(str) {
  let crc = 0xffff
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

// Deixa a chave no formato que o Pix espera
export function normalizePixKey(key, type) {
  const k = String(key || '').trim()
  const d = k.replace(/\D/g, '')
  if (type === 'celular') return d ? `+55${d.replace(/^55(?=\d{10,11}$)/, '')}` : ''
  if (type === 'cpf' || type === 'cnpj') return d
  if (type === 'email') return k.toLowerCase()
  return k
}

export function pixKeyError(key, type) {
  const k = normalizePixKey(key, type)
  if (!k) return 'Informe a chave Pix.'
  if (type === 'celular' && !/^\+55\d{10,11}$/.test(k)) return 'Celular com DDD, só números. Ex.: 31 99999-9999'
  if (type === 'cpf' && k.length !== 11) return 'CPF precisa ter 11 números.'
  if (type === 'cnpj' && k.length !== 14) return 'CNPJ precisa ter 14 números.'
  if (type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)) return 'E-mail inválido.'
  if (type === 'aleatoria' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return 'Chave aleatória inválida (formato 0000-...).'
  return ''
}

/**
 * Monta o código Pix com valor.
 * @param {{key:string,type:string,name:string,city:string,amount:number,txid?:string,message?:string}} o
 */
export function pixPayload({ key, type, name, city, amount, txid, message }) {
  const k = normalizePixKey(key, type)
  const info = message ? clean(message, 40) : ''
  const merchant = field('00', 'br.gov.bcb.pix') + field('01', k) + (info ? field('02', info) : '')
  const tx = clean(txid, 25).replace(/[^A-Z0-9]/g, '') || '***'
  const parts = [
    field('00', '01'),
    field('26', merchant),
    field('52', '0000'),
    field('53', '986'),
    amount > 0 ? field('54', Number(amount).toFixed(2)) : '',
    field('58', 'BR'),
    field('59', clean(name, 25) || 'MOVACAR'),
    field('60', clean(city, 15) || 'BRASIL'),
    field('62', field('05', tx)),
  ].join('')
  const base = `${parts}6304`
  return base + crc16(base)
}
