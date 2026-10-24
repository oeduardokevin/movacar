// =====================================================================
//  Domínios: site (movacar.com.br) e app (app.movacar.com.br) ficam separados.
//  Em qualquer outro endereço (localhost, *.vercel.app, arquivo local) tudo
//  funciona junto como antes.
// =====================================================================
export const SITE_HOST = 'movacar.com.br'
export const APP_HOST = 'app.movacar.com.br'
export const SITE_URL = `https://${SITE_HOST}/`
export const APP_URL = `https://${APP_HOST}/`

const host = typeof location !== 'undefined' ? location.hostname.toLowerCase() : ''
export const IS_APP_HOST = host === APP_HOST
export const IS_SITE_HOST = host === SITE_HOST || host === `www.${SITE_HOST}`
export const SPLIT = IS_APP_HOST || IS_SITE_HOST

// Link para dentro do app (ex.: appHref('/agendar') ou appHref('/entrar?perfil=equipe'))
export const appHref = (path = '') => (SPLIT ? `${APP_URL}#/app${path}` : `#/app${path}`)
// Link para o site público (home)
export const siteHref = () => (SPLIT ? SITE_URL : '#/')
// Endereço base do app para mandar por WhatsApp (convite de parceiro etc.)
export const appBase = () => (SPLIT ? APP_URL : location.origin + location.pathname)

// Link do agendamento para mandar ao cliente: abre o app já dentro da lavagem dele, sem digitar nada.
// O código e o WhatsApp vão depois do "#", parte do endereço que o navegador não envia ao servidor.
export const bookingLink = (code, phone) => `${appBase()}#/app/entrar?codigo=${encodeURIComponent(String(code || '').toUpperCase())}&tel=${String(phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}`
