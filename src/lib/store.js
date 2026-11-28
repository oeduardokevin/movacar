// =====================================================================
//  Banco de dados do app.
//  - Sem Supabase configurado: tudo fica salvo no aparelho (modo demonstração).
//  - Com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY: modo online.
//    Equipe: edita localmente e sincroniza (envio imediato + atualização a cada 15 s).
//    Cliente e parceiro: cada ação vai direto para o servidor, que confere tudo.
// =====================================================================
import { useSyncExternalStore } from 'react'
import { DEFAULT_SETTINGS, SIZES, sizeKey, REFERRAL_CATEGORY } from '../config'
import { today, addDays, uid, toMin, toHHMM } from './format'
import { REMOTE, rpc, uploadPhoto, RpcError, callFunction } from './remote'
import { planQuote, planDates, plansOf } from './plans'
import { compressImage, blobToDataUrl } from './photos'

export { REMOTE }
const KEY = REMOTE ? 'movacar:live:v1' : 'movacar:v1'
const OLD_KEY = 'brilho-na-porta:v1'
const META_KEY = 'movacar:live:meta'
const listeners = new Set()
const COLS = ['clients', 'partners', 'bookings', 'transactions', 'applications', 'subscriptions']
// Coleções que só sincronizam depois que o servidor passa a aceitar (migração 007: estoque; 025: parceiros de indicação).
// Até lá ficam só no aparelho e sobem sozinhas na primeira vez que o servidor responder com elas.
const OPTIONAL = ['products', 'referrers']
const colsFor = (caps) => [...COLS, ...OPTIONAL.filter((c) => caps?.[c])]

export const STATUS = {
  agendado: { label: 'Agendado', tone: 'info' },
  confirmado: { label: 'Confirmado', tone: 'info' },
  a_caminho: { label: 'A caminho', tone: 'warn' },
  chegou: { label: 'No local', tone: 'warn' },
  em_lavagem: { label: 'Lavando', tone: 'warn' },
  concluido: { label: 'Concluído', tone: 'good' },
  cancelado: { label: 'Cancelado', tone: 'bad' },
}
export const STATUS_FLOW = ['agendado', 'confirmado', 'a_caminho', 'chegou', 'em_lavagem', 'concluido']
// Status em andamento (equipe já saiu e ainda não terminou)
export const LIVE_STATUS = ['a_caminho', 'chegou', 'em_lavagem']

const baseSettings = () => ({ ...DEFAULT_SETTINGS, prices: Object.fromEntries(SIZES.map((s) => [s.id, s.price])) })
const mergeSettings = (cur, inc) => ({ ...baseSettings(), ...cur, ...inc, referral: { ...baseSettings().referral, ...(cur?.referral || {}), ...(inc?.referral || {}) }, durations: { ...baseSettings().durations, ...(cur?.durations || {}), ...(inc?.durations || {}) }, dirtyMinutes: { ...baseSettings().dirtyMinutes, ...(cur?.dirtyMinutes || {}), ...(inc?.dirtyMinutes || {}) }, prices: { ...baseSettings().prices, ...(cur?.prices || {}), ...(inc?.prices || {}) }, cardFees: { ...baseSettings().cardFees, ...(cur?.cardFees || {}), ...(inc?.cardFees || {}) }, promo: { ...baseSettings().promo, ...(cur?.promo || {}), ...(inc?.promo || {}), prices: { ...baseSettings().promo.prices, ...(cur?.promo?.prices || {}), ...(inc?.promo?.prices || {}) } } })

function blank() {
  return {
    version: 1,
    demo: false,
    remote: REMOTE,
    settings: baseSettings(),
    clients: [],
    bookings: [],
    transactions: [],
    partners: [],
    applications: [],
    subscriptions: [], // planos mensais (quinzenal e semanal)
    products: [], // estoque (equipe: owner 'admin'; parceiro: owner = id dele)
    referrers: [], // parceiros de indicação (oficinas, concessionárias, lojas)
    caps: {},     // o que o servidor já aceita (ex.: products, depois da migração 007)
    busy: [],
    sync: { state: 'ok', at: null },
    session: null,
  }
}
// Estoque criado antes de o servidor aceitar a coleção fica só neste aparelho: não pode sumir ao sair/entrar.
const keepLocalStock = (s) => (s.caps?.products ? [] : s.products || [])
const keepLocalRefs = (s) => (s.caps?.referrers ? [] : s.referrers || [])

function load() {
  try {
    const raw = localStorage.getItem(KEY) || (!REMOTE && localStorage.getItem(OLD_KEY))
    if (raw) {
      const s = JSON.parse(raw)
      const b = blank()
      return { ...b, ...s, remote: REMOTE, busy: s.busy || [], products: s.products || [], referrers: s.referrers || [], caps: s.caps || {}, sync: b.sync, settings: mergeSettings(b.settings, s.settings) }
    }
  } catch (e) { /* armazenamento indisponível */ }
  return REMOTE ? blank() : seed(blank())
}

let state = load()

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, sync: undefined })) } catch (e) { /* ignora */ }
}
function emit() { listeners.forEach((l) => l()) }

export function getState() { return state }
export function setState(updater, { remoteSync = true } = {}) {
  const prev = state
  state = typeof updater === 'function' ? updater(state) : { ...state, ...updater }
  if (REMOTE && remoteSync && prev.session?.role === 'admin' && state.session?.role === 'admin') queueOps(diffOps(prev, state))
  persist()
  emit()
}
const quiet = (updater) => setState(updater, { remoteSync: false })
function subscribe(l) { listeners.add(l); return () => listeners.delete(l) }

export function useStore(selector = (s) => s) {
  return selector(useSyncExternalStore(subscribe, getState, getState))
}

window.addEventListener?.('storage', (e) => {
  if (e.key === KEY && !REMOTE) { state = load(); emit() }
})

// Aviso rápido na tela (o ToastProvider escuta este evento)
export function notify(text) { window.dispatchEvent(new CustomEvent('movacar:toast', { detail: text })) }

// ================================================================ MODO ONLINE
const role = () => (REMOTE ? state.session?.role : null)
const token = () => state.session?.token

// --- equipe: fila de alterações ------------------------------------------
const pending = new Map()
let since = null
let flushing = false
let flushTimer = null
try {
  const meta = JSON.parse(localStorage.getItem(META_KEY) || 'null')
  if (REMOTE && meta) { since = meta.since || null; (meta.pending || []).forEach(([k, op]) => pending.set(k, op)) }
} catch (e) { /* ignora */ }
function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify({ since, pending: [...pending.entries()] })) } catch (e) { /* ignora */ }
}

function diffOps(prev, next) {
  const ops = []
  // o estoque só entra na fila quando o servidor já tem a coleção (senão a alteração se perderia em silêncio)
  for (const c of colsFor(next.caps)) {
    const a = prev[c] || []
    const b = next[c] || []
    if (a === b) continue
    const before = new Map(a.map((x) => [x.id, x]))
    const ids = new Set()
    for (const x of b) { ids.add(x.id); if (before.get(x.id) !== x) ops.push({ c, op: 'upsert', id: x.id, data: x }) }
    for (const x of a) if (!ids.has(x.id)) ops.push({ c, op: 'delete', id: x.id })
  }
  if (prev.settings !== next.settings) {
    const { adminPin, ...data } = next.settings
    void adminPin
    ops.push({ c: 'settings', data })
  }
  return ops
}
const opKey = (op) => (op.c === 'settings' ? 'settings' : `${op.c}:${op.id}`)

function setSync(st) {
  if (state.sync?.state === st && st !== 'ok') return
  quiet((s) => ({ ...s, sync: { state: st, at: st === 'ok' ? new Date().toISOString() : s.sync?.at } }))
}
function queueOps(ops) {
  if (!ops.length) return
  ops.forEach((op) => pending.set(opKey(op), op))
  saveMeta()
  state = { ...state, sync: { ...state.sync, state: 'saving' } }
  scheduleFlush(250)
}
function scheduleFlush(ms) {
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, ms)
}
async function flush() {
  if (flushing || !pending.size || role() !== 'admin') return
  flushing = true
  const batch = [...pending.entries()]
  const tk = token()
  let ok = false
  try {
    await rpc('admin_sync', { p_token: tk, p_ops: batch.map(([, op]) => op) })
    batch.forEach(([k, op]) => { if (pending.get(k) === op) pending.delete(k) })
    saveMeta()
    ok = true
    setSync(pending.size ? 'saving' : 'ok')
  } catch (e) {
    if (e.code === 'SESSAO_INVALIDA') expire()
    else if (e.offline) { setSync('offline'); scheduleFlush(6000) }
    else {
      // Algum item foi recusado: envia um por um e descarta só o que falhar
      for (const [k, op] of batch) {
        try { await rpc('admin_sync', { p_token: tk, p_ops: [op] }) } catch (err) {
          if (err.offline || err.code === 'SESSAO_INVALIDA') { setSync('offline'); scheduleFlush(6000); flushing = false; return }
          notify('Uma alteração não pôde ser salva no servidor e foi descartada.')
        }
        if (pending.get(k) === op) pending.delete(k)
      }
      saveMeta()
      ok = true
      setSync(pending.size ? 'saving' : 'ok')
    }
  } finally {
    flushing = false
    if (ok && pending.size) scheduleFlush(250)
  }
}

function applyAdmin(d, full) {
  quiet((s) => {
    const next = { ...s }
    for (const c of [...COLS, ...OPTIONAL.filter((x) => Array.isArray(d[x]))]) {
      const incoming = d[c] || []
      if (!full && !incoming.length && !(d.deletions || []).some((x) => x.c === c)) continue
      const map = new Map(full ? [] : (s[c] || []).map((x) => [x.id, x]))
      if (full) (s[c] || []).forEach((x) => { const p = pending.get(`${c}:${x.id}`); if (p && p.op === 'upsert') map.set(x.id, x) })
      for (const x of incoming) {
        const p = pending.get(`${c}:${x.id}`)
        if (p) continue
        map.set(x.id, x)
      }
      for (const del of d.deletions || []) if (del.c === c && !pending.has(`${c}:${del.id}`)) map.delete(del.id)
      for (const [k, p] of pending) if (k.startsWith(c + ':') && p.op === 'delete') map.delete(p.id)
      next[c] = [...map.values()]
    }
    if (d.settings && !pending.has('settings')) next.settings = mergeSettings(s.settings, d.settings)
    return next
  })
}
async function pullAdmin(full = false) {
  if (role() !== 'admin') return
  try {
    const d = await rpc('admin_load', { p_token: token(), p_since: full ? null : since })
    if (role() !== 'admin') return
    for (const c of OPTIONAL) {
      const on = Array.isArray(d[c])
      if (on === Boolean(state.caps?.[c])) continue
      quiet((s) => ({ ...s, caps: { ...s.caps, [c]: on } }))
      // primeira vez que o servidor aceita a coleção: envia o que foi criado só neste aparelho
      if (on) queueOps((state[c] || []).filter((x) => (c !== 'products' || (x.owner || 'admin') === 'admin') && !d[c].some((y) => y.id === x.id)).map((x) => ({ c, op: 'upsert', id: x.id, data: x })))
    }
    applyAdmin(d, full || !since)
    since = new Date(new Date(d.server_time).getTime() - 5000).toISOString()
    saveMeta()
    if (!pending.size) setSync('ok')
  } catch (e) {
    if (e.code === 'SESSAO_INVALIDA') expire()
    else setSync(e.offline ? 'offline' : 'error')
  }
}

// --- cliente e parceiro ----------------------------------------------------
function applyClient(p) {
  if (!p?.client) return
  const c = { ...p.client, id: p.client.id }
  quiet((s) => ({ ...s, session: { role: 'client', id: c.id, token: p.token }, clients: [c], bookings: p.bookings || [], partners: [], transactions: [], applications: [], subscriptions: [] }))
}
function applyPartner(p) {
  if (!p?.partner) return
  const stockOn = Array.isArray(p.products)
  // estoque criado no aparelho antes de o servidor aceitar: sobe agora
  const localOnly = stockOn && !state.caps?.products ? (state.products || []).filter((x) => x.owner === p.partner.id && !p.products.some((y) => y.id === x.id)) : []
  quiet((s) => ({ ...s, session: { role: 'partner', id: p.partner.id, token: p.token }, partners: [p.partner], clients: p.clients || [], bookings: p.bookings || [], transactions: p.transactions || [], applications: [], subscriptions: [],
    products: stockOn ? [...p.products, ...localOnly] : s.products || [], caps: { ...s.caps, products: stockOn } }))
  localOnly.forEach((x) => pushPartnerStock('save', x))
}
async function refreshSession() {
  const r = role()
  try {
    if (r === 'client') { const p = await rpc('client_session', { p_token: token() }); if (!p) return expire(); applyClient(p) }
    if (r === 'partner') { const p = await rpc('partner_session', { p_token: token() }); if (!p) return expire(); applyPartner(p) }
    setSync('ok')
  } catch (e) { setSync(e.offline ? 'offline' : 'error') }
}
function expire() {
  pendingClearIfNotAdmin()
  quiet((s) => ({ ...blank(), settings: s.settings, busy: s.busy, products: keepLocalStock(s), referrers: keepLocalRefs(s) }))
  notify('Sua sessão expirou. Entre de novo.')
}
function pendingClearIfNotAdmin() { if (role() !== 'admin') { pending.clear(); saveMeta() } }

function optimistic(localFn, call, apply) {
  localFn()
  return call().then(apply).catch((e) => {
    notify(e.message)
    if (e.code === 'SESSAO_INVALIDA') expire(); else refreshSession()
  })
}
const clientAct = (action, p) => rpc('client_action', { p_token: token(), p_action: action, p })
const partnerAct = (action, p) => rpc('partner_action', { p_token: token(), p_action: action, p })

// --- público ---------------------------------------------------------------
export async function refreshPublic() {
  if (!REMOTE) return
  try {
    const d = await rpc('get_public')
    quiet((s) => ({ ...s, busy: d.busy || [], vapidPublic: d.vapidPublic || null, settings: s.session?.role === 'admin' ? s.settings : mergeSettings(s.settings, d.settings) }))
  } catch (e) { /* segue com o que tem */ }
}

// Agendamento pelo site/app (cliente). O servidor recalcula preço e confere o horário.
export async function bookOnline(payload) {
  const isAdmin = role() === 'admin'
  const tk = role() === 'client' ? token() : null
  const res = await rpc('client_book', { p: { ...payload, token: tk } })
  if (isAdmin) pullAdmin()
  else if (res.token) applyClient(res)
  refreshPublic()
  return res
}

// --- login -----------------------------------------------------------------
export async function adminLogin(password) {
  const tk = await rpc('admin_login', { p_password: password })
  since = null
  saveMeta()
  quiet((s) => ({ ...blank(), settings: s.settings, busy: s.busy, products: keepLocalStock(s), referrers: keepLocalRefs(s), session: { role: 'admin', id: 'admin', token: tk } }))
  await pullAdmin(true)
  flush()
}
export async function clientLogin(phone, code) { applyClient(await rpc('client_login', { p_phone: phone, p_code: code })) }
export async function partnerLogin(phone, pin) { applyPartner(await rpc('partner_login', { p_phone: phone, p_pin: pin })) }
export async function changeAdminPassword(pw) { await rpc('admin_password', { p_token: token(), p_new: pw }) }
export const pendingCount = () => pending.size

// --- ciclo de atualização ----------------------------------------------------
async function tick() {
  if (!REMOTE || document.hidden) return
  const r = role()
  if (r === 'admin') { await flush(); await pullAdmin() }
  else if (r === 'client' || r === 'partner') await refreshSession()
}
if (REMOTE && typeof window !== 'undefined') {
  refreshPublic()
  if (role() === 'admin') { pullAdmin(!since); if (pending.size) scheduleFlush(500) } else tick()
  setInterval(tick, 15000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); refreshPublic() } })
  window.addEventListener('online', () => { tick() })
}
export const syncNow = () => tick()

// ---------------------------------------------------------------- helpers
export const priceFor = (s, sizeId) => s.settings.prices?.[sizeKey(sizeId)] ?? SIZES.find((x) => x.id === sizeKey(sizeId))?.price ?? 0
// Tempo do serviço (o que avança as etapas do cliente): duração da categoria + extra do "carro muito sujo".
// A folga de segurança (settings.safetyMin) não entra aqui: só na agenda (ver spanOf em schedule.js).
export const washMinutes = (s, sizeId, dirty = false) => {
  const k = sizeKey(sizeId), z = SIZES.find((x) => x.id === k) || SIZES[1]
  return (Number(s.settings.durations?.[k]) || z.minutes) + (dirty ? Number(s.settings.dirtyMinutes?.[k]) || z.dirtyMinutes || 0 : 0)
}
export const sizeInfo = (sizeId) => SIZES.find((x) => x.id === sizeKey(sizeId)) || SIZES[1]
export const clientById = (s, id) => s.clients.find((c) => c.id === id)
export const partnerById = (s, id) => s.partners.find((p) => p.id === id)
// Código do agendamento: MV + 5 letras/números (sem 0/O/1/I). O servidor garante que nunca se repete
// e troca por outro se já existir (veja app.upsert no banco).
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const bookingCode = () => {
  const r = new Uint8Array(5)
  crypto.getRandomValues(r)
  return 'MV' + Array.from(r, (n) => CODE_CHARS[n % 32]).join('')
}

// ---------------------------------------------------------------- session
export function login(session) { setState((s) => ({ ...s, session })) }
export function logout() {
  if (REMOTE) {
    const r = role()
    const tk = token()
    if (r === 'admin') {
      const done = () => rpc('admin_logout', { p_token: tk }).catch(() => {})
      if (pending.size) flush().finally(done); else done()
      since = null
      saveMeta()
    }
    quiet((s) => ({ ...blank(), settings: s.settings, busy: s.busy, products: keepLocalStock(s), referrers: keepLocalRefs(s) }))
    return
  }
  setState((s) => ({ ...s, session: null }))
}

// ---------------------------------------------------------------- clients
export function upsertClient(data) {
  if (role() === 'client') {
    optimistic(() => localUpsertClient(data), () => clientAct('profile', { name: data.name, email: data.email }), applyClient)
    return state.session.id
  }
  return localUpsertClient(data)
}
function localUpsertClient(data) {
  let id = data.id
  setState((s) => {
    const existing = id ? s.clients.find((c) => c.id === id) : s.clients.find((c) => c.phone && c.phone === data.phone)
    if (existing) {
      id = existing.id
      return { ...s, clients: s.clients.map((c) => (c.id === existing.id ? { ...c, ...data, id: c.id } : c)) }
    }
    id = uid('c_')
    const client = { id, name: '', phone: '', email: '', notes: '', tags: [], cars: [], addresses: [], createdAt: new Date().toISOString(), ...data }
    client.id = id
    return { ...s, clients: [client, ...s.clients] }
  })
  return id
}
export function deleteClient(id) {
  setState((s) => ({ ...s, clients: s.clients.filter((c) => c.id !== id) }))
}
export function restoreClient(client) {
  setState((s) => (s.clients.some((c) => c.id === client.id) ? s : { ...s, clients: [client, ...s.clients] }))
}
export function addCar(clientId, car) {
  const id = uid('car_')
  const local = () => setState((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, cars: [...(c.cars || []), { id, ...car }] } : c)) }))
  if (role() === 'client') { optimistic(local, () => clientAct('add_car', car), applyClient); return id }
  local()
  return id
}
export function removeCar(clientId, carId) {
  const local = () => setState((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, cars: c.cars.filter((x) => x.id !== carId) } : c)) }))
  if (role() === 'client') return optimistic(local, () => clientAct('remove_car', { id: carId }), applyClient)
  local()
}
export function addAddress(clientId, addr) {
  const id = uid('ad_')
  setState((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, addresses: [...(c.addresses || []), { id, ...addr }] } : c)) }))
  return id
}

// ---------------------------------------------------------------- bookings
export function createBooking(b) {
  const booking = {
    id: uid('b_'),
    code: bookingCode(),
    status: 'agendado',
    partnerId: null,
    payment: { method: b.paymentMethod || 'Pix', status: 'pendente', paidAt: null },
    createdAt: new Date().toISOString(),
    history: [{ status: 'agendado', at: new Date().toISOString() }],
    source: role() === 'admin' ? 'equipe' : 'cliente',
    ...b,
  }
  setState((s) => ({ ...s, bookings: [...s.bookings, booking] }))
  return booking
}
export function updateBooking(id, patch) {
  setState((s) => ({ ...s, bookings: s.bookings.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
}
// Edição completa pela equipe. Se a lavagem já foi paga e o total mudou,
// ajusta a entrada, a taxa de cartão e o repasse ligados a ela.
export function editBooking(id, patch) {
  setState((s) => {
    const cur = s.bookings.find((b) => b.id === id)
    if (!cur) return s
    const next = { ...cur, ...patch, address: { ...cur.address, ...(patch.address || {}) } }
    let transactions = s.transactions
    const client = s.clients.find((c) => c.id === next.clientId)
    const moneyChanged = next.total !== cur.total || next.partnerId !== cur.partnerId
    if (next.payment?.status === 'pago' && (moneyChanged || next.clientId !== cur.clientId)) {
      const { fee, partner } = splitFor(s, next, next.payment.method)
      transactions = transactions.map((t) => {
        if (t.bookingId !== id) return t
        if (t.type === 'entrada') return { ...t, amount: next.total, description: `${next.code} · ${client?.name || 'Cliente'}` }
        if (t.category === 'Taxa de cartão') return { ...t, amount: fee }
        if (t.category === 'Repasse a parceiro') return { ...t, amount: partner }
        return t
      })
      next.payment = { ...next.payment, fee }
    }
    return { ...s, bookings: s.bookings.map((b) => (b.id === id ? next : b)), transactions }
  })
}
// Exclui a lavagem e os lançamentos ligados a ela. Devolve o que saiu, para o "Desfazer".
export function deleteBooking(id) {
  const booking = state.bookings.find((b) => b.id === id)
  if (!booking) return null
  const transactions = state.transactions.filter((t) => t.bookingId === id)
  setState((s) => ({ ...s, bookings: s.bookings.filter((b) => b.id !== id), transactions: s.transactions.filter((t) => t.bookingId !== id) }))
  return { booking, transactions }
}
export function restoreBooking(removed) {
  if (!removed?.booking) return
  setState((s) => (s.bookings.some((b) => b.id === removed.booking.id) ? s : { ...s, bookings: [...s.bookings, removed.booking], transactions: [...s.transactions, ...removed.transactions.filter((t) => !s.transactions.some((x) => x.id === t.id))] }))
}
export function setBookingStatus(id, status) {
  if (role() === 'partner') return optimistic(() => localSetStatus(id, status), () => partnerAct('status', { id, status }), applyPartner)
  if (role() === 'client' && status === 'cancelado') return optimistic(() => localSetStatus(id, status), () => clientAct('cancel', { id }), applyClient)
  localSetStatus(id, status)
}
// Marca horários de saída, chegada, início e fim (usados no Modo Rua e nos relatórios)
export function timingPatch(b, status, nowIso = new Date().toISOString()) {
  if (status === 'a_caminho') return { departedAt: nowIso }
  if (status === 'chegou') return { arrivedAt: nowIso }
  if (status === 'em_lavagem') return { startedAt: nowIso }
  if (status === 'concluido') {
    const mins = b.startedAt ? Math.max(1, Math.round((new Date(nowIso) - new Date(b.startedAt)) / 60000)) : null
    return { finishedAt: nowIso, workMinutes: mins }
  }
  return {}
}
function localSetStatus(id, status) {
  setState((s) => {
    const now = new Date().toISOString()
    const bookings = s.bookings.map((b) => (b.id === id ? { ...b, ...timingPatch(b, status, now), status, history: [...(b.history || []), { status, at: now }] } : b))
    let transactions = s.transactions
    const bk = bookings.find((b) => b.id === id)
    // Ao concluir: garante que o repasse do parceiro exista
    if (status === 'concluido' && bk?.partnerId) transactions = ensurePartnerPayout(s, bk, transactions)
    return { ...s, bookings, transactions }
  })
}
function ensurePartnerPayout(s, bk, transactions) {
  if (transactions.some((t) => t.bookingId === bk.id && t.category === 'Repasse a parceiro')) return transactions
  const p = s.partners.find((x) => x.id === bk.partnerId)
  if (!p) return transactions
  const pct = p.commission ?? s.settings.partnerCommission
  return [...transactions, {
    id: uid('t_'), type: 'saida', category: 'Repasse a parceiro', amount: Math.round(bk.total * pct) / 100,
    description: `Repasse ${p.name} · ${bk.code}`, date: bk.date, method: 'Pix', bookingId: bk.id, partnerId: p.id,
  }]
}
// Avança a lavagem até um passo (ex.: de "agendado" direto para "a caminho").
// Parceiro: o servidor confere passo a passo, então envia em sequência.
export async function stepTo(id, target) {
  const bk = state.bookings.find((b) => b.id === id)
  if (!bk) return
  const from = STATUS_FLOW.indexOf(bk.status)
  const to = STATUS_FLOW.indexOf(target)
  if (to <= from) return
  if (role() !== 'partner') { localSetStatus(id, target); return }
  const path = STATUS_FLOW.slice(from + 1, to + 1)
  localSetStatus(id, target)
  try {
    let last
    for (const st of path) last = await partnerAct('status', { id, status: st })
    applyPartner(last)
  } catch (e) {
    notify(e.message)
    if (e.code === 'SESSAO_INVALIDA') expire(); else refreshSession()
  }
}
// extra (opcional, cobrança confirmada pelo Mercado Pago): { mpPaymentId, fee (taxa real em R$), installments }
export function registerPayment(id, method, extra) {
  if (role() === 'partner') return optimistic(() => localPay(id, method, extra), () => partnerAct('pay', { id, method }), applyPartner)
  localPay(id, method, extra)
}
// Confere no Mercado Pago se a lavagem já foi paga no cartão (Tap/Point) depois de `since`
export async function findMpPayment(bookingId, since) {
  if (!REMOTE) return { found: false, demo: true }
  return callFunction('mp-pagamento', { action: 'find', bookingId, since })
}
// Pix do Mercado Pago com o valor da lavagem ({ id, qr }) e o andamento dele ({ status: 'approved' | 'pending' ... })
export const createMpPix = (bookingId) => callFunction('mp-pagamento', { action: 'pix', bookingId })
export const mpPixStatus = (bookingId, paymentId) => callFunction('mp-pagamento', { action: 'pix_status', bookingId, paymentId })
// Taxa da maquininha para a forma escolhida (em R$)
export function cardFeePct(settings, method) {
  const f = settings?.cardFees || {}
  if (method === 'Crédito' || method === 'Cartão') return Number(f.credito) || 0
  if (method === 'Débito') return Number(f.debito) || 0
  return 0
}
export const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100
export function cardFeeFor(settings, method, total) { return round2((total * cardFeePct(settings, method)) / 100) }
// Quanto cada um recebe de uma lavagem: empresa (líquido) e parceiro (repasse)
export function splitFor(s, bk, method) {
  const fee = cardFeeFor(s.settings, method, bk.total)
  const partner = bk.partnerId ? s.partners.find((p) => p.id === bk.partnerId) : null
  if (!partner) return { fee, partner: 0, company: round2(bk.total - fee), pct: null }
  const pct = partner.commission ?? s.settings.partnerCommission
  const base = s.settings.partnerPaysCardFee === false ? bk.total : bk.total - fee
  const partnerAmt = round2((base * pct) / 100)
  return { fee, partner: partnerAmt, company: round2(bk.total - fee - partnerAmt), pct }
}
function localPay(id, method, extra) {
  setState((s) => {
    const bk = s.bookings.find((b) => b.id === id)
    if (!bk) return s
    const client = s.clients.find((c) => c.id === bk.clientId)
    const split = splitFor(s, bk, method)
    // Com a taxa real do Mercado Pago, usa ela no lugar da porcentagem das Configurações
    const fee = extra?.fee != null ? round2(extra.fee) : split.fee
    const { partner } = split
    const tx = {
      id: uid('t_'), type: 'entrada', category: 'Lavagem', amount: bk.total, method,
      description: `${bk.code} · ${client?.name || 'Cliente'}`, date: today(), bookingId: bk.id,
    }
    const feeTx = fee > 0 ? [{ id: uid('t_'), type: 'saida', category: 'Taxa de cartão', amount: fee, method, description: `Taxa ${method} · ${bk.code}`, date: today(), bookingId: bk.id }] : []
    const others = s.transactions
      .filter((t) => !(t.bookingId === id && (t.type === 'entrada' || t.category === 'Taxa de cartão')))
      .map((t) => (t.bookingId === id && t.category === 'Repasse a parceiro' ? { ...t, amount: partner } : t))
    return {
      ...s,
      bookings: s.bookings.map((b) => (b.id === id ? { ...b, payment: { method, status: 'pago', paidAt: new Date().toISOString(), fee, ...(extra?.mpPaymentId ? { mpPaymentId: extra.mpPaymentId, installments: extra.installments || 1, via: 'mercadopago' } : {}) } } : b)),
      transactions: [...others, tx, ...feeTx],
    }
  })
}
export function undoPayment(id) {
  setState((s) => ({
    ...s,
    bookings: s.bookings.map((b) => (b.id === id ? { ...b, payment: { ...b.payment, status: 'pendente', paidAt: null, fee: 0 } } : b)),
    transactions: s.transactions.filter((t) => !(t.bookingId === id && (t.type === 'entrada' || t.category === 'Taxa de cartão'))),
  }))
}
export function cancelBooking(id) { setBookingStatus(id, 'cancelado') }
export function rateBooking(id, rating, comment) {
  if (role() === 'client') return optimistic(() => updateBooking(id, { rating, ratingComment: comment }), () => clientAct('rate', { id, rating, comment }), applyClient)
  updateBooking(id, { rating, ratingComment: comment })
}

// ---------------------------------------------------------------- fotos de antes e depois
// kind: 'antes' | 'depois'. A foto fica na lavagem e aparece para o cliente no app.
export const PHOTO_KINDS = { antes: 'Antes', depois: 'Depois' }
export async function savePhoto(id, kind, file) {
  if (!PHOTO_KINDS[kind]) throw new Error('Foto inválida.')
  const at = new Date().toISOString()
  const put = (url) => setState((s) => ({ ...s, bookings: s.bookings.map((b) => (b.id === id ? { ...b, photos: { ...(b.photos || {}), [kind]: { url, at } } } : b)) }))
  if (!REMOTE) { put(await blobToDataUrl(await compressImage(file, 900, 0.7))); return }
  const blob = await compressImage(file)
  const r = role()
  if (r === 'admin') await flush() // garante que a lavagem já existe no servidor
  let slot
  try { slot = await rpc('photo_slot', { p_token: token(), p_booking: id, p_kind: kind }) } catch (e) {
    if (e.code === 'SESSAO_INVALIDA') expire()
    if (/could not find|HTTP_404|schema cache/i.test(String(e.code))) throw new RpcError('FOTO_INDISPONIVEL')
    throw e
  }
  const url = await uploadPhoto(slot.path, blob)
  if (r === 'partner') applyPartner(await rpc('photo_save', { p_token: token(), p_booking: id, p_kind: kind, p_path: slot.path }))
  else put(url)
}
export function removePhoto(id, kind) {
  setState((s) => ({ ...s, bookings: s.bookings.map((b) => { if (b.id !== id || !b.photos?.[kind]) return b; const { [kind]: _drop, ...rest } = b.photos; void _drop; return { ...b, photos: rest } }) }))
}

// ---------------------------------------------------------------- estoque
// Cada produto: { id, owner, name, group, pack, price, qty, min, low, had, supplier, link, note, purchases: [{ id, at, qty, total, method, txId }] }
//   owner 'admin' = estoque da equipe; owner = id do parceiro = estoque dele (um não vê o do outro).
// Comprar pela equipe lança a saída em Gastos/Financeiro (categoria Produtos). Comprar pelo parceiro
// fica só no controle dele: não mexe no caixa da empresa.
const sessRole = () => state.session?.role
export const stockOwner = (s = state) => (s.session?.role === 'partner' ? s.session.id : 'admin')
export const myProducts = (s) => (s.products || []).filter((p) => (p.owner || 'admin') === stockOwner(s))
export const stockSynced = (s) => !s.remote || Boolean(s.caps?.products)
// falta = nunca tivemos · acabou = tinha e zerou · acabando = marcado ou abaixo do mínimo · ok
export function productStatus(p) {
  const q = Number(p.qty) || 0
  if (q <= 0) return p.had || p.purchases?.length ? 'acabou' : 'falta'
  if (p.low || (Number(p.min) > 0 && q <= Number(p.min))) return 'acabando'
  return 'ok'
}
export const needsBuying = (p) => productStatus(p) !== 'ok'
const cleanNum = (v, max = 100000) => Math.max(0, Math.min(max, Math.round((Number(v) || 0) * 100) / 100))
const missingFn = (e) => /could not find|schema cache|HTTP_404/i.test(String(e?.code))
function pushPartnerStock(action, payload) {
  if (!REMOTE || sessRole() !== 'partner') return
  rpc('partner_stock', { p_token: token(), p_action: action, p: payload }).then(applyPartner).catch((e) => {
    // servidor ainda sem a migração 007: segue valendo só neste aparelho
    if (missingFn(e)) { quiet((s) => ({ ...s, caps: { ...s.caps, products: false } })); return }
    notify(e.message)
    if (e.code === 'SESSAO_INVALIDA') expire(); else refreshSession()
  })
}
function putProduct(next) {
  setState((s) => ({ ...s, products: (s.products || []).some((p) => p.id === next.id) ? s.products.map((p) => (p.id === next.id ? next : p)) : [...(s.products || []), next] }))
  pushPartnerStock('save', next)
}
export function saveProduct(data) {
  const cur = data.id ? (state.products || []).find((p) => p.id === data.id) : null
  const qty = cleanNum(data.qty ?? cur?.qty)
  const next = {
    purchases: [], low: false, createdAt: new Date().toISOString(), ...cur, ...data,
    id: cur?.id || data.id || uid('pd_'), owner: cur?.owner || stockOwner(),
    name: String(data.name ?? cur?.name ?? '').trim().slice(0, 80), group: String(data.group ?? cur?.group ?? '').slice(0, 30), pack: String(data.pack ?? cur?.pack ?? '').trim().slice(0, 40),
    price: cleanNum(data.price ?? cur?.price), qty, min: cleanNum(data.min ?? cur?.min),
    supplier: String(data.supplier ?? cur?.supplier ?? '').trim().slice(0, 60), link: /^https?:\/\//i.test(String(data.link ?? cur?.link ?? '').trim()) ? String(data.link ?? cur?.link).trim().slice(0, 300) : '',
    note: String(data.note ?? cur?.note ?? '').trim().slice(0, 300), had: Boolean(cur?.had || qty > 0), updatedAt: new Date().toISOString(),
  }
  if (qty > (Number(cur?.qty) || 0)) next.low = false // repôs: sai do "acabando"
  putProduct(next)
  return next.id
}
export function removeProduct(id) {
  const removed = (state.products || []).find((p) => p.id === id)
  if (!removed) return null
  setState((s) => ({ ...s, products: s.products.filter((p) => p.id !== id) }))
  pushPartnerStock('remove', { id })
  return removed
}
export function restoreProduct(p) { if (p && !(state.products || []).some((x) => x.id === p.id)) putProduct(p) }
// Usei / corrigir a contagem
export function adjustStock(id, delta) {
  const p = (state.products || []).find((x) => x.id === id)
  if (!p) return
  const qty = cleanNum((Number(p.qty) || 0) + delta)
  putProduct({ ...p, qty, had: Boolean(p.had || qty > 0), low: delta > 0 ? false : p.low, updatedAt: new Date().toISOString() })
}
export function setLow(id, on) {
  const p = (state.products || []).find((x) => x.id === id)
  if (p) putProduct({ ...p, low: Boolean(on), updatedAt: new Date().toISOString() })
}
// Registra a compra: soma no estoque e, para a equipe, lança o gasto. Devolve a função de desfazer.
export function buyProduct(id, { qty, total, method = 'Pix', date = today(), supplier = '' }) {
  const p = (state.products || []).find((x) => x.id === id)
  const n = cleanNum(qty)
  const amount = cleanNum(total, 1000000)
  if (!p || n <= 0) return null
  const isTeam = sessRole() !== 'partner'
  const txId = isTeam && amount > 0 ? uid('t_') : null
  const next = {
    ...p, qty: cleanNum((Number(p.qty) || 0) + n), price: amount > 0 ? Math.round((amount / n) * 100) / 100 : p.price, low: false, had: true,
    supplier: supplier.trim() || p.supplier || '', updatedAt: new Date().toISOString(),
    purchases: [{ id: uid('pc_'), at: date, qty: n, total: amount, method, txId }, ...(p.purchases || [])].slice(0, 30),
  }
  const tx = txId && {
    id: txId, type: 'saida', category: 'Produtos', item: p.name, description: p.name, amount, date, method,
    qty: n, unit: 'un', supplier: next.supplier, note: p.pack ? `Estoque · ${p.pack}` : 'Estoque', productId: p.id,
  }
  setState((s) => ({ ...s, products: s.products.map((x) => (x.id === id ? next : x)), transactions: tx ? [...s.transactions, tx] : s.transactions }))
  pushPartnerStock('save', next)
  return () => {
    setState((s) => ({ ...s, products: s.products.map((x) => (x.id === id ? p : x)), transactions: txId ? s.transactions.filter((t) => t.id !== txId) : s.transactions }))
    pushPartnerStock('save', p)
  }
}
// Cadastra vários de uma vez (kit inicial). Com `asExpense`, a equipe lança o valor do que já tem como um gasto só.
export function addProducts(list, { asExpense = false } = {}) {
  const now = new Date().toISOString()
  const owner = stockOwner()
  const items = list.map((d) => ({ purchases: [], low: false, min: 0, supplier: '', link: '', note: '', group: '', pack: '', ...d, id: uid('pd_'), owner, qty: cleanNum(d.qty), price: cleanNum(d.price), had: cleanNum(d.qty) > 0, createdAt: now, updatedAt: now }))
  const total = Math.round(items.reduce((a, x) => a + x.qty * x.price, 0) * 100) / 100
  const tx = asExpense && sessRole() !== 'partner' && total > 0 && { id: uid('t_'), type: 'saida', category: 'Produtos', item: 'Kit inicial de produtos', description: 'Kit inicial de produtos', amount: total, date: today(), method: 'Pix', qty: null, unit: null, supplier: '', note: 'Lançado pelo Estoque' }
  setState((s) => ({ ...s, products: [...(s.products || []), ...items], transactions: tx ? [...s.transactions, tx] : s.transactions }))
  items.forEach((x) => pushPartnerStock('save', x))
  return items.length
}

// ---------------------------------------------------------------- finance
export function addTransaction(t) {
  setState((s) => ({ ...s, transactions: [...s.transactions, { id: uid('t_'), date: today(), method: 'Pix', ...t }] }))
}
export function deleteTransaction(id) {
  setState((s) => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }))
}
export function updateTransaction(id, patch) {
  setState((s) => ({ ...s, transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
}

// ---------------------------------------------------------------- notificações (cliente, equipe e parceiro)
const b64ToBytes = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}
// Instalado como app (tela inicial / desktop)?
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)
export const isIOS = () => typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
export function pushSupport() {
  if (typeof window === 'undefined') return { ok: false, reason: 'unsupported' }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, reason: isIOS() && !isStandalone() ? 'ios-install' : 'unsupported' }
  }
  if (!REMOTE) return { ok: false, reason: 'demo' }
  return { ok: true, permission: Notification.permission }
}
// Envia a inscrição deste aparelho para o servidor, conforme quem está logado
function pushCall(action, payload) {
  const r = role()
  if (r === 'client') return clientAct(action, payload).then(applyClient)
  if (r === 'partner') return partnerAct(action, payload).then(applyPartner)
  if (r === 'admin') return rpc('admin_push', { p_token: token(), p_action: action.replace('push_', ''), p: payload })
  return Promise.reject(new Error('Entre na sua conta para ativar os avisos.'))
}
export async function enablePush() {
  let key = state.vapidPublic
  if (!key) { await refreshPublic(); key = state.vapidPublic }
  if (!key) throw new Error('Os avisos ainda não estão prontos no servidor. Tente mais tarde.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Permissão negada. Libere as notificações deste site nas configurações do celular ou do navegador.')
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
  const json = sub.toJSON()
  await pushCall('push_subscribe', { sub: { endpoint: json.endpoint, keys: json.keys } })
  try { localStorage.setItem('movacar-push', pushOwner()) } catch { /* ignora */ }
  return true
}
async function currentEndpoint() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription())?.endpoint || null
}
export async function testPush() {
  const endpoint = await currentEndpoint()
  if (!endpoint) throw new Error('Avisos não estão ativos neste aparelho.')
  await pushCall('push_test', { endpoint })
}
export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) { await pushCall('push_unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe() }
  try { localStorage.removeItem('movacar-push') } catch { /* ignora */ }
}
// Este aparelho está inscrito para a pessoa logada agora? (o mesmo celular pode ser usado por equipe e cliente)
const pushOwner = () => `${role()}:${state.session?.id || ''}`
export async function pushActive() {
  try {
    if (!pushSupport().ok || Notification.permission !== 'granted') return false
    if (localStorage.getItem('movacar-push') !== pushOwner()) return false
    return Boolean(await currentEndpoint())
  } catch { return false }
}

// ---------------------------------------------------------------- partners
export function upsertPartner(p) {
  setState((s) => {
    if (p.id && s.partners.some((x) => x.id === p.id)) return { ...s, partners: s.partners.map((x) => (x.id === p.id ? { ...x, ...p } : x)) }
    return { ...s, partners: [...s.partners, { id: uid('p_'), active: true, joinedAt: today(), commission: s.settings.partnerCommission, ...p }] }
  })
}
export function removePartner(id) { setState((s) => ({ ...s, partners: s.partners.filter((p) => p.id !== id) })) }
// ---------------------------------------------------------------- parceiros de indicação
export function upsertReferrer(r) {
  let id = r.id
  setState((s) => {
    const list = s.referrers || []
    if (id && list.some((x) => x.id === id)) return { ...s, referrers: list.map((x) => (x.id === id ? { ...x, ...r } : x)) }
    id = id || uid('r_')
    return { ...s, referrers: [...list, { active: true, payouts: [], createdAt: new Date().toISOString(), ...r, id }] }
  })
  return id
}
// Funil: muda a etapa de um lead (guarda o histórico). 'parceiro' = fechou a parceria.
export function moveLead(id, stage, extra = {}) {
  const at = new Date().toISOString()
  setState((s) => ({ ...s, referrers: (s.referrers || []).map((x) => (x.id === id && x.stage !== stage ? { ...x, ...extra, stage, stageAt: at, history: [...(x.history || []), { stage, at }] } : x.id === id ? { ...x, ...extra } : x)) }))
}
export function removeReferrer(id) { setState((s) => ({ ...s, referrers: (s.referrers || []).filter((x) => x.id !== id) })) }
// Registra o pagamento do mês: vira um gasto (categoria Indicações) e fica marcado no parceiro
export function payReferrer(id, month, amount, { method = 'Pix', label = '', count = 0 } = {}) {
  const r = (state.referrers || []).find((x) => x.id === id)
  if (!r || !(amount > 0)) return
  const txId = uid('t_')
  const desc = `Indicações ${label || month} · ${r.name}`
  setState((s) => ({
    ...s,
    transactions: [...s.transactions, { id: txId, type: 'saida', category: REFERRAL_CATEGORY, item: desc, description: desc, amount, method, date: today(), supplier: r.name, note: `${count} cliente(s) indicado(s)`, referrerId: id, referralMonth: month }],
    referrers: (s.referrers || []).map((x) => (x.id === id ? { ...x, payouts: [...(x.payouts || []).filter((p) => p.month !== month), { month, amount, paidAt: new Date().toISOString(), txId, method }] } : x)),
  }))
}
export function undoReferrerPayout(id, month) {
  const r = (state.referrers || []).find((x) => x.id === id)
  const p = r?.payouts?.find((x) => x.month === month)
  if (!p) return
  setState((s) => ({
    ...s,
    transactions: s.transactions.filter((t) => t.id !== p.txId),
    referrers: (s.referrers || []).map((x) => (x.id === id ? { ...x, payouts: (x.payouts || []).filter((y) => y.month !== month) } : x)),
  }))
}
// Nome do parceiro pelo código (para o site e o agendamento mostrarem "Indicação de ...")
export async function referrerPublic(code) {
  if (!code) return null
  if (!REMOTE) { const r = (state.referrers || []).find((x) => x.code === code && x.active !== false); return r ? { code, name: r.name, kind: r.kind } : null }
  try { return await rpc('referrer_public', { p_code: code }) } catch { return null }
}

export async function addApplication(a) {
  if (REMOTE) {
    await rpc('apply_partner', { p: a })
    if (role() === 'admin') pullAdmin()
    return
  }
  setState((s) => ({ ...s, applications: [{ id: uid('a_'), createdAt: new Date().toISOString(), status: 'nova', ...a }, ...s.applications] }))
}
export function updateApplication(id, patch) {
  setState((s) => ({ ...s, applications: s.applications.map((a) => (a.id === id ? { ...a, ...patch } : a)) }))
}

// ---------------------------------------------------------------- planos mensais
// Assinar: o servidor recalcula o valor e cria a assinatura; a função do Mercado Pago devolve o link de pagamento.
// Sem servidor (modo demonstração), a assinatura fica ativa no aparelho, para testar o fluxo.
export async function subscribeOnline(payload) {
  if (!REMOTE) {
    const q = planQuote(state.settings, { freq: payload.freq, size: payload.size, km: payload.km, newClient: payload.newClient })
    const now = new Date().toISOString()
    let clientId = state.clients.find((c) => c.phone && c.phone === payload.phone)?.id
    if (!clientId) clientId = localUpsertClient({ name: payload.name, phone: payload.phone, email: payload.email, tags: ['Plano'] })
    const sub = { id: uid('s_'), clientId, status: 'ativa', name: payload.name, phone: payload.phone, email: payload.email, freq: payload.freq, freqLabel: q.label, visits: q.visits, size: q.size,
      car: payload.car, address: payload.address, km: q.km, weekday: payload.weekday, start: payload.start, price: q.price, listMonthly: q.listMonthly, feeVisit: q.feeVisit, fee: q.fee,
      monthly: q.monthly, firstDiscount: q.discount, firstCharge: q.firstCharge, notes: payload.notes || '', payments: [], createdAt: now, activatedAt: now, history: [{ status: 'ativa', at: now }], demo: true }
    setState((s) => ({ ...s, subscriptions: [sub, ...(s.subscriptions || [])] }))
    return { sub, initPoint: null }
  }
  const tk = role() === 'client' ? token() : null
  const sub = await rpc('client_subscribe', { p: { ...payload, token: tk } })
  let initPoint = null
  try { initPoint = (await callFunction('mp-assinatura', { action: 'create', id: sub.id }))?.init_point || null }
  catch (e) { if (!/HTTP_404|MP_NAO_CONFIGURADO/.test(String(e.code))) throw e; throw new RpcError('PAGAMENTO_INDISPONIVEL') }
  if (role() === 'admin') pullAdmin()
  return { sub, initPoint }
}
export async function planStatus(id) { return REMOTE ? rpc('plan_status', { p_id: id }) : state.subscriptions.find((x) => x.id === id) || null }
export function updateSubscription(id, patch) {
  setState((s) => ({ ...s, subscriptions: (s.subscriptions || []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
}
// Status mudado pela equipe (ex.: pagou em dinheiro, pausar). O servidor fica com o mais recente entre equipe e Mercado Pago.
export function setSubscriptionStatus(id, status) {
  const at = new Date().toISOString()
  setState((s) => ({ ...s, subscriptions: (s.subscriptions || []).map((x) => (x.id === id ? { ...x, status, statusBy: 'equipe', statusAt: at, history: [...(x.history || []), { status, at, by: 'equipe' }] } : x)) }))
}
// Cancelar: para a cobrança no Mercado Pago (se houver) e marca como cancelada
export async function cancelSubscription(id) {
  const sub = (state.subscriptions || []).find((x) => x.id === id)
  if (!sub) return
  if (REMOTE && sub.mpId && role() === 'admin') {
    await flush()
    await callFunction('mp-assinatura', { action: 'cancel', id, token: token() })
    await pullAdmin()
    return
  }
  setSubscriptionStatus(id, 'cancelada')
}
// Gera as lavagens do horário fixo nos próximos 31 dias (as que ainda não existem). Devolve { created, conflicts }.
export function generatePlanBookings(id, fromISO = today()) {
  const sub = (state.subscriptions || []).find((x) => x.id === id)
  if (!sub) return { created: 0, conflicts: [] }
  const dates = planDates(sub, fromISO, 31)
  const minutes = washMinutes(state, sub.size, false)
  const conflicts = []
  const made = []
  for (const date of dates) {
    if (state.bookings.some((b) => b.subscriptionId === id && b.date === date && b.status !== 'cancelado')) continue
    const busy = state.bookings.some((b) => b.date === date && b.status !== 'cancelado' && b.start === sub.start)
    if (busy) { conflicts.push(date); continue }
    const client = state.clients.find((c) => c.id === sub.clientId)
    let carId = client?.cars?.find((c) => (c.model || '').toLowerCase() === (sub.car?.model || '').toLowerCase())?.id
    if (client && !carId) carId = addCar(client.id, { model: sub.car?.model || 'Carro', color: sub.car?.color || '', size: sub.size, plate: '' })
    made.push(createBooking({
      clientId: sub.clientId, carId: carId || null, size: sub.size, price: 0, fee: 0, extras: [], total: 0,
      date, start: sub.start, minutes, address: sub.address || {}, km: sub.km, notes: `Plano ${String(sub.freqLabel || '').toLowerCase()}`,
      paymentMethod: 'Plano', subscriptionId: id, plan: { freq: sub.freq, label: sub.freqLabel },
      payment: { method: 'Plano', status: 'pago', paidAt: new Date().toISOString(), fee: 0 },
    }))
  }
  return { created: made.length, conflicts }
}
export const subscriptionOf = (s, clientId) => (s.subscriptions || []).find((x) => x.clientId === clientId && (x.status === 'ativa' || x.status === 'pausada'))
export { plansOf }

// ---------------------------------------------------------------- retornos (5 dias depois da lavagem)
// Marca que a equipe já mandou a mensagem (ou dispensou) para esta lavagem: o aviso sai da lista em todos os aparelhos.
export function markFollowUp(bookingId, kind = 'enviado') {
  updateBooking(bookingId, { followUp: { kind, at: new Date().toISOString() } })
}

// ---------------------------------------------------------------- settings / backup
export function updateSettings(patch) { setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })) }
export function exportBackup() { return JSON.stringify({ ...state, session: null, busy: undefined, sync: undefined, caps: undefined }, null, 2) }
export function importBackup(json) {
  const data = JSON.parse(json)
  if (!data || !Array.isArray(data.clients) || !Array.isArray(data.bookings)) throw new Error('Arquivo inválido: não parece um backup da Movacar.')
  setState(() => ({ ...blank(), ...data, products: Array.isArray(data.products) ? data.products : [], caps: state.caps, remote: REMOTE, busy: state.busy, sync: state.sync, session: state.session }))
}
export function clearDemo() {
  setState((s) => ({ ...blank(), settings: s.settings, caps: s.caps, busy: s.busy, sync: s.sync, session: s.session?.role === 'admin' ? s.session : null }))
}
export function resetDemo() { setState((s) => ({ ...seed(blank()), settings: s.settings, session: s.session })) }

// ---------------------------------------------------------------- dados de exemplo
function seed(s) {
  const t = today()
  const names = [
    ['Mariana Costa', '31991234501', 'Serra Verde (BH)'], ['Rafael Almeida', '31992234502', 'Justinópolis'],
    ['Juliana Rocha', '31993234503', 'Venda Nova (BH)'], ['Thiago Martins', '31994234504', 'Céu Azul (BH)'],
    ['Patrícia Lima', '31995234505', 'Justinópolis'], ['Bruno Ferreira', '31996234506', 'Pampulha (BH)'],
    ['Camila Souza', '31997234507', 'Planalto (BH)'], ['Diego Oliveira', '31998234508', 'Ribeirão das Neves (Centro)'],
    ['Letícia Santos', '31999234509', 'Justinópolis'], ['Gustavo Ribeiro', '31988234510', 'Centro (BH)'],
    ['Aline Pereira', '31987234511', 'Vespasiano'], ['Felipe Carvalho', '31986234512', 'Castelo (BH)'],
  ]
  const cars = [['Onix', 'P', 'Prata'], ['HB20', 'P', 'Branco'], ['Corolla', 'M', 'Preto'], ['T-Cross', 'M', 'Cinza'], ['Compass', 'SUV', 'Branco'], ['Hilux', 'XG', 'Prata'], ['Kwid', 'P', 'Vermelho'], ['Creta', 'M', 'Azul'], ['Strada', 'G', 'Branco'], ['Virtus', 'M', 'Prata'], ['SW4', 'XG', 'Preto'], ['Polo', 'P', 'Cinza']]
  const kms = { 'Justinópolis': 1.5, 'Céu Azul (BH)': 4.2, 'Serra Verde (BH)': 7.4, 'Venda Nova (BH)': 8.9, 'Ribeirão das Neves (Centro)': 9.8, 'Planalto (BH)': 11.2, 'Vespasiano': 16.3, 'Pampulha (BH)': 11.9, 'Castelo (BH)': 12.1, 'Centro (BH)': 20.4 }
  const clients = names.map(([name, phone, district], i) => ({
    id: 'c_demo' + i, name, phone, email: '', notes: i === 2 ? 'Prefere horário de manhã. Portaria libera com nome.' : '',
    tags: i % 4 === 0 ? ['Recorrente'] : i === 5 ? ['Condomínio'] : [],
    cars: [{ id: 'car_demo' + i, model: cars[i][0], size: cars[i][1], color: cars[i][2], plate: `ABC${1000 + i * 37}` }],
    addresses: [{ id: 'ad_demo' + i, label: 'Casa', street: 'Rua Exemplo', number: String(100 + i * 11), district, city: district.includes('BH') ? 'Belo Horizonte' : district.includes('Vespasiano') ? 'Vespasiano' : 'Ribeirão das Neves', km: kms[district] ?? 6 }],
    createdAt: new Date(Date.now() - (60 - i * 3) * 864e5).toISOString(),
    demo: true,
  }))
  const partners = [
    { id: 'p_demo1', name: 'Carlos Mendes', phone: '31981110001', pin: '1111', area: 'Venda Nova e Pampulha', active: true, commission: 70, joinedAt: addDays(t, -20), vehicle: 'Moto + kit', demo: true },
    { id: 'p_demo2', name: 'Renata Dias', phone: '31981110002', pin: '2222', area: 'Centro-Sul de BH', active: false, commission: 70, joinedAt: addDays(t, -5), vehicle: 'Carro + kit', demo: true },
  ]
  const bookings = []
  const transactions = []
  const slots = ['08:00', '09:30', '11:00', '13:30', '15:00', '16:30']
  let n = 0
  for (let d = -45; d <= 12; d++) {
    const date = addDays(t, d)
    const wd = new Date(date + 'T12:00').getDay()
    if (wd === 0) continue
    const count = d < 0 ? (n % 3) + 1 : d === 0 ? 3 : d <= 5 ? (n % 2) + 1 : n % 2
    for (let k = 0; k < count; k++) {
      const ci = (n * 5 + (d + 50) * 3) % clients.length
      const c = clients[ci]
      const size = sizeKey(c.cars[0].size)
      const price = s.settings.prices[size]
      const kmv = c.addresses[0].km
      const extraKm = Math.max(0, Math.ceil(kmv - s.settings.freeKm))
      const fee = extraKm * s.settings.feePerKm
      const start = slots[(k * 2 + (n % 2)) % slots.length]
      let status = 'agendado'
      if (d < 0) status = n % 13 === 0 ? 'cancelado' : 'concluido'
      if (d === 0) status = k === 0 ? 'concluido' : k === 1 ? 'em_lavagem' : 'confirmado'
      if (d > 0 && d <= 2) status = 'confirmado'
      const paid = status === 'concluido' && !(d > -3 && k === 1)
      const method = ['Pix', 'Pix', 'Cartão', 'Dinheiro'][n % 4]
      const id = 'b_demo' + n
      const total = price + fee + (n % 9 === 0 ? 30 : 0)
      const partnerId = n % 6 === 0 && d > -20 ? 'p_demo1' : null
      bookings.push({
        id, code: 'MV' + (1000 + n).toString(36).toUpperCase(), clientId: c.id, carId: c.cars[0].id, size, price, fee,
        extras: n % 9 === 0 ? ['sujo'] : [], total, date, start, minutes: s.settings && (SIZES.find((x) => x.id === size)?.minutes || 60),
        address: c.addresses[0], km: kmv, status, partnerId, notes: '',
        payment: { method, status: paid ? 'pago' : 'pendente', paidAt: paid ? date : null },
        createdAt: new Date(new Date(date).getTime() - 3 * 864e5).toISOString(),
        history: [{ status: 'agendado', at: date }], rating: status === 'concluido' && n % 3 === 0 ? 5 : undefined, demo: true,
        ...(status === 'em_lavagem' ? { departedAt: new Date(Date.now() - 48 * 60000).toISOString(), arrivedAt: new Date(Date.now() - 24 * 60000).toISOString(), startedAt: new Date(Date.now() - 21 * 60000).toISOString() } : {}),
        ...(status === 'concluido' ? (() => {
          const est = SIZES.find((x) => x.id === size)?.minutes || 60
          const work = est - 8 + ((n * 7) % 19)
          const st = new Date(`${date}T${start}:00`); st.setMinutes(st.getMinutes() + 12)
          const dep = new Date(st.getTime() - 22 * 60000)
          return { departedAt: dep.toISOString(), arrivedAt: new Date(st.getTime() - 4 * 60000).toISOString(), startedAt: st.toISOString(), finishedAt: new Date(st.getTime() + work * 60000).toISOString(), workMinutes: work }
        })() : {}),
      })
      if (paid) transactions.push({ id: 't_in' + n, type: 'entrada', category: 'Lavagem', amount: total, method, description: `${'MV' + (1000 + n).toString(36).toUpperCase()} · ${c.name}`, date, bookingId: id, demo: true })
      if (partnerId && status === 'concluido') transactions.push({ id: 't_rp' + n, type: 'saida', category: 'Repasse a parceiro', amount: Math.round(total * 70) / 100, method: 'Pix', description: `Repasse Carlos Mendes · ${'MV' + (1000 + n).toString(36).toUpperCase()}`, date, bookingId: id, partnerId, demo: true })
      n++
    }
  }
  const exp = [
    [-44, 'Equipamento', 'Lavadora a bateria + aspirador 12 V', 280], [-44, 'Produtos', 'Shampoo, multiuso, pretinho, vidros', 215, { item: 'Kit inicial de produtos', qty: 1, unit: 'un' }],
    [-43, 'Uniforme', '5 camisetas dry fit com logo', 250], [-43, 'Equipamento', 'Microfibras, luvas, pincéis e borrifadores', 345],
    [-42, 'Equipamento', 'Bombona, galões e baldes', 160], [-40, 'Combustível', 'Gasolina da semana', 90],
    [-33, 'Combustível', 'Gasolina da semana', 110], [-30, 'Taxas e impostos', 'DAS MEI', 86], [-26, 'Combustível', 'Gasolina da semana', 105],
    [-24, 'Marketing', 'Impulsionamento Instagram', 60], [-19, 'Combustível', 'Gasolina da semana', 120], [-15, 'Produtos', 'Shampoo automotivo 5 L', 62, { item: 'Shampoo automotivo', qty: 5, unit: 'L', supplier: 'Loja de autopeças' }], [-15, 'Produtos', 'Luvas nitrílicas', 33, { item: 'Luvas nitrílicas', qty: 1, unit: 'cx' }], [-6, 'Produtos', 'Pretinho 1 L', 28, { item: 'Pretinho para pneus', qty: 1, unit: 'L' }], [-3, 'Produtos', 'Microfibras', 45, { item: 'Pano de microfibra', qty: 6, unit: 'un' }],
    [-12, 'Combustível', 'Gasolina da semana', 115], [-5, 'Combustível', 'Gasolina da semana', 125], [-2, 'Marketing', 'Panfletos para condomínios', 80], [-1, 'Taxas e impostos', 'DAS MEI', 86],
  ]
  exp.forEach(([d, category, description, amount, more], i) => transactions.push({ id: 't_ex' + i, type: 'saida', category, description, amount, method: 'Pix', date: addDays(t, d), demo: true, ...(more || {}) }))
  const applications = [{ id: 'a_demo1', name: 'Lucas Andrade', phone: '31977770001', district: 'Contagem', hasKit: 'Tenho parte do kit', experience: '2 anos em lava-jato', createdAt: new Date().toISOString(), status: 'nova', demo: true }]
  // planos mensais de exemplo
  const subs = [[0, 'quinzenal', 6, '08:00', 'ativa'], [3, 'semanal', 2, '09:50', 'ativa'], [6, 'quinzenal', 4, '14:00', 'aguardando_pagamento']].map(([ci, freq, weekday, start, status], i) => {
    const c = clients[ci]
    const q = planQuote(s.settings, { freq, size: sizeKey(c.cars[0].size), km: c.addresses[0].km, newClient: false })
    const at = new Date(Date.now() - (12 - i * 4) * 864e5).toISOString()
    return { id: 's_demo' + i, clientId: c.id, status, name: c.name, phone: c.phone, email: '', freq, freqLabel: q.label, visits: q.visits, size: q.size, car: { model: c.cars[0].model, color: c.cars[0].color },
      address: c.addresses[0], km: q.km, weekday, start, price: q.price, listMonthly: q.listMonthly, feeVisit: q.feeVisit, fee: q.fee, monthly: q.monthly, firstDiscount: 0, firstCharge: q.monthly,
      payments: status === 'ativa' ? [{ id: 'pay_demo' + i, amount: q.monthly, status: 'approved', date: at.slice(0, 10) }] : [], createdAt: at, activatedAt: status === 'ativa' ? at : null, history: [{ status, at }], demo: true }
  })
  // parceiros de indicação de exemplo: alguns clientes vieram da oficina e da loja
  const referrers = [
    { id: 'r_demo1', name: 'Auto Center Silva', kind: 'oficina', code: 'SILVA10', contact: 'Marcos (atendimento)', phone: '31983330001', pix: 'marcos@exemplo.com', area: 'Justinópolis', active: true, payouts: [], createdAt: addDays(t, -40) + 'T12:00:00.000Z', demo: true },
    { id: 'r_demo2', name: 'VN Seminovos', kind: 'loja', code: 'VNSEMI', contact: 'Paula (vendas)', phone: '31983330002', pix: '31983330002', area: 'Venda Nova', active: true, payouts: [], createdAt: addDays(t, -30) + 'T12:00:00.000Z', demo: true },
  ]
  ;[[7, 'SILVA10'], [9, 'SILVA10'], [10, 'SILVA10'], [3, 'VNSEMI'], [11, 'VNSEMI']].forEach(([i, code]) => { clients[i].origin = 'parceiro'; clients[i].ref = code })
  // funil de parceiros de exemplo (leads em várias etapas)
  const at = (d) => addDays(t, d) + 'T12:00:00.000Z'
  ;[
    ['Mecânica Céu Azul', 'oficina', 'Céu Azul', 4.8, 132, '31984440001', '@mecanicaceuazul', 'lead', -1],
    ['Auto Peças e Serviços Piratininga', 'oficina', 'Piratininga', 4.6, 58, '3134560000', '', 'lead', -2],
    ['Santa Amélia Motors', 'loja', 'Santa Amélia', 4.9, 210, '31984440003', '@santaameliamotors', 'mensagem', -3],
    ['Oficina do Zé', 'oficina', 'Justinópolis', 4.7, 87, '31984440004', '', 'proposta', -5],
    ['Venda Nova Veículos', 'concessionaria', 'Venda Nova', 4.5, 341, '31984440005', '@vendanovaveiculos', 'conversa', -6],
    ['Funilaria Santa Mônica', 'oficina', 'Santa Mônica', 4.4, 33, '31984440006', '', 'perdido', -9],
  ].forEach(([name, kind, area, rating, reviews, phone, instagram, stage, d], i) => {
    const order = ['lead', 'mensagem', 'proposta', 'conversa']
    const steps = stage === 'perdido' ? ['lead', 'mensagem', 'perdido'] : order.slice(0, order.indexOf(stage) + 1)
    referrers.push({ id: 'r_lead' + i, name, kind, area, rating, reviews, phone, instagram, source: 'Google Maps', stage, stageAt: at(d + steps.length - 1), history: steps.map((st, k) => ({ stage: st, at: at(d + k) })), active: false, payouts: [], createdAt: at(d), demo: true })
  })
  return { ...s, demo: true, clients, partners, bookings, transactions, applications, subscriptions: subs, referrers }
}

export { toMin, toHHMM }
