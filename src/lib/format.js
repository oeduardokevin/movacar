const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const money = (v) => brl.format(Number(v) || 0)
export const money0 = (v) => (Number.isInteger(Number(v)) ? brl0 : brl).format(Number(v) || 0)
export const km = (v) => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`

export const pad = (n) => String(n).padStart(2, '0')
export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fromISODate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => toISODate(new Date())
export const addDays = (iso, n) => { const d = fromISODate(iso); d.setDate(d.getDate() + n); return toISODate(d) }
export const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
export const toHHMM = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`

const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const WDS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MON = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MONS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const weekday = (iso, short) => (short ? WDS : WD)[fromISODate(iso).getDay()]
export const monthName = (m, short) => (short ? MONS : MON)[m]
export const WEEKDAYS_SHORT = WDS
export const dateLong = (iso) => { const d = fromISODate(iso); return `${WD[d.getDay()]}, ${d.getDate()} de ${MON[d.getMonth()]}` }
export const dateShort = (iso) => { const d = fromISODate(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` }
export const dateFull = (iso) => { const d = fromISODate(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` }
export const relDay = (iso) => {
  const t = today()
  if (iso === t) return 'Hoje'
  if (iso === addDays(t, 1)) return 'Amanhã'
  if (iso === addDays(t, -1)) return 'Ontem'
  return dateLong(iso).replace(/^./, (c) => c.toUpperCase())
}
// ================================================================ máscaras de digitação (pt-BR)
// Regra da casa: todo número digitado no site ou no app passa por uma destas máscaras, e todo
// número mostrado passa por money/num/pct/km/phoneMask/cepMask/plateMask. Nada de formatar "na mão".
const group3 = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '.')

// Lê o que as máscaras escrevem ("1.234,56", "53,59", "-10,00") ou um número de verdade
export const parseBR = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const s = String(v ?? '').trim()
  const n = Number(s.replace(/[^\d,]/g, '').replace(',', '.')) || 0
  return /^[-−]/.test(s) ? -n : n
}
// Valor em reais, digitado como na maquininha: os números entram pelos centavos (5 3 5 9 -> 53,59).
// Com `negative`, a tecla "-" troca o sinal (desconto).
export const maskMoney = (v, { negative = false } = {}) => {
  const s = String(v ?? '')
  const d = s.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9) // até 9.999.999,99
  if (!d) return ''
  const c = d.padStart(3, '0')
  const out = `${group3(c.slice(0, -2))},${c.slice(-2)}`
  return negative && (s.match(/[-−]/g) || []).length % 2 === 1 ? `-${out}` : out
}
// Número -> texto do campo de valor (53.59 -> "53,59"; 0 -> vazio, para aparecer o "0,00" de exemplo)
export const moneyText = (n) => {
  const c = Math.round((Number(n) || 0) * 100)
  return c ? `${c < 0 ? '-' : ''}${maskMoney(String(Math.abs(c)))}` : ''
}
// Quantidade, km, %: vírgula decimal, sem letras, com limite de casas e teto opcional
export const maskDecimal = (v, { decimals = 2, max, intLen = 6 } = {}) => {
  const s = String(v ?? '').replace(/\./g, ',').replace(/[^\d,]/g, '')
  const i = s.indexOf(',')
  const int = (i < 0 ? s : s.slice(0, i)).replace(/^0+(?=\d)/, '').slice(0, intLen)
  let out = i >= 0 && decimals > 0 ? `${int || '0'},${s.slice(i + 1).replace(/,/g, '').slice(0, decimals)}` : int
  if (max != null && parseBR(out) > max) out = numText(max, decimals)
  return out
}
export const maskInt = (v, { max, len = 6 } = {}) => maskDecimal(v, { decimals: 0, max, intLen: len })
// Número -> texto do campo (2.5 -> "2,5"; vazio continua vazio)
export const numText = (n, decimals = 2) => {
  if (n === '' || n == null || Number.isNaN(Number(n))) return ''
  const k = 10 ** decimals
  return String(Math.round(Number(n) * k) / k).replace('.', ',')
}

export const phoneMask = (v) => {
  const raw = String(v || '')
  let d = raw.replace(/\D/g, '')
  const plus = raw.trim().startsWith('+')
  // Com o código do país (+55 31 9...): colado, vindo do preenchimento automático ou digitado. Fica só DDD + número.
  if (d.startsWith('55') && d.length > 11 && (plus || d.length === 13)) d = d.slice(2)
  else if (plus && '55'.startsWith(d.slice(0, 2))) return d.length > 2 ? `+55 ${phoneMask(d.slice(2))}` : `+${d}` // ainda digitando o +55
  d = d.slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
export const PHONE_PLACEHOLDER = '(31) 90000-0000'
export const telLink = (v) => { const d = String(v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d ? `tel:+55${d}` : undefined }
export const cepMask = (v) => { const d = String(v || '').replace(/\D/g, '').slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d }
// Placa: antiga (ABC-1234) ou Mercosul (ABC1D23). Só aceita letra e número no lugar certo.
export const plateMask = (v) => {
  let out = ''
  for (const ch of String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')) {
    const i = out.length
    if (i >= 7) break
    const L = ch >= 'A' && ch <= 'Z'
    if (i < 3 ? L : i === 4 ? true : !L) out += ch
  }
  return out.length >= 5 && !(out[4] >= 'A' && out[4] <= 'Z') ? `${out.slice(0, 3)}-${out.slice(3)}` : out
}
export const cpfMask = (v) => {
  const d = String(v || '').replace(/\D/g, '').slice(0, 11)
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
}
export const cnpjMask = (v) => {
  const d = String(v || '').replace(/\D/g, '').slice(0, 14)
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2')
}
// Chave Pix conforme o tipo escolhido
export const pixKeyMask = (type, v) => {
  if (type === 'celular') return phoneMask(v)
  if (type === 'cpf') return cpfMask(v)
  if (type === 'cnpj') return cnpjMask(v)
  if (type === 'email') return String(v || '').replace(/\s/g, '').toLowerCase().slice(0, 77)
  return String(v || '').replace(/[^0-9a-fA-F-]/g, '').toLowerCase().slice(0, 36)
}

// ---------------------------------------------------------------- números mostrados na tela
export const num = (v, decimals = 2) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: decimals })
export const pct = (v, decimals = 2) => `${num(v, decimals)}%`
// Valor para planilha (CSV): sempre com duas casas e vírgula
export const csvMoney = (v) => (Number(v) || 0).toFixed(2).replace('.', ',')
export const digits = (v) => String(v || '').replace(/\D/g, '')
export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)
export const minutesLabel = (m) => { if (m == null || m === '' || isNaN(m)) return '–'; const h = Math.floor(m / 60); const r = Math.round(m % 60); return h ? `${h} h ${String(r).padStart(2, '0')} min` : `${r} min` }
