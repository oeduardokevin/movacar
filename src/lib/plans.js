// =====================================================================
//  Planos mensais (quinzenal e semanal).
//  O site calcula e mostra; o servidor (client_subscribe) recalcula tudo
//  na hora de assinar, com as mesmas regras:
//    mensalidade = preço do plano + deslocamento por visita × visitas
//    1º mês: − o mesmo desconto da 1ª lavagem, só para quem nunca lavou
// =====================================================================
import { SIZES, sizeKey } from '../config'
import { toMin, toHHMM } from './format'
import { lunchFor, hitsLunch, dayLimits, hoursFor } from './schedule'

export const PLAN_DEFAULTS = {
  active: true,
  maxKm: 15, // plano só até 15 km da base: visita fixa todo mês longe demais come o lucro
  freqs: {
    quinzenal: { label: 'Quinzenal', visits: 2, prices: { P: 125, M: 159, SUV: 195, G: 229 } },
    semanal: { label: 'Semanal', visits: 4, prices: { P: 239, M: 299, SUV: 369, G: 435 } },
  },
}
export const FREQ_IDS = ['quinzenal', 'semanal']
export const FREQ_TEXT = {
  quinzenal: { every: 'a cada 15 dias', short: '2 lavagens por mês' },
  semanal: { every: 'toda semana', short: '4 lavagens por mês' },
}
export const SUB_STATUS = {
  aguardando_pagamento: { label: 'Aguardando pagamento', tone: 'warn' },
  ativa: { label: 'Ativa', tone: 'good' },
  pausada: { label: 'Pausada', tone: 'warn' },
  cancelada: { label: 'Cancelada', tone: 'bad' },
}
export const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function plansOf(settings) {
  const p = settings?.plans || {}
  const freqs = {}
  for (const id of FREQ_IDS) {
    const d = PLAN_DEFAULTS.freqs[id]
    const c = p.freqs?.[id] || {}
    freqs[id] = { ...d, ...c, prices: { ...d.prices, ...(c.prices || {}) } }
  }
  return { ...PLAN_DEFAULTS, ...p, freqs }
}

// Desconto de boas-vindas = o mesmo desconto da 1ª lavagem avulsa daquele porte
export function welcomeDiscount(settings, size) {
  const k = sizeKey(size)
  const list = Number(settings?.prices?.[k] ?? SIZES.find((x) => x.id === k)?.price) || 0
  const promo = settings?.promo
  if (!promo?.active) return 0
  const pp = Number(promo.prices?.[k] ?? promo.price)
  return pp > 0 ? Math.max(0, list - pp) : 0
}

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100

// Conta completa do plano. `km` = distância de carro até onde o carro sempre fica.
export function planQuote(settings, { freq, size, km, newClient = true }) {
  const plans = plansOf(settings)
  const f = plans.freqs[freq]
  const k = size ? sizeKey(size) : null
  if (!f || !k) return null
  const price = Number(f.prices[k]) || 0
  const visits = Number(f.visits) || 2
  const listPrice = Number(settings?.prices?.[k] ?? SIZES.find((x) => x.id === k)?.price) || 0
  const listMonthly = listPrice * visits
  const hasKm = km != null && !Number.isNaN(Number(km))
  const extraKm = hasKm ? Math.max(0, Math.ceil(Number(km) - (Number(settings?.freeKm) || 0))) : 0
  const feeVisit = settings?.feeEnabled === false ? 0 : round2(extraKm * (Number(settings?.feePerKm) || 0))
  const fee = round2(feeVisit * visits)
  const monthly = round2(price + fee)
  const discount = newClient ? welcomeDiscount(settings, k) : 0
  const tooFar = hasKm && Number(km) > (Number(plans.maxKm) || 15)
  return {
    freq, size: k, label: f.label, visits, price, listPrice, listMonthly,
    saving: Math.max(0, listMonthly - price), savingPct: listMonthly ? Math.round((1 - price / listMonthly) * 100) : 0,
    perWash: round2(price / visits), km: hasKm ? Number(km) : null, extraKm, feeVisit, fee, monthly,
    discount, firstCharge: round2(monthly - discount), tooFar, maxKm: plans.maxKm,
  }
}

// O "a partir de" de cada frequência (menor porte, sem deslocamento)
export const planFrom = (settings, freq) => Math.min(...SIZES.map((s) => Number(plansOf(settings).freqs[freq].prices[s.id]) || Infinity))

// Horários fixos que cabem a lavagem do porte (sem passar do fim do dia nem atravessar o almoço)
export function planSlots(settings, size, weekday) {
  const minutes = Number(settings?.durations?.[sizeKey(size)]) || SIZES.find((x) => x.id === sizeKey(size))?.minutes || 90
  // um dia qualquer com esse dia da semana, só para ler o horário de funcionamento
  const d = new Date(2026, 0, 4 + weekday) // 04/01/2026 é domingo
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const h = hoursFor(settings, iso)
  const lim = dayLimits(settings, iso)
  const lastStart = lim.lastStart ?? h.close * 60
  const latestEnd = lim.latestEnd ?? h.close * 60
  const lunch = lunchFor(settings)
  const fixed = Array.isArray(settings?.fixedSlots) && settings.fixedSlots.length ? settings.fixedSlots : []
  return fixed.filter((t) => {
    const s = toMin(t)
    return s >= h.open * 60 && s <= lastStart && s + minutes <= latestEnd && !hitsLunch(lunch, s, minutes)
  }).map((t) => toHHMM(toMin(t)))
}

// Próximas datas do horário fixo (para gerar as lavagens do mês). Semanal: toda semana; quinzenal: semana sim, semana não.
export function planDates(sub, fromISO, days = 31) {
  const out = []
  const step = sub.freq === 'semanal' ? 7 : 14
  const start = new Date(`${fromISO}T12:00:00`)
  const first = new Date(start)
  first.setDate(first.getDate() + ((Number(sub.weekday) - first.getDay() + 7) % 7))
  for (let d = new Date(first); (d - start) / 864e5 < days; d.setDate(d.getDate() + step)) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}

// Receita recorrente (assinaturas ativas)
export const mrr = (subs) => (subs || []).filter((x) => x.status === 'ativa').reduce((a, x) => a + (Number(x.monthly) || 0), 0)
