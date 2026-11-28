// =====================================================================
//  Promoção de primeira lavagem
//  settings.promo = { active, prices: { P, M, G }, price, start, end }  (datas AAAA-MM-DD, pelo dia DA LAVAGEM)
//  `end` vazio = promoção sem data para acabar (vale para sempre).
//  Um preço por categoria: P = hatch, M = sedã e picape compacta, SUV = SUV, G = grande porte. `price` é o menor deles
//  (o "a partir de", e o que valia quando o preço era único).
//  Vale uma vez por cliente (pelo WhatsApp) e só para lavagens dentro do período.
//  O servidor confere a mesma regra na hora de gravar (client_book): o app só mostra.
// =====================================================================
import { today, fromISODate, monthName, dateShort } from './format'
import { sizeKey, SIZES } from '../config'

// Promoção em vigor (ainda não acabou) ou null
export function promoInfo(settings) {
  const p = settings?.promo
  if (!p || !p.active || !p.start) return null
  const base = Number(p.price) || 0
  const M = Number(p.prices?.M) || base
  // Um preço por categoria. Sem preço próprio: o SUV e o grande porte seguem o M (configuração antiga, de 3 categorias)
  const prices = Object.fromEntries(SIZES.map((x) => [x.id, Number(p.prices?.[x.id]) || (x.id === 'P' ? base : M)]))
  const vals = Object.values(prices)
  if (vals.some((v) => !(v > 0))) return null
  if (p.end && today() > p.end) return null
  return { price: Math.min(...vals), prices, same: vals.every((v) => v === vals[0]), start: p.start, end: p.end || '', forever: !p.end }
}

// A data está dentro do período da promoção? (sem data de fim, vale de `start` em diante)
export const promoCovers = (p, dateISO) => Boolean(p && dateISO && dateISO >= p.start && (!p.end || dateISO <= p.end))

// "em novembro" quando o período cabe num mês só; senão "de 02/11 a 15/12". Sem data de fim: ''.
export function promoWhen(p) {
  if (!p.end) return ''
  const a = fromISODate(p.start), b = fromISODate(p.end)
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `em ${monthName(a.getMonth())}` : `de ${dateShort(p.start)} a ${dateShort(p.end)}`
}

// A promoção vale para este agendamento? Devolve a promoção ou null.
export function promoFor(state, { date, clientId, phone, blocked } = {}) {
  const p = promoInfo(state.settings)
  if (!p || blocked || !promoCovers(p, date)) return null
  const ids = new Set([clientId, ...(phone ? state.clients.filter((c) => c.phone === phone).map((c) => c.id) : [])].filter(Boolean))
  const used = ids.size > 0 && state.bookings.some((b) => b.status !== 'cancelado' && ids.has(b.clientId))
  return used ? null : p
}

// Preço promocional da categoria do carro (o porte antigo XG conta como grande porte)
export const promoPriceFor = (p, sizeId) => p.prices[sizeKey(sizeId)]
// Quanto a pessoa paga: o preço da promoção para o porte, se for menor que o normal
export const promoPrice = (p, listPrice, sizeId) => (p ? Math.min(sizeId ? promoPriceFor(p, sizeId) : p.price, listPrice) : listPrice)

// Quanto a promoção desconta do preço normal: { value, same } (same = o mesmo desconto em todas as categorias)
export function promoOff(p, listPrices) {
  if (!p) return null
  const offs = SIZES.map((x) => (Number(listPrices?.[x.id]) || x.price) - (p.prices[x.id] ?? p.price)).filter((v) => v > 0)
  if (!offs.length) return null
  return { value: Math.max(...offs), same: Math.min(...offs) === Math.max(...offs) }
}
// "R$ 20 de desconto" ou "Até R$ 30 de desconto"
export const promoOffLabel = (off, money0) => (off.same ? `${money0(off.value)} de desconto` : `Até ${money0(off.value)} de desconto`)
