// =====================================================================
//  Movacar — planos mensais no Mercado Pago (assinatura sem plano associado)
//
//  POST { action: 'create', id }            → cria a assinatura no Mercado Pago e devolve { init_point }
//  POST { action: 'cancel', id, token }     → (equipe) cancela a cobrança recorrente
//  POST (notificação do Mercado Pago)       → atualiza status e pagamentos da assinatura
//       tipos: subscription_preapproval · subscription_authorized_payment
//
//  Segredos (Supabase › Edge Functions › Secrets):
//    MP_ACCESS_TOKEN     credencial de produção do Mercado Pago (APP_USR-...)  — obrigatório
//    MP_WEBHOOK_SECRET   assinatura secreta das notificações (painel do MP)    — recomendado
//    APP_URL             https://app.movacar.com.br/                           — opcional
//  Publicar com verify_jwt = false (o Mercado Pago não manda o token do Supabase).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const MP = 'https://api.mercadopago.com'
const TOKEN = Deno.env.get('MP_ACCESS_TOKEN') || ''
const HOOK_SECRET = Deno.env.get('MP_WEBHOOK_SECRET') || ''
const APP_URL = (Deno.env.get('APP_URL') || 'https://app.movacar.com.br/').replace(/\/?$/, '/')
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const SIZE: Record<string, string> = { P: 'hatch', M: 'sedã e picape compacta', SUV: 'SUV', G: 'grande porte', XG: 'grande porte' }
// status do Mercado Pago → status da Movacar
const STATUS: Record<string, string> = { pending: 'aguardando_pagamento', authorized: 'ativa', paused: 'pausada', cancelled: 'cancelada' }

async function mp(path: string, init: RequestInit = {}) {
  const r = await fetch(`${MP}${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) } })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`MP ${r.status}: ${JSON.stringify(data).slice(0, 300)}`)
  return data
}
const read = async (id: string) => (await sb.rpc('mp_sub_read', { p_id: id })).data
const event = (args: Record<string, unknown>) => sb.rpc('mp_sub_event', args)

// Confere a assinatura da notificação (x-signature: ts=...,v1=...) — só quando o segredo estiver configurado
async function validSignature(req: Request, dataId: string) {
  if (!HOOK_SECRET) return true
  const sig = req.headers.get('x-signature') || ''
  const reqId = req.headers.get('x-request-id') || ''
  const parts = Object.fromEntries(sig.split(',').map((p) => p.trim().split('=')))
  if (!parts.ts || !parts.v1) return false
  const manifest = `id:${dataId.toLowerCase()};request-id:${reqId};ts:${parts.ts};`
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(HOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest))
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return hex === parts.v1
}

async function create(id: string) {
  const sub = await read(id)
  if (!sub) return json({ error: 'NAO_ENCONTRADO' }, 404)
  if (sub.status !== 'aguardando_pagamento') return json({ error: 'ACAO_INVALIDA' }, 400)
  if (sub.initPoint && sub.mpId) return json({ init_point: sub.initPoint })
  const amount = Number(sub.firstDiscount) > 0 ? Number(sub.firstCharge) : Number(sub.monthly)
  const pre = await mp('/preapproval', {
    method: 'POST',
    body: JSON.stringify({
      reason: `Movacar · Plano ${String(sub.freqLabel || 'mensal').toLowerCase()} · ${SIZE[sub.size] || 'carro'}`,
      external_reference: sub.id,
      payer_email: sub.email,
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Math.round(amount * 100) / 100, currency_id: 'BRL' },
      back_url: `${APP_URL}?assinatura=${encodeURIComponent(sub.id)}`,
      status: 'pending',
    }),
  })
  await event({ p_id: sub.id, p_mp_id: String(pre.id), p_patch: { initPoint: pre.init_point, chargedAmount: amount } })
  return json({ init_point: pre.init_point })
}

async function cancel(id: string, token: string) {
  const { data: ok } = await sb.rpc('mp_check_admin', { p_token: token })
  if (!ok) return json({ error: 'SESSAO_INVALIDA' }, 403)
  const sub = await read(id)
  if (!sub) return json({ error: 'NAO_ENCONTRADO' }, 404)
  if (sub.mpId) await mp(`/preapproval/${sub.mpId}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) })
  await event({ p_id: sub.id, p_status: 'cancelada', p_patch: { cancelledBy: 'equipe' } })
  return json({ ok: true })
}

// Assinatura mudou de status (autorizada, pausada, cancelada)
async function onPreapproval(mpId: string) {
  const pre = await mp(`/preapproval/${mpId}`)
  const status = STATUS[pre.status] || null
  await event({ p_id: String(pre.external_reference || mpId), p_mp_id: String(pre.id), p_status: status,
    p_patch: { mpStatus: pre.status, nextPaymentDate: pre.next_payment_date || null, payerId: pre.payer_id || null } })
}

// Cobrança do mês. Aprovada: registra o pagamento, lança no Financeiro e, depois do 1º mês com desconto, volta o valor cheio.
async function onAuthorizedPayment(payId: string) {
  const ap = await mp(`/authorized_payments/${payId}`)
  const mpId = String(ap.preapproval_id || '')
  const paid = ap.payment?.status === 'approved'
  const payment = { id: String(ap.payment?.id || ap.id), amount: Number(ap.transaction_amount) || 0, status: paid ? 'approved' : String(ap.payment?.status || ap.status), date: String(ap.debit_date || ap.date_created || '').slice(0, 10) }
  const sub = await read(mpId)
  if (!sub) return
  const { data: after } = await event({ p_id: sub.id, p_mp_id: mpId, p_status: paid ? 'ativa' : null, p_payment: paid ? payment : null, p_patch: paid ? {} : { lastPaymentIssue: payment } })
  if (paid && Number(after?.firstDiscount) > 0 && !after?.discountRemoved && Number(after?.monthly) > Number(after?.chargedAmount || 0)) {
    await mp(`/preapproval/${mpId}`, { method: 'PUT', body: JSON.stringify({ auto_recurring: { transaction_amount: Number(after.monthly), currency_id: 'BRL' } }) })
    await event({ p_id: sub.id, p_patch: { discountRemoved: true, chargedAmount: Number(after.monthly) } })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: true })
  if (!TOKEN) return json({ error: 'MP_NAO_CONFIGURADO' }, 503)
  const url = new URL(req.url)
  const body = await req.json().catch(() => ({}))
  try {
    if (body.action === 'create' && typeof body.id === 'string') return await create(body.id)
    if (body.action === 'cancel' && typeof body.id === 'string') return await cancel(body.id, String(body.token || ''))

    // Notificação do Mercado Pago (webhook): { type, data: { id } } ou ?type=...&data.id=...
    const type = String(body.type || body.topic || url.searchParams.get('type') || url.searchParams.get('topic') || '')
    const dataId = String(body.data?.id || url.searchParams.get('data.id') || url.searchParams.get('id') || '')
    if (!type || !dataId) return json({ ok: true, ignored: true })
    if (!(await validSignature(req, dataId))) return json({ error: 'assinatura inválida' }, 401)
    if (type === 'subscription_preapproval' || type === 'preapproval') await onPreapproval(dataId)
    else if (type === 'subscription_authorized_payment' || type === 'authorized_payment') await onAuthorizedPayment(dataId)
    return json({ ok: true })
  } catch (e) {
    console.error(e)
    return json({ error: 'FALHA_MP' }, 500)
  }
})
