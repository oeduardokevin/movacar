// =====================================================================
//  Microsoft Clarity: mapa de calor (onde as pessoas clicam e até onde rolam)
//  e gravação das visitas, para ver onde elas travam no agendamento.
//
//  Regras (as mesmas do Meta Pixel):
//   - Só carrega depois que a pessoa aceita os cookies (LGPD). Sem aceite, nada é gravado.
//   - Só nos domínios oficiais (movacar.com.br e app.movacar.com.br).
//   - Nunca com a equipe ou um parceiro logado.
//   - Só nas telas públicas (site, agendamento e entrada). Painel, Modo Rua e área do cliente ficam de fora.
//   - Campos digitados são escondidos pelo próprio Clarity. O resumo e a tela "Agendado!" têm
//     data-clarity-mask, então nome, endereço e código também não aparecem nas gravações.
//  Para testar fora dos domínios oficiais: localStorage 'movacar-pixel-debug' = '1'
// =====================================================================
import { BRAND } from '../config'
import { pixelAvailable, getConsent } from './pixel'

const ID = BRAND.clarity
let loaded = false
let running = false // gravando agora (pausa fora das telas públicas)

function load() {
  if (loaded) return
  loaded = true
  /* eslint-disable */
  ;(function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments) }
    t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y)
  })(window, document, 'clarity', 'script', ID)
  /* eslint-enable */
}

// Chamado a cada troca de tela e quando o aceite ou o login mudam.
export function syncClarity({ publicPage, staff }) {
  if (!ID || !pixelAvailable()) return
  const consent = getConsent()
  const want = consent === 'granted' && !staff && publicPage
  if (want) {
    load()
    window.clarity('consent')
    if (!running) { try { window.clarity('resume') } catch { /* noop */ } }
    running = true
  } else if (loaded && running) {
    // saiu das telas públicas, entrou como equipe ou recusou os cookies: para de gravar
    try { window.clarity('pause') } catch { /* noop */ }
    if (consent === 'denied') { try { window.clarity('consent', false) } catch { /* noop */ } }
    running = false
  }
}
