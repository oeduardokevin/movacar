// =====================================================================
//  Pré-renderização (roda no fim do `npm run build`, também na Vercel)
//  Gera o HTML pronto da página inicial e das páginas de serviço e de cidades,
//  com título, descrição e dados estruturados de cada uma, e o sitemap.xml.
//  Assim o Google lê o texto do site sem precisar rodar o JavaScript.
// =====================================================================
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const SSR_DIR = join(ROOT, 'dist-ssr')

// ---- um "navegador" falso para os módulos do site que leem window/document ao carregar
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://movacar.com.br/', pretendToBeVisual: true })
const w = dom.window
w.__MOVACAR_SSR__ = true
w.matchMedia = w.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
class NoopObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
w.IntersectionObserver = w.IntersectionObserver || NoopObserver
w.ResizeObserver = w.ResizeObserver || NoopObserver
w.scrollTo = () => {}
const define = (k, v) => { try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) } catch { /* ignora */ } }
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'CustomEvent', 'Event', 'getComputedStyle', 'matchMedia', 'IntersectionObserver', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'DOMParser', 'scrollTo', 'innerWidth', 'innerHeight', 'addEventListener', 'removeEventListener', 'dispatchEvent']) {
  if (k in w) define(k, typeof w[k] === 'function' && /^[a-z]/.test(k) && k !== 'getComputedStyle' ? w[k].bind(w) : w[k])
}
globalThis.window = w
globalThis.__MOVACAR_SSR__ = true

const ssr = await import(pathToFileURL(join(SSR_DIR, 'entry-server.js')).href)
const { render, SEO_PAGES, homeFaq, homeFaqShort, pageFaq, SETTINGS, BRAND, SIZES, SERVICE, PHONE_INTL, SITE, CITY_PAGES } = ssr

const template = readFileSync(join(DIST, 'index.html'), 'utf8')
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const json = (o) => JSON.stringify(o, null, 2).replace(/</g, '\\u003c')

// ---- dados para o Google (schema.org)
const s = SETTINGS
const days = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 0: 'Sunday' }
const two = (h) => `${String(h).padStart(2, '0')}:00`
const hours = []
// Com pausa para almoço, cada dia vira dois períodos (ex.: 08:00–13:00 e 14:00–17:00)
const toM = (v) => (typeof v === 'string' && v.includes(':') ? Number(v.split(':')[0]) * 60 + Number(v.split(':')[1]) : Number(v) * 60)
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const L = s.lunch && s.lunch.start != null && s.lunch.end != null && toM(s.lunch.end) > toM(s.lunch.start) ? { start: toM(s.lunch.start), end: toM(s.lunch.end) } : null
const spec = (dayOfWeek, openH, closeH) => {
  const open = openH * 60, close = closeH * 60
  const parts = L && L.start > open && L.end < close ? [[open, L.start], [L.end, close]] : [[open, close]]
  for (const [o, c] of parts) hours.push({ '@type': 'OpeningHoursSpecification', dayOfWeek, opens: hm(o), closes: hm(c) })
}
const normal = s.openDays.filter((d) => !s.dayHours?.[d])
if (normal.length) spec(normal.map((d) => days[d]), Number(s.openHour), Number(s.closeHour))
for (const [d, h] of Object.entries(s.dayHours || {})) if (s.openDays.includes(Number(d))) spec(days[d], Number(h.open), Number(h.close))
const prices = SIZES.map((z) => s.prices[z.id] ?? z.price)
const BUSINESS_ID = `${SITE}/#empresa`
const business = {
  '@type': 'AutoWash',
  '@id': BUSINESS_ID,
  name: BRAND.name,
  url: `${SITE}/`,
  logo: `${SITE}/icons/icon-512.png`,
  image: `${SITE}/og-movacar.jpg`,
  description: 'Estética automotiva a domicílio em Belo Horizonte e região: lavagem completa do carro, por fora e por dentro, no endereço do cliente.',
  telephone: PHONE_INTL,
  priceRange: `R$ ${Math.min(...prices)} – R$ ${Math.max(...prices)}`,
  currenciesAccepted: 'BRL',
  paymentAccepted: 'Pix, cartão de crédito, cartão de débito, dinheiro',
  address: { '@type': 'PostalAddress', addressLocality: 'Belo Horizonte', addressRegion: 'MG', addressCountry: 'BR' },
  areaServed: [{ '@type': 'City', name: 'Belo Horizonte' }, ...CITY_PAGES.map((p) => ({ '@type': 'City', name: p.city.name }))],
  openingHoursSpecification: hours,
  sameAs: [`https://www.instagram.com/${BRAND.instagram}/`],
  makesOffer: SIZES.map((z, k) => ({ '@type': 'Offer', name: `${SERVICE.name} · ${z.name}`, price: String(prices[k]), priceCurrency: 'BRL', itemOffered: { '@type': 'Service', name: `${SERVICE.name} (${z.name})` } })),
}
const faqLd = (items) => ({ '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
const crumbsLd = (list) => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([name, url], k) => ({ '@type': 'ListItem', position: k + 1, name, item: url })) })

// No app (app.movacar.com.br) e nas telas internas (#/...), a página pronta do site não deve
// aparecer nem por um instante: limpa antes de o navegador desenhar.
const CLEAR = `<script>(function(){var r=document.getElementById('root');if(r&&(/^app\\./i.test(location.hostname)||/^#\\/./.test(location.hash)))r.innerHTML=''})()</script>`

function page(html, { title, description, url, ld, absolute }) {
  let out = template
    .replace('<div id="root"></div>', `<div id="root">${html}</div>${CLEAR}`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">\n${json({ '@context': 'https://schema.org', '@graph': ld })}\n    </script>`)
  // Páginas em subpastas: os arquivos do site ficam na raiz
  if (absolute) out = out.replace(/(src|href)="\.\//g, '$1="/')
  return out
}

const today = new Date().toISOString().slice(0, 10)
const urls = []

// ---- página inicial
{
  const html = render(null)
  const title = 'Movacar · Estética automotiva e lavagem de carro a domicílio em BH'
  const description = 'Estética automotiva a domicílio em Belo Horizonte e região: lavagem completa do carro, por fora e por dentro, na sua casa ou no trabalho. Agende online em 2 minutos.'
  const ld = [business, { '@type': 'WebSite', '@id': `${SITE}/#site`, url: `${SITE}/`, name: BRAND.name, inLanguage: 'pt-BR', publisher: { '@id': BUSINESS_ID } }, faqLd(homeFaqShort(s))]
  writeFileSync(join(DIST, 'index.html'), page(html, { title, description, url: `${SITE}/`, ld, absolute: true }))
  urls.push([`${SITE}/`, '1.0'])
}

// ---- páginas de serviço e de cidades
for (const p of SEO_PAGES) {
  const url = `${SITE}/${p.slug}`
  const html = render(p)
  const crumbs = [['Início', `${SITE}/`]]
  if (p.kind === 'city') crumbs.push(['Lavagem a domicílio', `${SITE}/lavagem-de-carro-a-domicilio-bh`])
  crumbs.push([p.kind === 'city' ? p.city.name : p.eyebrow, url])
  const service = {
    '@type': 'Service',
    name: p.h1,
    serviceType: p.slug.startsWith('estetica') ? 'Estética automotiva a domicílio' : 'Lavagem de carro a domicílio',
    url,
    provider: { '@id': BUSINESS_ID },
    areaServed: p.kind === 'city' ? { '@type': 'City', name: p.city.name } : business.areaServed,
    offers: SIZES.map((z, k) => ({ '@type': 'Offer', name: `${SERVICE.name} · ${z.name}`, price: String(prices[k]), priceCurrency: 'BRL' })),
  }
  const ld = [business, service, crumbsLd(crumbs), faqLd(pageFaq(p, s))]
  const dir = join(DIST, ...p.slug.split('/'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), page(html, { title: p.title, description: p.description, url, ld, absolute: true }))
  urls.push([url, p.kind === 'city' ? '0.7' : '0.9'])
}

// ---- proposta de parceria (oficinas e concessionárias): fora do sitemap, é um link que a equipe manda
{
  const url = `${SITE}/parceria`
  const html = render('parceria')
  const title = 'Parceria Movacar · Indique e ganhe a cada carro lavado'
  const description = 'Proposta de parceria para oficinas, concessionárias e lojas: indique a lavagem a domicílio da Movacar aos seus clientes e receba no Pix por cada cliente novo. Sem custo e sem contrato.'
  const ld = [business, { '@type': 'WebPage', name: title, url, description, publisher: { '@id': BUSINESS_ID } }]
  mkdirSync(join(DIST, 'parceria'), { recursive: true })
  writeFileSync(join(DIST, 'parceria', 'index.html'), page(html, { title, description, url, ld, absolute: true }))
}

// ---- sitemap
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, pr]) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${pr}</priority>\n  </url>`).join('\n')}
</urlset>
`)

rmSync(SSR_DIR, { recursive: true, force: true })
console.log(`Pré-renderização: ${urls.length} páginas prontas e sitemap.xml gerado.`)
process.exit(0)
