import { fromISODate, today, toMin, toHHMM, addDays, toISODate } from './format'
import { SIZES } from '../config'

const ACTIVE = (b) => b.status !== 'cancelado'
const isTeam = (state) => state.session?.role === 'admin'

// As regras do cliente (data de abertura e limite de 1 ano) valem sempre na tela pública de agendamento,
// mesmo que quem esteja com o navegador aberto seja a equipe. Só o painel passa { team: true } para marcar em qualquer data.

// Até quantos dias à frente o cliente pode agendar (o servidor confere o mesmo limite).
export const BOOK_AHEAD_DAYS = 365

// Antecedência mínima para o cliente agendar, em horas (Configurações > Horários > settings.minAdvanceHours).
// Ex.: com 24 h, quem agenda às 21h de segunda só consegue horários a partir das 21h de terça.
// O servidor confere a mesma regra no client_book (erro ANTECEDENCIA). A equipe, pelo painel, marca em qualquer horário.
export const DEFAULT_MIN_ADVANCE_HOURS = 24
export function minAdvanceHours(settings) {
  const v = settings?.minAdvanceHours
  const h = Number(v)
  return v == null || v === '' || Number.isNaN(h) ? DEFAULT_MIN_ADVANCE_HOURS : Math.max(0, h)
}
// Primeiro momento em que o cliente pode marcar: agora + antecedência mínima.
export const earliestStart = (settings) => new Date(Date.now() + minAdvanceHours(settings) * 3600e3)

// Primeiro dia que o cliente consegue agendar: o mais tarde entre hoje, a data de abertura da agenda
// (Configurações > Horários) e o dia em que vence a antecedência mínima.
export function firstBookableDay(state, { team = false } = {}) {
  const t = today()
  if (team) return t
  const st = state.settings
  const start = st.bookingStart || t
  const e = earliestStart(st)
  let soon = toISODate(e)
  // se a antecedência já passou do último horário daquele dia, a agenda do cliente começa no dia seguinte
  if (e.getHours() * 60 + e.getMinutes() > lastStartMin(st, soon)) soon = addDays(soon, 1)
  return [t, start, soon].sort().pop()
}

// Último horário de início possível num dia, em minutos (último horário fixo, settings.lastStart ou o fechamento)
function lastStartMin(st, dateISO) {
  const fixed = dayHoursOwn(st, dateISO) ? [] : fixedSlotsOf(st)
  if (fixed.length) return fixed[fixed.length - 1]
  const { lastStart } = dayLimits(st, dateISO)
  return lastStart != null ? lastStart : hoursFor(st, dateISO).close * 60
}
export const lastBookableDay = () => addDays(today(), BOOK_AHEAD_DAYS)

// Horário de funcionamento de um dia. Um dia da semana pode ter horário próprio em settings.dayHours
// (ex.: sábado das 8h às 14h = { 6: { open: 8, close: 14 } }); os demais usam openHour/closeHour.
export function hoursFor(settings, dateISO) {
  const own = settings.dayHours?.[fromISODate(dateISO).getDay()]
  const open = Number(own?.open ?? settings.openHour)
  const close = Number(own?.close ?? settings.closeHour)
  return { open, close }
}

// Hora do relógio em minutos: aceita 13 (horas) ou '13:10'
export const clockMin = (v) => (typeof v === 'string' && v.includes(':') ? toMin(v) : Number(v) * 60)

// Pausa para almoço { start, end } em minutos, ou null (settings.lunch = { start: '13:10', end: '14:00' } ou em horas: { start: 13, end: 14 })
export function lunchFor(settings) {
  const l = settings.lunch
  if (!l || l.start == null || l.end == null || l.start === '' || l.end === '') return null
  const start = clockMin(l.start), end = clockMin(l.end)
  return end > start ? { start, end } : null
}

// Horários fixos do dia (settings.fixedSlots = ['08:00', '09:50', ...]). Vazio = horários de X em X minutos (slotStep).
export const fixedSlotsOf = (settings) => (Array.isArray(settings.fixedSlots) ? settings.fixedSlots.filter((x) => /^\d{2}:\d{2}$/.test(x)).map(toMin).sort((a, b) => a - b) : [])
const dayHoursOwn = (settings, dateISO) => Boolean(settings.dayHours?.[fromISODate(dateISO).getDay()])

// Último início e término máximo do dia, em minutos (só nos dias sem horário próprio em dayHours)
export function dayLimits(settings, dateISO) {
  const own = settings.dayHours?.[fromISODate(dateISO).getDay()]
  if (own || settings.lastStart == null || settings.lastStart === '') return { lastStart: null, latestEnd: null }
  const lastStart = Number(settings.lastStart) * 60
  const latestEnd = settings.latestEnd != null && settings.latestEnd !== '' ? Number(settings.latestEnd) * 60 : lastStart + 120
  return { lastStart, latestEnd }
}
// A lavagem [início, início + minutos) atravessa a pausa para almoço?
export const hitsLunch = (lunch, start, minutes) => Boolean(lunch && start < lunch.end && start + minutes > lunch.start)

// Folgas e bloqueios da equipe (Configurações › Horários): settings.blocks = { 'AAAA-MM-DD': { all: true, note } | { times: ['08:00', ...], note } }
// all = o dia inteiro fechado; times = só esses horários fechados. O servidor confere o mesmo (erro HORARIO_BLOQUEADO).
export function blockOf(settings, dateISO) {
  const b = settings?.blocks?.[dateISO]
  if (!b) return null
  const times = Array.isArray(b.times) ? b.times.filter((x) => /^\d{2}:\d{2}$/.test(x)) : []
  if (!b.all && !times.length) return null
  return { all: Boolean(b.all), times, note: b.note || '' }
}

// Dia aberto: num dia da semana em que atendemos e, para o cliente, dentro do período liberado e sem folga no dia.
export function dayIsOpen(state, dateISO, { team = false } = {}) {
  if (!state.settings.openDays.includes(fromISODate(dateISO).getDay())) return false
  if (team) return true
  if (blockOf(state.settings, dateISO)?.all) return false
  return dateISO >= firstBookableDay(state) && dateISO <= lastBookableDay()
}

// Tempo que uma lavagem ocupa na agenda: serviço + folga de segurança + deslocamento,
// e nunca menos que o intervalo entre horários.
export const spanOf = (minutes, st) => Math.max((minutes || 60) + (Number(st.safetyMin) || 0) + (Number(st.travelBuffer) || 0), st.slotStep || 0)

// Horários livres de um dia, considerando duração do serviço, deslocamento e nº de equipes.
export function availableSlots(state, dateISO, minutes, ignoreId, opts = {}) {
  const st = state.settings
  if (!dateISO || !dayIsOpen(state, dateISO, opts)) return []
  const block = blockOf(st, dateISO)
  if (block?.all) return []
  const { open: openH, close: closeH } = hoursFor(st, dateISO)
  const open = openH * 60
  const close = closeH * 60
  // No modo online só a equipe recebe a agenda inteira; os demais usam os horários ocupados (busy)
  const source = state.remote && !isTeam(state) ? state.busy || [] : state.bookings
  const dayBookings = source.filter((b) => b.date === dateISO && ACTIVE(b) && b.id !== ignoreId)
  let minStart = 0
  if (opts.team) {
    // painel: no dia de hoje, só horários com pelo menos 1h30 pela frente
    const now = new Date()
    if (dateISO === today()) minStart = now.getHours() * 60 + now.getMinutes() + 90
  } else {
    // cliente: só horários depois da antecedência mínima (24 h por padrão)
    const e = earliestStart(st)
    const eISO = toISODate(e)
    if (dateISO < eISO) return []
    if (dateISO === eISO) minStart = e.getHours() * 60 + e.getMinutes()
  }
  const out = []
  // Com pausa para almoço, os horários recomeçam no fim da pausa (ex.: 8h, 9h30, 11h · 14h, 15h30)
  const lunch = lunchFor(st)
  const { lastStart, latestEnd } = dayLimits(st, dateISO)
  // Último horário de início (settings.lastStart) e hora máxima para terminar (settings.latestEnd):
  // a lavagem pode começar até o fechamento e terminar depois dele. Sem eles, termina até o fechamento.
  const fits = (s) => (lastStart != null ? s <= lastStart && s + minutes <= latestEnd : s + minutes <= close)
  const starts = []
  const until = lastStart != null ? lastStart : close
  const fixed = dayHoursOwn(st, dateISO) ? [] : fixedSlotsOf(st)
  if (fixed.length) {
    for (const s of fixed) if (s >= open && fits(s) && !hitsLunch(lunch, s, minutes)) starts.push(s)
  } else if (lunch && lunch.start > open && lunch.end < close) {
    for (let s = open; s + minutes <= lunch.start; s += st.slotStep) starts.push(s)
    for (let s = lunch.end; s <= until; s += st.slotStep) if (fits(s)) starts.push(s)
  } else {
    for (let s = open; s <= until; s += st.slotStep) if (fits(s) && !hitsLunch(lunch, s, minutes)) starts.push(s)
  }
  for (const start of starts) {
    if (start < minStart) continue
    if (block && block.times.includes(toHHMM(start))) continue
    const end = start + spanOf(minutes, st)
    const overlapping = dayBookings.filter((b) => {
      const bs = toMin(b.start)
      return bs < end && start < bs + spanOf(b.minutes, st)
    }).length
    if (overlapping < (st.teams || 1)) out.push(toHHMM(start))
  }
  return out
}

// Para o painel, que pode marcar em qualquer horário: o que a equipe precisa saber antes de salvar.
// Devolve as lavagens que ficam a menos do intervalo mínimo desse horário e se ele cai fora do expediente.
export function timeWarnings(state, dateISO, start, minutes, ignoreId) {
  const st = state.settings
  if (!dateISO || !/^\d{2}:\d{2}$/.test(start || '')) return { clashes: [], closedDay: false, offHours: false, blocked: false }
  const at = toMin(start)
  const clashes = state.bookings
    .filter((b) => b.date === dateISO && ACTIVE(b) && b.id !== ignoreId && toMin(b.start) < at + spanOf(minutes, st) && at < toMin(b.start) + spanOf(b.minutes, st))
    .sort((a, b) => toMin(a.start) - toMin(b.start))
  const closedDay = !st.openDays.includes(fromISODate(dateISO).getDay())
  const { open, close } = hoursFor(st, dateISO)
  const lunch = lunchFor(st)
  const inLunch = !closedDay && hitsLunch(lunch, at, minutes)
  const lim = dayLimits(st, dateISO)
  const late = lim.lastStart != null ? at > lim.lastStart || at + minutes > lim.latestEnd : at + minutes > close * 60
  const offHours = !closedDay && (at < open * 60 || late || inLunch)
  const block = blockOf(st, dateISO)
  const blocked = Boolean(block && (block.all || block.times.includes(start)))
  return { clashes, closedDay, offHours, inLunch, open, close, blocked, blockNote: blocked ? block.note : '' }
}

// Horários normais de um dia (sem contar lavagens marcadas nem bloqueios): é o que dá para bloquear um a um.
export function daySlotTimes(state, dateISO) {
  const st = state.settings
  const minutes = Math.min(...SIZES.map((x) => Number(st.durations?.[x.id]) || 60))
  return availableSlots({ settings: { ...st, blocks: {} }, bookings: [], busy: [], remote: false }, dateISO, minutes, undefined, { team: true })
}

export function nextOpenDays(state, count = 14, opts = {}) {
  const out = []
  const from = firstBookableDay(state, opts)
  for (let i = 0; out.length < count && i < 60; i++) {
    const iso = addDays(from, i)
    if (dayIsOpen(state, iso, opts)) out.push(iso)
  }
  return out
}

export function sortByDateTime(a, b) {
  return a.date === b.date ? toMin(a.start) - toMin(b.start) : a.date < b.date ? -1 : 1
}
