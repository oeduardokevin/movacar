// =====================================================================
//  Meta Pixel (anúncios do Facebook/Instagram)
//
//  O que é enviado:
//   - PageView          ao abrir o site e a tela de agendamento
//   - InitiateCheckout  quando a pessoa entra no agendamento (clicou em "Agendar")
//   - Lead              quando ela já informou carro e endereço dentro da área e chega na escolha do horário
//   - Schedule          quando o agendamento é confirmado, com o valor da lavagem
//   - Contact           quando toca num link do WhatsApp
//
//  Regras:
//   - Só carrega depois que a pessoa aceita os cookies (LGPD). Sem aceite, nada é enviado.
//   - Só funciona nos domínios oficiais (movacar.com.br e app.movacar.com.br).
//   - Nunca dispara com a equipe ou um parceiro logado, para não sujar os números com testes.
//   - Não envia nome, telefone nem endereço de ninguém.
// =====================================================================
import { BRAND } from '../config'
import { SPLIT, SITE_HOST } from './hosts'
import { getState } from './store'

const ID = BRAND.metaPixel
const KEY = 'movacar-consent'
const listeners = new Set()

const ls = (k) => { try { return localStorage.getItem(k) } catch { return null } }
// Fora dos domínios oficiais o pixel fica desligado. Para testar em outro endereço: localStorage 'movacar-pixel-debug' = '1'
export const pixelAvailable = () => Boolean(ID) && (SPLIT || ls('movacar-pixel-debug') === '1')
const isStaff = () => ['admin', 'partner'].includes(getState().session?.role)

// A resposta vale para o site e para o app: fica num cookie do domínio principal (e no aparelho, como reserva)
export function getConsent() {
  const m = typeof document !== 'undefined' && document.cookie.match(/(?:^|;\s*)mvc_consent=(granted|denied)/)
  return m ? m[1] : ls(KEY) === 'granted' || ls(KEY) === 'denied' ? ls(KEY) : null
}
export function setConsent(value) {
  const v = value === 'granted' ? 'granted' : 'denied'
  try { localStorage.setItem(KEY, v) } catch { /* noop */ }
  try { document.cookie = `mvc_consent=${v}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax${SPLIT ? `; domain=.${SITE_HOST}; Secure` : ''}` } catch { /* noop */ }
  if (v === 'granted') { pageView() } else if (window.fbq) { window.fbq('consent', 'revoke') }
  listeners.forEach((fn) => fn())
}
export const onConsentChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }

let loaded = false
function load() {
  if (loaded) return
  loaded = true
  /* eslint-disable */
  !(function (f, b, e, v, n, t, s) {
    if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }
    if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []
    t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s)
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  /* eslint-enable */
  window.fbq.disablePushState = true // as trocas de tela são contadas por nós (só as telas públicas)
  window.fbq('init', ID)
}

const canTrack = () => pixelAvailable() && getConsent() === 'granted' && !isStaff()

export function track(event, params, options) {
  if (!canTrack()) return false
  load()
  window.fbq('track', event, params || {}, options)
  return true
}

let lastPage = ''
export function pageView(path = '') {
  if (!canTrack()) return
  const key = path || location.hash || '/'
  if (key === lastPage) return // evita contar duas vezes a mesma tela
  lastPage = key
  track('PageView')
}

const BRL = 'BRL'
// Entrou no agendamento (veio de um botão "Agendar" ou direto do anúncio)
export const trackBookingStart = (value) => track('InitiateCheckout', { content_name: 'Lavagem Completa', content_category: 'Agendamento', currency: BRL, ...(value ? { value } : {}) })
// Informou carro e endereço atendido e chegou na escolha do horário: é um interessado de verdade
export const trackBookingLead = (value) => track('Lead', { content_name: 'Lavagem Completa', content_category: 'Agendamento', currency: BRL, ...(value ? { value } : {}) })
// Agendamento confirmado. O id do agendamento evita contar em dobro se um dia o servidor também enviar.
export const trackBooked = (b) => track('Schedule', { content_name: 'Lavagem Completa', currency: BRL, value: Number(b?.total) || 0 }, b?.id ? { eventID: b.id } : undefined)

// Toque em qualquer link do WhatsApp = contato
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href*="wa.me/"], a[href*="api.whatsapp.com"]')
    if (a) track('Contact', { content_name: 'WhatsApp' })
  }, { capture: true, passive: true })
}
