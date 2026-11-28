// =====================================================================
//  De onde veio o cliente ("Como conheceu a Movacar?")
//
//  - Na primeira visita olhamos o endereço e a página anterior:
//      utm_medium pago / fbclid vindo do Facebook  → anuncio
//      gclid ou vindo do Google                    → google
//      vindo do Instagram (bio, stories)           → instagram
//    Para os anúncios que levam ao site, usem no link do anúncio: ?utm_source=meta&utm_medium=anuncio
//  - Guarda só o tipo (ex.: "google") por 30 dias, num cookie do domínio
//    principal, para valer no site e no app (são endereços diferentes).
//    Nada de nome, telefone ou identificador: é só a categoria.
//  - No agendamento a pessoa vê a resposta já marcada e pode trocar.
//  - Parceiro de indicação (oficina, concessionária): o QR Code leva para
//    movacar.com.br/?parceiro=CODIGO. Guardamos o código (só ele) por 30 dias
//    e a origem vira "parceiro". O código vai junto no agendamento e na
//    mensagem do WhatsApp, para a comissão cair para quem indicou.
// =====================================================================
import { ORIGINS } from '../config'
import { SPLIT, SITE_HOST } from './hosts'

const NAME = 'mvc_origem'
const IDS = ORIGINS.map((o) => o.id)
const MAX_AGE = 60 * 60 * 24 * 30
const REF_NAME = 'mvc_parceiro'
export const REF_RE = /^[A-Z0-9]{3,12}$/
export const cleanRef = (v) => { const c = String(v || '').trim().toUpperCase(); return REF_RE.test(c) ? c : '' }

function readCookie() {
  if (typeof document === 'undefined') return null
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${NAME}=([a-z]+)`))
  return m && IDS.includes(m[1]) ? m[1] : null
}
function setCookie(name, value) {
  try { document.cookie = `${name}=${value}; path=/; max-age=${MAX_AGE}; SameSite=Lax${SPLIT ? `; domain=.${SITE_HOST}; Secure` : ''}` } catch { /* sem cookie, sem problema */ }
}
const writeCookie = (id) => setCookie(NAME, id)
function readRef() {
  if (typeof document === 'undefined') return ''
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${REF_NAME}=([A-Z0-9]+)`))
  return m ? cleanRef(m[1]) : ''
}

// Lê os parâmetros antes e depois do "#" (o app usa HashRouter: #/app/agendar?utm_source=...)
function params() {
  const out = new URLSearchParams(location.search)
  const h = location.hash.indexOf('?')
  if (h >= 0) new URLSearchParams(location.hash.slice(h + 1)).forEach((v, k) => { if (!out.has(k)) out.set(k, v) })
  return out
}

// Regra pura (testável): devolve o id ou null quando não dá para saber
export function detectOrigin({ search, referrer = '' }) {
  const p = search instanceof URLSearchParams ? search : new URLSearchParams(search || '')
  const src = (p.get('utm_source') || '').toLowerCase()
  const med = (p.get('utm_medium') || '').toLowerCase()
  const ref = (referrer || '').toLowerCase()
  const forced = (p.get('origem') || '').toLowerCase()
  if (IDS.includes(forced)) return forced
  const paid = /(^|[^a-z])(cpc|ppc|paid|ads?|anuncio|patrocinado)([^a-z]|$)/.test(med) || /ads/.test(src)
  if (paid && /google/.test(src)) return 'google'
  if (paid) return 'anuncio'
  if (p.get('gclid')) return 'google'
  if (/instagram/.test(src) || /instagram\.com/.test(ref)) return 'instagram'
  if (p.get('fbclid') || /facebook|fb|meta/.test(src) || /facebook\.com|fb\.com/.test(ref)) return 'anuncio'
  if (/google/.test(src) || /(^|\.)google\.[a-z.]+/.test(ref.replace(/^https?:\/\//, ''))) return 'google'
  return null
}

// Chamada uma vez ao abrir o site/app. Não troca uma origem já guardada (vale o primeiro contato),
// a não ser que venha de um anúncio: aí o anúncio é que trouxe a pessoa de volta.
export function captureOrigin() {
  if (typeof location === 'undefined') return
  // Link ou QR Code de parceiro: vale sobre qualquer outra origem (foi o parceiro que mandou a pessoa)
  const pr = params()
  const code = cleanRef(pr.get('parceiro') || pr.get('ref'))
  if (code) { setCookie(REF_NAME, code); writeCookie('parceiro'); return }
  let ref = ''
  try { ref = document.referrer && !document.referrer.includes(SITE_HOST) ? document.referrer : '' } catch { /* noop */ }
  const found = detectOrigin({ search: params(), referrer: ref })
  if (!found) return
  const cur = readCookie()
  if (!cur || (found === 'anuncio' && cur !== 'anuncio')) writeCookie(found)
}

export const savedOrigin = () => readCookie()
// Código do parceiro que indicou esta visita ('' se não veio de parceiro)
export const savedRef = () => (readCookie() === 'parceiro' ? readRef() : '')

// Texto do WhatsApp com o código do parceiro no fim (a equipe vê quem indicou)
export const withRef = (text, code = savedRef()) => (code && !String(text).includes(code) ? `${text}\n\n(Indicação: código ${code})` : text)

// Os links de WhatsApp do site são gerados no servidor (página pronta), sem saber do código.
// Na hora do toque, se a pessoa veio de um parceiro, o código entra na mensagem.
export function tagWhatsAppLinks() {
  if (typeof document === 'undefined') return
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href*="wa.me/"]')
    const code = a && savedRef()
    if (!code) return
    try {
      const u = new URL(a.href)
      const text = withRef(u.searchParams.get('text') || 'Olá! Quero agendar uma lavagem.', code)
      a.href = `${u.origin}${u.pathname}?text=${encodeURIComponent(text)}` // %20, não "+": o WhatsApp mostra certinho
    } catch { /* link estranho: segue como está */ }
  }, true)
}

// Parceiro que indicou o cliente: o marcado na ficha ou, se não tiver, o do primeiro agendamento
export function clientRef(s, c) {
  if (!c) return ''
  if (c.ref) return cleanRef(c.ref)
  const first = s.bookings
    .filter((b) => b.clientId === c.id && b.ref)
    .sort((a, b) => ((a.createdAt || a.date) < (b.createdAt || b.date) ? -1 : 1))[0]
  return first ? cleanRef(first.ref) : ''
}

// Origem de um cliente: a marcada na ficha ou, se não tiver, a do primeiro agendamento dele
export function clientOrigin(s, c) {
  if (!c) return null
  if (c.origin && IDS.includes(c.origin)) return c.origin
  const first = s.bookings
    .filter((b) => b.clientId === c.id && b.origin && IDS.includes(b.origin))
    .sort((a, b) => ((a.createdAt || a.date) < (b.createdAt || b.date) ? -1 : 1))[0]
  return first ? first.origin : null
}
