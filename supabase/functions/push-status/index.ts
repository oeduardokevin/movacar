// =====================================================================
//  Movacar — envia os avisos (push) para cliente, equipe e parceiro
//  Chamada pelo próprio banco (gatilhos e lembretes) com um segredo interno.
//  Na primeira execução cria as chaves VAPID e guarda no banco.
//  Publicar com verify_jwt = false (a autenticação é o segredo interno).
// =====================================================================
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Kind = 'client' | 'admin' | 'partner'
type Sub = { id: string; kind: Kind; sub: webpush.PushSubscription }
type Booking = {
  id: string; code: string; status: string; date: string; start: string; minutes?: number; total: number; size?: string
  extras?: string[]; notes?: string; district?: string; street?: string; number?: string; payMethod?: string; workMinutes?: number
  cancelledBy?: string; rating?: number; ratingComment?: string; car?: string; color?: string; name?: string
  partnerId?: string; partnerName?: string; commission?: number
  photoBefore?: string | null; photoAfter?: string | null
}
type Ctx = { vapid: { public: string | null; private: string | null }; today: string; booking: Booking | null; subs: Sub[] }
type Msg = { title: string; body: string; url: string; tag: string; image?: string }

// ---------------------------------------------------------------- formatação
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0)
// Só duas categorias: hatch pequeno e demais veículos (os outros portes não ganham etiqueta)
const SIZE: Record<string, string> = { P: 'hatch pequeno' }
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
function addDays(iso: string, n: number) { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
function dia(iso: string, today: string) {
  if (iso === today) return 'hoje'
  if (iso === addDays(today, 1)) return 'amanhã'
  const d = new Date(`${iso}T12:00:00Z`)
  return `${WD[d.getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}
const quando = (b: Booking, today: string) => `${dia(b.date, today)} às ${b.start}`
const first = (n?: string) => (n || '').trim().split(/\s+/)[0] || 'Cliente'
const carro = (b: Booking) => [b.car || 'Carro', b.size && SIZE[b.size] ? `(${SIZE[b.size]})` : ''].filter(Boolean).join(' ')
const local = (b: Booking) => b.district && b.district !== 'Minha localização' ? b.district : [b.street, b.number].filter(Boolean).join(', ')
const repasse = (b: Booking) => Math.round(b.total * (Number(b.commission) || 70)) / 100
// foto no aviso (aparece grande no Android; no iPhone só o texto)
const img = (u?: string | null) => (u ? { image: u } : {})
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n))

// ---------------------------------------------------------------- quem recebe o quê
function messages(event: string, b: Booking | null, today: string, kind: Kind): Msg | null {
  if (event === 'teste') {
    const body = kind === 'admin' ? 'Este aparelho vai receber: novos agendamentos com valor e dia, cancelamentos e avaliações.'
      : kind === 'partner' ? 'Este aparelho vai receber: lavagens enviadas para você, remarcações e lembretes.'
      : 'Você vai receber por aqui: confirmação, lembrete, a caminho, chegamos, cada etapa da lavagem e carro pronto, com foto.'
    return { title: 'Avisos da Movacar ativados', body, url: kind === 'admin' ? './#/app/painel' : kind === 'partner' ? './#/app/rua' : './#/app/inicio', tag: 'movacar-teste' }
  }
  if (!b) return null
  const t = quando(b, today)
  const C = './#/app/inicio'
  const tag = (k: string) => `${k}-${b.id}`

  if (kind === 'admin') {
    if (event === 'nova') return {
      title: `Nova lavagem: ${brl(b.total)} · ${t}`,
      body: `${b.name || 'Cliente'} · ${carro(b)} · ${local(b)}${b.payMethod ? ` · paga com ${b.payMethod}` : ''}${(b.extras || []).includes('sujo') ? ' · carro muito sujo' : ''}`,
      url: './#/app/agenda', tag: tag('nova'),
    }
    if (event === 'cancelada' && b.cancelledBy === 'cliente') return {
      title: `Cancelada pelo cliente: ${t}`,
      body: `${b.name || 'Cliente'} cancelou ${brl(b.total)} · ${carro(b)} · ${local(b)}. Horário liberado na agenda.`,
      url: './#/app/agenda', tag: tag('cancelada'),
    }
    // 5 dias depois da lavagem: lembrar a equipe de chamar o cliente de volta (a mensagem pronta está no sininho)
    if (event === 'retorno') return {
      title: `Hora de chamar ${first(b.name)} de volta`,
      body: `Lavou ${b.car ? `o ${b.car}` : 'o carro'} há 5 dias e não tem nada marcado. Toque para mandar a mensagem pronta no WhatsApp.`,
      url: './#/app/painel?avisos=1', tag: tag('retorno'),
    }
    if (event === 'avaliacao' && b.rating) return {
      title: `Nova avaliação: ${stars(Number(b.rating))} (${b.rating})`,
      body: `${first(b.name)}${b.ratingComment ? `: “${b.ratingComment}”` : ' avaliou a lavagem.'}`,
      url: './#/app/painel', tag: tag('avaliacao'),
    }
    return null
  }

  if (kind === 'partner') {
    const P = './#/app/rua'
    if (event === 'atribuida') return {
      title: `Lavagem para você: ${t}`,
      body: `${first(b.name)} · ${carro(b)} · ${local(b)} · cobrar ${brl(b.total)} · seu repasse ~${brl(repasse(b))}`,
      url: './#/app/parceiro', tag: tag('atribuida'),
    }
    if (event === 'remarcada') return { title: `Remarcada para ${t}`, body: `${first(b.name)} · ${carro(b)} · ${local(b)}`, url: P, tag: tag('remarcada') }
    if (event === 'cancelada') return { title: `Cancelada: ${t}`, body: `${first(b.name)} · ${carro(b)} · ${local(b)}. Não precisa ir.`, url: './#/app/parceiro', tag: tag('cancelada') }
    if (event === 'vespera') return { title: `Amanhã às ${b.start}: ${first(b.name)}`, body: `${carro(b)} · ${local(b)} · cobrar ${brl(b.total)}`, url: './#/app/parceiro', tag: tag('vespera') }
    if (event === 'lembrete') return { title: `Em 1 hora: ${first(b.name)} às ${b.start}`, body: `${carro(b)} · ${local(b)} · cobrar ${brl(b.total)}. Abra o Modo rua para a rota.`, url: P, tag: tag('lembrete') }
    return null
  }

  // cliente
  const car = b.car ? `seu ${b.car}` : 'seu carro'
  const hi = b.name ? `${first(b.name)}, ` : ''
  switch (event) {
    case 'confirmado': return { title: `Lavagem confirmada: ${t}`, body: `${hi}${car} · ${brl(b.total)} na entrega${b.payMethod ? ` (${b.payMethod})` : ''}. Código ${b.code}.`, url: C, tag: tag('c') }
    case 'vespera': return { title: `Amanhã às ${b.start}: lavagem do ${car}`, body: `${[b.street, b.number].filter(Boolean).join(', ')} · ${brl(b.total)}. Deixe o carro em local de fácil acesso.`, url: C, tag: tag('c') }
    case 'lembrete': return { title: `Daqui a 1 hora: sua lavagem às ${b.start}`, body: `${hi}a equipe sai em breve para lavar ${car}. Total ${brl(b.total)} na entrega.`, url: C, tag: tag('c') }
    case 'a_caminho': return { title: 'Estamos a caminho', body: `${hi}a equipe Movacar saiu para lavar ${car}. Chegamos em poucos minutos.`, url: C, tag: tag('c') }
    case 'chegou': return { title: 'Chegamos!', body: `${hi}a equipe está no local. Pode liberar ${car}, por favor.`, url: C, tag: tag('c') }
    case 'em_lavagem': return { title: 'Começamos a lavagem', body: `${hi}${car} já está sendo lavado${b.minutes ? ` (cerca de ${b.minutes} min)` : ''}. Acompanhe cada etapa pelo app${b.photoBefore ? ', já com a foto de antes' : ''}.`, url: C, tag: tag('c'), ...img(b.photoBefore) }
    // etapas que avançam pelo relógio (a primeira, rodas e pré-lavagem, vai no aviso de início)
    case 'etapa:lavagem': return { title: 'Etapa 2 de 4: lavagem e secagem', body: `${hi}rodas e pneus prontos. Agora é shampoo, enxágue e secagem de ${car}.`, url: C, tag: tag('c') }
    case 'etapa:interior': return { title: 'Etapa 3 de 4: interior e vidros', body: `${hi}por fora ${car} já está seco. Agora é aspiração, painel, portas e vidros.`, url: C, tag: tag('c') }
    case 'etapa:final': return { title: 'Finalizando seu carro', body: `${hi}últimos detalhes: pretinho nos pneus e conferência. Avisamos assim que ficar pronto.`, url: C, tag: tag('c') }
    case 'foto_antes': return b.photoBefore ? { title: 'Foto de antes no app', body: `${hi}registramos ${car} antes da lavagem. Toque para ver.`, url: C, tag: tag('c'), ...img(b.photoBefore) } : null
    case 'foto_depois': return b.photoAfter ? { title: 'Foto de depois no app', body: `${hi}veja como ${car} ficou. O antes e depois está guardado no seu histórico.`, url: C, tag: tag('c'), ...img(b.photoAfter) } : null
    case 'concluido': return { title: 'Seu carro está pronto!', body: `${hi}lavagem finalizada${b.workMinutes ? ` em ${b.workMinutes} min` : ''}. Total: ${brl(b.total)}.${b.photoAfter ? ' Veja o antes e depois no app.' : ' Obrigado!'}`, url: C, tag: tag('c'), ...img(b.photoAfter) }
    case 'remarcada': return { title: `Lavagem remarcada: ${t}`, body: `${hi}${car} · ${brl(b.total)}. Qualquer dúvida, fale com a equipe.`, url: C, tag: tag('c') }
    case 'cancelada': return b.cancelledBy === 'cliente' ? null : { title: `Lavagem de ${dia(b.date, today)} cancelada`, body: `${hi}sua lavagem das ${b.start} foi cancelada pela equipe. Fale com a gente no WhatsApp para remarcar.`, url: C, tag: tag('c') }
    default: return null
  }
}

// ---------------------------------------------------------------- envio
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true })
  const { booking = null, secret, sub = null, event = null } = await req.json().catch(() => ({}))
  if (!secret || typeof secret !== 'string') return json({ error: 'forbidden' }, 403)

  const load = () => sb.rpc('push_ctx', { p_secret: secret, p_booking: booking, p_sub: sub })
  let { data: ctx, error } = await load()
  if (error) return json({ error: 'forbidden' }, 403)

  // primeira vez: cria as chaves do push e guarda no banco
  if (!ctx.vapid?.private) {
    const k = webpush.generateVAPIDKeys()
    await sb.rpc('push_set_vapid', { p_secret: secret, p_public: k.publicKey, p_private: k.privateKey })
    ;({ data: ctx } = await load())
  }
  const c = ctx as Ctx
  if (!event) return json({ ok: true, ready: Boolean(c.vapid.public) })

  webpush.setVapidDetails('mailto:contato@movacar.app', c.vapid.public!, c.vapid.private!)
  const dead: string[] = []
  let sent = 0
  await Promise.all(c.subs.map(async (s) => {
    const m = messages(String(event), c.booking, c.today, s.kind)
    if (!m) return
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(m), { TTL: event === 'lembrete' ? 1800 : String(event).startsWith('etapa:') ? 900 : 6 * 3600, urgency: 'high' })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) dead.push(s.id)
    }
  }))
  if (dead.length) await sb.rpc('push_drop', { p_secret: secret, p_ids: dead })
  return json({ ok: true, event, sent, removed: dead.length })
})
