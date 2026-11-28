// =====================================================================
//  Parceiros de indicação (oficinas, concessionárias, lojas de seminovos)
//
//  Regra combinada (valores em Configurações › settings.referral):
//   - R$ por cliente NOVO indicado que faz a 1ª lavagem e PAGA, conforme a
//     categoria do carro (bySize: hatch 10, demais 15).
//     Conta no mês da lavagem. Agendou e cancelou: não conta.
//   - R$ plan a mais quando esse cliente assina um plano mensal
//     (conta no mês em que a 1ª mensalidade foi paga).
//   - Bônus de R$ bonus no mês em que o parceiro chega a bonusAt clientes.
//  Quem indicou: cliente com origem "parceiro" e o código gravado nele
//  (client.ref) ou, se não tiver, o do primeiro agendamento (booking.ref).
// =====================================================================
import { DEFAULT_SETTINGS, REFERRER_KINDS, SIZES, sizeKey } from '../config'
import { clientRef, clientOrigin, cleanRef } from './origin'
import { SITE_URL } from './hosts'
import { monthName } from './format'

// Parceiro de verdade: cadastrado direto (sem etapa) ou que fechou no funil. Os outros são leads.
export const isPartner = (r) => !r?.stage || r.stage === 'parceiro'

export function referralCfg(settings) {
  const base = DEFAULT_SETTINGS.referral
  const cur = settings?.referral || {}
  return { ...base, ...cur, bySize: { ...base.bySize, ...(cur.bySize || {}) } }
}
// Quanto o parceiro recebe pela 1ª lavagem de um carro desta categoria
export const firstFor = (cfg, size) => Number(cfg.bySize?.[sizeKey(size)]) || 0
// Categorias agrupadas pelo valor (ex.: Hatch R$ 10 · Sedã, SUV e grande porte R$ 15)
const sizeLabel = (z) => (z.short === 'Grande' ? 'grande porte' : z.short)
export function firstGroups(cfg) {
  const out = []
  for (const z of SIZES) {
    const v = firstFor(cfg, z.id)
    const g = out.find((x) => x.v === v)
    if (g) g.sizes.push(z); else out.push({ v, sizes: [z] })
  }
  return out.map((g) => {
    const names = g.sizes.map(sizeLabel)
    const label = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]
    return { ...g, ids: g.sizes.map((z) => z.id), label: label.charAt(0).toUpperCase() + label.slice(1), hint: g.sizes.length === 1 ? g.sizes[0].models.slice(0, 3).join(', ') : g.sizes.map((z) => z.models[0]).join(', ') }
  })
}
// Menor e maior valor por cliente (para textos: "R$ 10 a R$ 25")
export function firstRange(cfg) {
  const v = SIZES.map((z) => firstFor(cfg, z.id))
  return { min: Math.min(...v), max: Math.max(...v) }
}
export const kindLabel = (id) => REFERRER_KINDS.find((k) => k.id === id)?.label || 'Parceiro'

// Link que vai no QR Code (sempre o endereço oficial do site)
export const referrerLink = (code) => `${SITE_URL}?parceiro=${encodeURIComponent(cleanRef(code))}`

// Sugere um código curto a partir do nome: "Auto Center Silva" → SILVA + 2 números
const STOP = new Set(['oficina', 'mecanica', 'auto', 'center', 'centro', 'automotivo', 'automotiva', 'car', 'cars', 'de', 'do', 'da', 'dos', 'das', 'e', 'concessionaria', 'loja', 'veiculos', 'seminovos', 'multimarcas', 'ltda', 'me', 'the'])
export function suggestCode(name, taken = []) {
  const words = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  const main = words.filter((w) => !STOP.has(w.toLowerCase()))
  let base = (main.length ? main : words).join('').slice(0, 7) || 'PARC'
  if (base.length < 2) base = (base + 'MV').slice(0, 2)
  const used = new Set(taken.map((x) => String(x).toUpperCase()))
  for (let n = 10; n < 100; n++) { const c = `${base}${n}`; if (!used.has(c)) return c }
  return `${base}${Date.now().toString().slice(-3)}`
}

export const sizeShort = (size) => SIZES.find((z) => z.id === sizeKey(size))?.short || 'carro'
export const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${monthName(m - 1)} de ${y}` }
export const lastMonths = (n = 6, from = new Date()) => Array.from({ length: n }, (_, i) => { const d = new Date(from.getFullYear(), from.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })

const paidDone = (b) => b.status === 'concluido' && b.payment?.status === 'pago'
const byWhen = (a, b) => `${a.date} ${a.start || ''}` < `${b.date} ${b.start || ''}` ? -1 : 1

// Todos os clientes indicados por cada código, com o andamento de cada um
export function referredClients(s) {
  const map = new Map()
  for (const c of s.clients || []) {
    if (clientOrigin(s, c) !== 'parceiro') continue
    const code = clientRef(s, c)
    if (!code) continue
    const bks = (s.bookings || []).filter((b) => b.clientId === c.id && b.status !== 'cancelado').sort(byWhen)
    const first = bks.filter(paidDone)[0] || null
    const sub = (s.subscriptions || []).filter((x) => x.clientId === c.id && x.activatedAt).sort((a, b) => (a.activatedAt < b.activatedAt ? -1 : 1))[0] || null
    const next = bks.find((b) => !paidDone(b)) || null
    const row = { client: c, code, first, sub, next, stage: first ? 'lavou' : next ? 'agendou' : 'cadastrado' }
    if (!map.has(code)) map.set(code, [])
    map.get(code).push(row)
  }
  return map
}

// Fechamento de um mês para um parceiro
export function monthFor(rows, ym, cfg) {
  const washes = rows.filter((r) => r.first && r.first.date.slice(0, 7) === ym)
  const plans = rows.filter((r) => r.sub && String(r.sub.activatedAt).slice(0, 7) === ym)
  const bonus = cfg.bonusAt > 0 && washes.length >= cfg.bonusAt ? Number(cfg.bonus) || 0 : 0
  const items = [
    ...washes.map((r) => ({ kind: 'lavagem', date: r.first.date, client: r.client, value: firstFor(cfg, r.first.size), booking: r.first })),
    ...plans.map((r) => ({ kind: 'plano', date: String(r.sub.activatedAt).slice(0, 10), client: r.client, value: Number(cfg.plan) || 0, sub: r.sub })),
  ].sort((a, b) => (a.date < b.date ? -1 : 1))
  const total = items.reduce((a, x) => a + x.value, 0) + bonus
  return { washes: washes.length, plans: plans.length, bonus, items, total }
}

// Resumo de todos os parceiros num mês
export function referralReport(s, ym) {
  const cfg = referralCfg(s.settings)
  const byCode = referredClients(s)
  const partners = (s.referrers || []).filter(isPartner)
  const known = new Set(partners.map((r) => r.code))
  const rows = partners.map((r) => {
    const list = byCode.get(r.code) || []
    const m = monthFor(list, ym, cfg)
    const paid = (r.payouts || []).find((p) => p.month === ym) || null
    const everPaid = (r.payouts || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
    return { r, list, m, paid, everPaid, clients: list.length, washed: list.filter((x) => x.first).length, waiting: list.filter((x) => !x.first && x.next).length }
  })
  // códigos que aparecem em clientes mas não estão cadastrados (ex.: parceiro excluído)
  const orphans = [...byCode.keys()].filter((c) => !known.has(c))
  const toPay = rows.reduce((a, x) => a + (x.paid ? 0 : x.m.total), 0)
  const paidTotal = rows.reduce((a, x) => a + (x.paid ? Number(x.paid.amount) || 0 : 0), 0)
  return { cfg, rows, orphans, toPay, paidTotal, washes: rows.reduce((a, x) => a + x.m.washes, 0) }
}

// Mensagem do fechamento para mandar ao parceiro no WhatsApp
export function payoutMessage(r, m, ym, cfg) {
  const first = (r.contact || r.name || '').split(/[\s(]/)[0]
  const lines = m.items.map((x) => `• ${x.date.slice(8, 10)}/${x.date.slice(5, 7)} · ${(x.client.name || 'Cliente').split(' ')[0]} · ${x.kind === 'plano' ? 'assinou o plano mensal' : `1ª lavagem (${sizeShort(x.booking?.size)})`}: R$ ${x.value}`)
  if (m.bonus) lines.push(`• Bônus por ${cfg.bonusAt} clientes no mês: R$ ${m.bonus}`)
  return `Oi${first ? `, ${first}` : ''}! Aqui é da Movacar 👋\n\nFechamento das indicações de ${monthLabel(ym)}:\n${lines.join('\n') || '• Nenhum cliente novo neste mês.'}\n\nTotal: R$ ${m.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}${r.pix ? `\nVou mandar no Pix: ${r.pix}` : ''}\n\nObrigado pela parceria! 🙏`
}
