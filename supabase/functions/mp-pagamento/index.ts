// =====================================================================
//  Movacar — confere no Mercado Pago se a lavagem já foi paga no cartão
//  (Tap do Mercado Pago no celular, maquininha Point ou link), para o
//  Modo Rua dar "Pago" sozinho quando a equipe volta para o app.
//
//  POST { action: 'find', bookingId, since }
//    → procura um pagamento APROVADO na conta da Movacar, feito depois de
//      `since` (hora em que tocou em "Cobrar no Tap", com folga), com o
//      mesmo valor da lavagem e que ainda não foi usado em outra lavagem.
//    ← { found: true, payment: { id, amount, method, installments, fee, net, approvedAt, channel } }
//      ou { found: false, checked }
//
//  POST { action: 'pix', bookingId }
//    → cria (ou reaproveita, por 1 hora) um Pix do Mercado Pago com o valor da lavagem.
//    ← { id, qr, status, expiresAt }   (qr = Pix copia e cola, vira QR Code no app)
//  POST { action: 'pix_status', bookingId, paymentId }
//    ← { status, amount, fee }         (status 'approved' = Pix pago)
//
//  O id da lavagem funciona como chave: só quem está com a lavagem aberta
//  no app tem esse id. A função cria o Pix e lê pagamentos; quem marca como pago é o app.
//  Usa o mesmo segredo MP_ACCESS_TOKEN das assinaturas. verify_jwt = false.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const TOKEN = Deno.env.get('MP_ACCESS_TOKEN') || ''
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const METHOD: Record<string, string> = { credit_card: 'Crédito', debit_card: 'Débito', prepaid_card: 'Débito', bank_transfer: 'Pix', account_money: 'Pix' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: true })
  if (!TOKEN) return json({ error: 'MP_NAO_CONFIGURADO' }, 503)
  const body = await req.json().catch(() => ({}))
  if (!['find', 'pix', 'pix_status'].includes(body.action) || typeof body.bookingId !== 'string') return json({ error: 'ACAO_INVALIDA' }, 400)
  try {
    if (body.action === 'pix') return await createPix(body.bookingId)
    if (body.action === 'pix_status') return await pixStatus(body.bookingId, String(body.paymentId || ''))
  } catch (e) { console.error(e); return json({ error: 'FALHA_MP' }, 502) }

  const { data: bk } = await sb.from('bookings').select('id, date, status, data').eq('id', body.bookingId).maybeSingle()
  if (!bk) return json({ error: 'NAO_ENCONTRADO' }, 404)
  if (bk.status === 'cancelado') return json({ error: 'CANCELADA' }, 400)
  if (bk.data?.payment?.status === 'pago') return json({ found: false, alreadyPaid: true })
  const total = Math.round(Number(bk.data?.total) * 100) / 100
  if (!(total > 0)) return json({ error: 'SEM_VALOR' }, 400)

  // Janela: a partir de `since` (com 2 min de folga), no máximo 6 horas para trás
  const now = Date.now()
  const sinceMs = Math.max(now - 6 * 3600e3, (Date.parse(String(body.since || '')) || now - 3600e3) - 2 * 60e3)

  // Pagamentos do MP que já foram usados em outra lavagem (para não contar duas vezes)
  const { data: usedRows } = await sb.from('bookings').select('data').gte('date', new Date(now - 3 * 864e5).toISOString().slice(0, 10)).not('data->payment->>mpPaymentId', 'is', null)
  const used = new Set((usedRows || []).map((r: { data: { payment?: { mpPaymentId?: string } } }) => String(r.data?.payment?.mpPaymentId)))

  const r = await fetch('https://api.mercadopago.com/v1/payments/search?sort=date_created&criteria=desc&status=approved&limit=50', { headers: { Authorization: `Bearer ${TOKEN}` } })
  const res = await r.json().catch(() => ({}))
  if (!r.ok) { console.error('MP', r.status, JSON.stringify(res).slice(0, 300)); return json({ error: 'FALHA_MP' }, 502) }

  const list = (res.results || []) as Array<Record<string, any>>
  const recent = list.filter((p) => Date.parse(p.date_approved || p.date_created) >= sinceMs)
  const hit = recent.find((p) => Math.abs(Number(p.transaction_amount) - total) < 0.005 && !used.has(String(p.id)))
  if (!hit) return json({ found: false, checked: recent.length })

  const fee = (hit.fee_details || []).reduce((a: number, f: { amount?: number }) => a + (Number(f.amount) || 0), 0)
  return json({
    found: true,
    payment: {
      id: String(hit.id),
      amount: Number(hit.transaction_amount),
      method: METHOD[hit.payment_type_id] || 'Crédito',
      installments: Number(hit.installments) || 1,
      fee: Math.round(fee * 100) / 100,
      net: Number(hit.transaction_details?.net_received_amount) || null,
      approvedAt: hit.date_approved || hit.date_created,
      channel: hit.point_of_interaction?.type || null,
    },
  })
})

// ---------------------------------------------------------------- Pix com confirmação automática
const BRT = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().replace('Z', '-03:00')
const isEmail = (v: unknown) => typeof v === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)

async function unpaidBooking(id: string) {
  const { data: bk } = await sb.from('bookings').select('id, status, client_id, data').eq('id', id).maybeSingle()
  if (!bk || bk.status === 'cancelado') return null
  return bk
}

async function createPix(bookingId: string) {
  const bk = await unpaidBooking(bookingId)
  if (!bk) return json({ error: 'NAO_ENCONTRADO' }, 404)
  if (bk.data?.payment?.status === 'pago') return json({ error: 'JA_PAGO' }, 400)
  const total = Math.round(Number(bk.data?.total) * 100) / 100
  if (!(total > 0)) return json({ error: 'SEM_VALOR' }, 400)
  const { data: cl } = await sb.from('clients').select('data').eq('id', bk.client_id).maybeSingle()
  const code = String(bk.data?.code || bk.id)
  const now = Date.now()
  // Mesma lavagem + mesmo valor na mesma hora = o mesmo Pix (não cria cobrança repetida ao reabrir a tela)
  const key = `pix-${bk.id}-${total.toFixed(2)}-${Math.floor(now / 3600e3)}`
  const name = String(cl?.data?.name || 'Cliente').trim().split(/\s+/)[0]
  const r = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': key },
    body: JSON.stringify({
      transaction_amount: total,
      description: `Lavagem Movacar ${code}`,
      payment_method_id: 'pix',
      external_reference: bk.id,
      date_of_expiration: BRT(now + 2 * 3600e3),
      payer: { email: isEmail(cl?.data?.email) ? cl!.data.email : `cliente.${code.toLowerCase()}@movacar.com.br`, first_name: name },
    }),
  })
  const p = await r.json().catch(() => ({}))
  if (!r.ok) { console.error('MP pix', r.status, JSON.stringify(p).slice(0, 400)); return json({ error: 'FALHA_MP' }, 502) }
  return json({ id: String(p.id), qr: p.point_of_interaction?.transaction_data?.qr_code || '', status: p.status, expiresAt: p.date_of_expiration || null })
}

async function pixStatus(bookingId: string, paymentId: string) {
  if (!/^\d+$/.test(paymentId)) return json({ error: 'ACAO_INVALIDA' }, 400)
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${TOKEN}` } })
  const p = await r.json().catch(() => ({}))
  if (!r.ok) return json({ error: 'FALHA_MP' }, 502)
  if (String(p.external_reference) !== bookingId) return json({ error: 'NAO_ENCONTRADO' }, 404)
  const fee = (p.fee_details || []).reduce((a: number, f: { amount?: number }) => a + (Number(f.amount) || 0), 0)
  return json({ status: p.status, amount: Number(p.transaction_amount), fee: Math.round(fee * 100) / 100 })
}
