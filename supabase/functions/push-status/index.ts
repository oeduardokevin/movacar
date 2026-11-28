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
  startedAt?: string | null; finishedAt?: string | null; arrivedAt?: string | null
}
// As lavagens do mesmo dia (para "2ª de 4 hoje", a próxima e o resumo da manhã)
type DayItem = { id: string; start: string; status: string; total: number; partnerId?: string | null; name?: string; district?: string | null }
type Ctx = { vapid: { public: string | null; private: string | null }; today: string; booking: Booking | null; day?: DayItem[]; subs: Sub[] }
type Msg = { title: string; body: string; url: string; tag: string; image?: string; silent?: boolean; badge?: number; timestamp?: string }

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

// ---------------------------------------------------------------- lavagem ao vivo
// Etapas iguais às do app (config.js: WASH_STAGES) e aos cortes do banco (app.wash_cuts)
const STAGES = [
  { id: 'rodas', name: 'rodas e pré-lavagem', share: 0.22 },
  { id: 'lavagem', name: 'lavagem e secagem', share: 0.30 },
  { id: 'interior', name: 'interior e vidros', share: 0.30 },
  { id: 'final', name: 'finalizando', share: 0.18 },
]
const dots = (i: number) => '●'.repeat(i) + '○'.repeat(STAGES.length - i)
const hm = (d: Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(d)
const mins = (b: Booking) => Math.max(20, Number(b.minutes) || 60)
const since = (iso?: string | null) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : 0)
const eta = (b: Booking) => (b.startedAt ? hm(new Date(Date.parse(b.startedAt) + mins(b) * 60000)) : '')
function stageAt(b: Booking) {
  const el = since(b.startedAt) / mins(b)
  let acc = 0
  for (let k = 0; k < STAGES.length; k++) { acc += STAGES[k].share; if (el < acc) return k }
  return STAGES.length - 1
}
const ordinal = (n: number) => `${n}ª`
// Placar do dia de quem recebe: a equipe vê todas; o parceiro, só as dele
function dayOf(day: DayItem[] = [], b: Booking, kind: Kind) {
  const list = kind === 'partner' ? day.filter((x) => x.partnerId === b.partnerId) : day
  const done = list.filter((x) => x.status === 'concluido')
  const pos = list.findIndex((x) => x.id === b.id) + 1
  const next = list.find((x) => x.status !== 'concluido' && x.id !== b.id && !['a_caminho', 'chegou', 'em_lavagem'].includes(x.status))
  const sum = list.reduce((a, x) => a + (Number(x.total) || 0), 0)
  return { list, total: list.length, done: done.length, left: list.length - done.length, pos, next, sum }
}
const who = (x?: DayItem) => (x ? `${x.start} ${first(x.name)}${x.district && x.district !== 'Minha localização' ? ` (${x.district})` : ''}` : '')

// ---------------------------------------------------------------- quem recebe o quê
function messages(event: string, b: Booking | null, today: string, kind: Kind, day: DayItem[] = []): Msg | null {
  if (event === 'teste') {
    const body = kind === 'admin' ? 'Este aparelho vai receber: novos agendamentos, a lavagem ao vivo (início, etapas e ✓ concluída), o resumo do dia às 7h, cancelamentos e avaliações.'
      : kind === 'partner' ? 'Este aparelho vai receber: lavagens enviadas para você, lembrete 24 h antes, a lavagem ao vivo e remarcações.'
      : 'Você vai receber por aqui: confirmação, lembrete 24 h antes e 1 h antes, a caminho, chegamos, cada etapa da lavagem e ✓ carro pronto, com foto.'
    return { title: 'Avisos da Movacar ativados', body, url: kind === 'admin' ? './#/app/painel' : kind === 'partner' ? './#/app/rua' : './#/app/inicio', tag: 'movacar-teste' }
  }
  if (!b) return null
  const t = quando(b, today)
  const C = './#/app/inicio'
  const tag = (k: string) => `${k}-${b.id}`

  // Equipe e parceiro: a lavagem em andamento vira um aviso "ao vivo" que vai sendo atualizado
  // (início, cada etapa e ✓ concluída), com o placar do dia.
  if (kind !== 'client') {
    const live = teamLive(event, b, kind, day)
    if (live !== undefined) return live
  }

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
    // Chegou e não tocou em "Iniciar serviço" (10 e 20 min depois): o tempo da lavagem só conta a partir do início.
    // Lavagem de parceiro: o aviso vai só para o parceiro.
    if (event === 'comecar') return b.partnerId ? null : {
      title: `Já começou a lavagem de ${first(b.name)}?`,
      body: `Chegaram há mais de 10 min. Terminando os vídeos, tire a foto de antes e toque em "Iniciar serviço" para o tempo contar certo.`,
      url: './#/app/rua', tag: tag('comecar'),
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
    if (event === 'vespera') return { title: `Lembrete: ${t} · ${first(b.name)}`, body: `${carro(b)} · ${local(b)} · cobrar ${brl(b.total)}`, url: './#/app/parceiro', tag: tag('vespera') }
    if (event === 'comecar') return { title: `Já começou a lavagem de ${first(b.name)}?`, body: `Você chegou há mais de 10 min. Terminando os vídeos, tire a foto de antes e toque em "Iniciar serviço" para o tempo contar certo.`, url: P, tag: tag('comecar') }
    if (event === 'lembrete') return { title: `Em 1 hora: ${first(b.name)} às ${b.start}`, body: `${carro(b)} · ${local(b)} · cobrar ${brl(b.total)}. Abra o Modo rua para a rota.`, url: P, tag: tag('lembrete') }
    return null
  }

  // cliente
  const car = b.car ? `seu ${b.car}` : 'seu carro'
  const hi = b.name ? `${first(b.name)}, ` : ''
  switch (event) {
    case 'confirmado': return { title: `Lavagem confirmada: ${t}`, body: `${hi}${car} · ${brl(b.total)} na entrega${b.payMethod ? ` (${b.payMethod})` : ''}. Código ${b.code}.`, url: C, tag: tag('c') }
    // 24 horas antes (ou às 19 h da véspera, para quem marcou em cima da hora)
    case 'vespera': return { title: `Lembrete: lavagem ${t}`, body: `${hi}${car} · ${[b.street, b.number].filter(Boolean).join(', ') || local(b)} · ${brl(b.total)} na entrega. Deixe o carro em local de fácil acesso, perto de torneira e tomada. Precisa remarcar? Toque aqui.`, url: C, tag: tag('c') }
    case 'lembrete': return { title: `Daqui a 1 hora: sua lavagem às ${b.start}`, body: `${hi}a equipe sai em breve para lavar ${car}. Total ${brl(b.total)} na entrega.`, url: C, tag: tag('c') }
    case 'a_caminho': return { title: 'Estamos a caminho', body: `${hi}a equipe Movacar saiu para lavar ${car}. Chegamos em poucos minutos.`, url: C, tag: tag('c') }
    case 'chegou': return { title: 'Chegamos!', body: `${hi}a equipe está no local. Pode liberar ${car}, por favor.`, url: C, tag: tag('c') }
    case 'em_lavagem': return { title: `${dots(1)} Começamos a lavagem`, body: `${hi}${car} já está sendo lavado${b.startedAt ? `, pronto por volta das ${eta(b)}` : b.minutes ? ` (cerca de ${b.minutes} min)` : ''}. Acompanhe cada etapa pelo app${b.photoBefore ? ', já com a foto de antes' : ''}.`, url: C, tag: tag('c'), timestamp: b.startedAt || undefined, ...img(b.photoBefore) }
    // etapas que avançam pelo relógio (a primeira, rodas e pré-lavagem, vai no aviso de início)
    case 'etapa:lavagem': return { title: `${dots(2)} Etapa 2 de 4: lavagem e secagem`, body: `${hi}rodas e pneus prontos. Agora é shampoo, enxágue e secagem de ${car}. Lavando há ${since(b.startedAt)} min${b.startedAt ? `, pronto ~${eta(b)}` : ''}.`, url: C, tag: tag('c'), timestamp: b.startedAt || undefined }
    case 'etapa:interior': return { title: `${dots(3)} Etapa 3 de 4: interior e vidros`, body: `${hi}por fora ${car} já está seco. Agora é aspiração, painel, portas e vidros. Lavando há ${since(b.startedAt)} min${b.startedAt ? `, pronto ~${eta(b)}` : ''}.`, url: C, tag: tag('c'), timestamp: b.startedAt || undefined }
    case 'etapa:final': return { title: `${dots(4)} Finalizando seu carro`, body: `${hi}últimos detalhes: pretinho nos pneus e conferência. Avisamos assim que ficar pronto.`, url: C, tag: tag('c'), timestamp: b.startedAt || undefined }
    case 'foto_antes': return b.photoBefore ? { title: 'Foto de antes no app', body: `${hi}registramos ${car} antes da lavagem. Toque para ver.`, url: C, tag: tag('c'), ...img(b.photoBefore) } : null
    case 'foto_depois': return b.photoAfter ? { title: 'Foto de depois no app', body: `${hi}veja como ${car} ficou. O antes e depois está guardado no seu histórico.`, url: C, tag: tag('c'), ...img(b.photoAfter) } : null
    case 'concluido': return { title: '✓ Seu carro está pronto!', body: `${hi}lavagem finalizada${b.workMinutes ? ` em ${b.workMinutes} min` : ''}. Total: ${brl(b.total)}.${b.photoAfter ? ' Veja o antes e depois no app.' : ' Obrigado!'}`, url: C, tag: tag('c'), ...img(b.photoAfter) }
    case 'remarcada': return { title: `Lavagem remarcada: ${t}`, body: `${hi}${car} · ${brl(b.total)}. Qualquer dúvida, fale com a equipe.`, url: C, tag: tag('c') }
    case 'cancelada': return b.cancelledBy === 'cliente' ? null : { title: `Lavagem de ${dia(b.date, today)} cancelada`, body: `${hi}sua lavagem das ${b.start} foi cancelada pela equipe. Fale com a gente no WhatsApp para remarcar.`, url: C, tag: tag('c') }
    default: return null
  }
}

// undefined = este evento não é "ao vivo" (segue as mensagens normais); null = não avisar
function teamLive(event: string, b: Booking, kind: Kind, day: DayItem[]): Msg | null | undefined {
  const D = dayOf(day, b, kind)
  const url = './#/app/rua'
  const tag = `live-${b.id}`
  const quem = `${first(b.name)}${kind === 'admin' && b.partnerName ? ` (${first(b.partnerName)})` : ''}`
  const placar = D.total > 1 && D.pos ? ` · ${ordinal(D.pos)} de ${D.total} hoje` : ''
  if (event === 'resumo') {
    if (!D.total) return null
    const rest = D.list.slice(0, 4).map(who).join(' · ')
    return {
      title: `Hoje: ${D.total} ${D.total === 1 ? 'lavagem' : 'lavagens'} · ${brl(D.sum)}`,
      body: `${rest}${D.total > 4 ? ` · +${D.total - 4}` : ''}. Bom trabalho!`,
      url: kind === 'partner' ? './#/app/parceiro' : './#/app/agenda', tag: `resumo-${b.date}`,
    }
  }
  if (event === 'em_lavagem') return {
    title: `Lavando agora: ${quem} · ${dots(1)}`,
    body: `${carro(b)} · ${local(b)} · começou ${b.startedAt ? hm(new Date(b.startedAt)) : 'agora'}${b.startedAt ? `, pronto ~${eta(b)}` : ''}${placar}`,
    url, tag, timestamp: b.startedAt || undefined,
  }
  if (event.startsWith('etapa:')) {
    const k = Math.max(1, STAGES.findIndex((x) => x.id === event.slice(6)), stageAt(b))
    return {
      title: `Lavando: ${quem} · há ${since(b.startedAt)} min`,
      body: `Etapa ${k + 1} de ${STAGES.length} ${dots(k + 1)} ${STAGES[k].name} · pronto ~${eta(b)}${placar}`,
      url, tag, timestamp: b.startedAt || undefined, silent: true,
    }
  }
  if (event === 'concluido') {
    const tempo = b.workMinutes ? ` em ${b.workMinutes} min` : ''
    if (D.total > 0 && D.left === 0) return {
      title: `✓ Dia fechado: ${D.total} de ${D.total} ${D.total === 1 ? 'lavagem' : 'lavagens'}`,
      body: `${quem} foi a última${tempo}. ${brl(D.sum)} no dia.`,
      url: kind === 'partner' ? './#/app/parceiro' : './#/app/painel', tag,
    }
    return {
      title: `✓ Concluída: ${quem}${tempo}`,
      body: `${brl(b.total)} · ${D.done} de ${D.total} feitas hoje${D.next ? ` · próxima ${who(D.next)}` : ''}`,
      url, tag,
    }
  }
  return undefined
}

// Número no ícone do app da equipe/parceiro: lavagens que faltam hoje
function badgeFor(kind: Kind, b: Booking | null, today: string, day: DayItem[] = []) {
  if (kind === 'client' || !b || b.date !== today || !day.length) return undefined
  return dayOf(day, b, kind).left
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
    const m = messages(String(event), c.booking, c.today, s.kind, c.day || [])
    if (!m) return
    const badge = badgeFor(s.kind, c.booking, c.today, c.day || [])
    if (badge !== undefined) m.badge = badge
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(m), { TTL: event === 'lembrete' ? 1800 : event === 'comecar' || String(event).startsWith('etapa:') ? 900 : event === 'resumo' ? 3 * 3600 : 6 * 3600, urgency: m.silent ? 'normal' : 'high' })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) dead.push(s.id)
    }
  }))
  if (dead.length) await sb.rpc('push_drop', { p_secret: secret, p_ids: dead })
  return json({ ok: true, event, sent, removed: dead.length })
})
