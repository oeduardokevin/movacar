// =====================================================================
//  Textos do site usados nas páginas para o Google (SEO): perguntas frequentes,
//  páginas de serviço e de cidades. São os mesmos na página pronta (gerada no build
//  por scripts/prerender.mjs) e no site depois que ele carrega.
//  Preços, horário e deslocamento vêm das Configurações (settings), como no resto do site.
// =====================================================================
import { BRAND, SIZES, SERVICE } from '../config'
import { money0 } from '../lib/format'
import { promoInfo, promoOff, promoWhen } from '../lib/promo'
import { plansOf, planFrom } from '../lib/plans'

export const SITE = 'https://movacar.com.br'
export const PHONE_DISPLAY = '(31) 99915-0767'
export const PHONE_INTL = '+55 31 99915-0767'

// 13 -> '13h', '13:10' -> '13h10'
const hh = (h) => { const [a, b] = String(h).split(':'); return b && b !== '00' ? `${Number(a)}h${b}` : `${Number(a)}h` }
// "segunda a sábado, das 8h às 17h, com pausa para almoço das 13h às 14h"
export function hoursText(s) {
  let base = baseHoursText(s)
  if (!(s.fixedSlots || []).length && s.lastStart != null && s.lastStart !== '' && !s.dayHours?.[6] && Number(s.lastStart) === Number(s.closeHour)) base += ` (o último horário começa às ${hh(s.lastStart)})`
  const l = s.lunch
  return l && l.start != null && l.end != null && l.start !== '' ? `${base}, com pausa para almoço das ${hh(l.start)} às ${hh(l.end)}` : base
}
function baseHoursText(s) {
  const open = s.openDays || [1, 2, 3, 4, 5, 6]
  const sat = s.dayHours?.[6]
  const satOpen = Number(sat?.open ?? s.openHour)
  const satClose = Number(sat?.close ?? s.closeHour)
  const weekdays = open.filter((d) => d >= 1 && d <= 5).length === 5
  if (weekdays && open.includes(6) && satOpen === Number(s.openHour) && satClose === Number(s.closeHour)) {
    return `segunda a sábado, das ${hh(s.openHour)} às ${hh(s.closeHour)}`
  }
  const parts = []
  if (weekdays) parts.push(`segunda a sexta, das ${hh(s.openHour)} às ${hh(s.closeHour)}`)
  if (open.includes(6)) parts.push(`sábado, das ${hh(satOpen)} às ${hh(satClose)}`)
  return parts.join(', e ')
}

export const priceOf = (s, id) => s.prices?.[id] ?? SIZES.find((x) => x.id === id)?.price
// "hatch R$ 70, sedã e picape compacta R$ 90, SUV R$ 110 e grande porte (...) R$ 130"
const PRICE_NAME = { P: 'hatch', M: 'sedã e picape compacta', SUV: 'SUV', G: 'grande porte (picapes médias, vans e SUVs grandes)' }
export const pricesText = (s) => {
  const parts = SIZES.map((z) => `${PRICE_NAME[z.id] || z.name.toLowerCase()} ${money0(priceOf(s, z.id))}`)
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`
}
export const travelText = (s) => s.feeEnabled === false
  ? 'Não cobramos deslocamento.'
  : `Até ${s.freeKm} km da nossa base não cobramos deslocamento; acima disso, ${money0(s.feePerKm)} por km. O valor aparece pelo CEP, antes de você confirmar.`

// Perguntas frequentes da página inicial (aparecem no site e nos dados para o Google)
export function homeFaq(s) {
  return [
    ['Preciso ter torneira e tomada?', 'Sim. Por enquanto usamos a água da sua torneira e uma tomada comum perto do carro. Todo o equipamento e os produtos vão com a equipe.'],
    ['Quanto custa a lavagem?', `A ${SERVICE.name}, por fora e por dentro, custa ${pricesText(s)}. Carro muito sujo (barro, pelo de animal, areia) tem acréscimo de R$ 30, avisado antes. ${travelText(s)}`],
    ['O que está incluso?', `Por fora: ${SERVICE.outside.join(', ').toLowerCase()}. Por dentro: ${SERVICE.inside.join(', ').toLowerCase()}.`],
    ['Quais bairros e cidades vocês atendem?', `${BRAND.area}: Belo Horizonte inteira e as cidades vizinhas, até ${s.maxKm} km da nossa base. ${travelText(s)}`],
    ['Qual o horário de atendimento?', `De ${hoursText(s)}.`],
    ['Vocês lavam em garagem de prédio?', 'Sim, se o condomínio permitir e houver torneira e tomada perto da vaga. Na dúvida, chame a gente no WhatsApp antes de agendar.'],
    ['Quanto tempo demora?', 'Depende do tamanho do carro e de quanto ele está sujo. Você não precisa esperar: segue o seu dia e acompanha cada etapa pelo app.'],
    ['Quando e como eu pago?', 'Depois de ver o carro pronto, por Pix, cartão ou dinheiro.'],
    ['E se chover?', 'Remarcamos sem custo, no horário que você escolher.'],
    ...(planQ(s) ? [planQ(s)] : []),
    ...(promoQ(s) ? [promoQ(s)] : []),
  ]
}

// Página inicial: só as dúvidas que travam o agendamento (as mesmas vão para o Google)
const SHORT_FAQ = ['Preciso ter torneira e tomada?', 'Quais bairros e cidades vocês atendem?', 'Quando e como eu pago?', 'Quanto tempo demora?', 'E se chover?', 'Vocês têm plano mensal?']
export const homeFaqShort = (s) => SHORT_FAQ.map((q) => homeFaq(s).find(([k]) => k === q)).filter(Boolean)

// Plano mensal (só quando os planos estão ligados nas Configurações)
export function planQ(s) {
  const p = plansOf(s)
  if (!p.active) return null
  const q = p.freqs.quinzenal, w = p.freqs.semanal
  return ['Vocês têm plano mensal?', `Sim. No plano quinzenal são ${q.visits} lavagens por mês, a partir de ${money0(planFrom(s, 'quinzenal'))}/mês; no semanal, ${w.visits} lavagens por mês, a partir de ${money0(planFrom(s, 'semanal'))}/mês. O dia e o horário ficam fixos, a cobrança é automática no cartão e você cancela quando quiser. O deslocamento é à parte, pelo endereço onde o carro fica.`]
}

// Desconto da primeira lavagem (só quando a promoção está ligada nas Configurações)
export function promoQ(s) {
  const p = promoInfo(s)
  const off = promoOff(p, s.prices)
  if (!off) return null
  const when = promoWhen(p)
  return ['Tem desconto na primeira lavagem?', `Sim. A primeira lavagem de cada cliente tem ${off.same ? '' : 'até '}${money0(off.value)} de desconto${off.same ? ', em qualquer tamanho de carro' : ''}${when ? `, para lavagens ${when}` : ''}. O desconto aparece no agendamento, antes de você confirmar.`]
}

// ---------------------------------------------------------------- páginas
// kind: 'service' (páginas de serviço) ou 'city' (cidades atendidas)
// km: distância aproximada de carro do centro da cidade até a base (linha reta x 1,3, arredondada)
export const CITIES = [
  { slug: 'ribeirao-das-neves', name: 'Ribeirão das Neves', km: 18, near: 'Justinópolis, a região de Neves mais perto da nossa base, fica a poucos minutos de Venda Nova.', spots: 'Justinópolis, Centro de Neves e os bairros ao redor' },
  { slug: 'vespasiano', name: 'Vespasiano', km: 20, near: 'Vespasiano fica no caminho do Vetor Norte, saindo de Venda Nova pela MG-10.', spots: 'o Centro e os bairros ao longo da MG-10' },
  { slug: 'santa-luzia', name: 'Santa Luzia', km: 18, near: 'Santa Luzia fica a nordeste de Venda Nova, com acesso pela MG-20.', spots: 'São Benedito, o Centro e os bairros próximos' },
  { slug: 'contagem', name: 'Contagem', km: 20, near: 'Contagem fica a oeste de BH; a parte norte da cidade é a mais perto da nossa base.', spots: 'os bairros do norte de Contagem e o Centro' },
]

export const SERVICE_PAGES = [
  {
    slug: 'estetica-automotiva-a-domicilio-bh',
    kind: 'service',
    title: 'Estética automotiva a domicílio em BH | Movacar',
    description: 'Estética automotiva a domicílio em Belo Horizonte e região: lavagem completa do carro, por fora e por dentro, na sua casa ou no trabalho. Agende online.',
    eyebrow: 'Estética automotiva a domicílio',
    h1: 'Estética automotiva a domicílio em BH',
    lead: 'A Movacar leva a estética automotiva até você: a equipe vai à sua casa ou ao seu trabalho, em Belo Horizonte e região, e faz a lavagem completa do carro no local, por fora e por dentro.',
  },
  {
    slug: 'lavagem-de-carro-a-domicilio-bh',
    kind: 'service',
    title: 'Lavagem de carro a domicílio em BH: preços e o que inclui | Movacar',
    description: 'Lavagem de carro a domicílio em Belo Horizonte: veja o que está incluso, as etapas e os preços por tamanho de carro. Agende online em 2 minutos.',
    eyebrow: 'Lavagem completa',
    h1: 'Lavagem de carro a domicílio em BH',
    lead: 'A Lavagem Completa da Movacar cuida do carro por fora e por dentro, na porta da sua casa ou no estacionamento do trabalho. Veja abaixo o que está incluso, como funciona e quanto custa.',
  },
]

export const CITY_PAGES = CITIES.map((c) => ({
  slug: `lavagem-de-carro-a-domicilio/${c.slug}`,
  kind: 'city',
  city: c,
  title: `Lavagem de carro a domicílio em ${c.name} | Movacar`,
  description: `Lavagem de carro a domicílio em ${c.name}: lavagem completa por fora e por dentro, na sua casa ou no trabalho. Veja preços e agende online.`,
  eyebrow: `Atendemos ${c.name}`,
  h1: `Lavagem de carro a domicílio em ${c.name}`,
  lead: `A Movacar atende ${c.name} com a lavagem completa do carro no local, por fora e por dentro. ${c.near}`,
}))

export const SEO_PAGES = [...SERVICE_PAGES, ...CITY_PAGES]
export const pageBySlug = (slug) => SEO_PAGES.find((p) => p.slug === slug.replace(/^\/+|\/+$/g, ''))

// Perguntas de cada página (todas verdadeiras para qualquer cidade atendida)
export function pageFaq(page, s) {
  const base = homeFaq(s)
  const get = (q) => base.find(([k]) => k === q)
  if (page.kind === 'city') {
    const c = page.city
    return [
      [`Vocês atendem em ${c.name}?`, `Sim. Atendemos ${c.spots}. O centro de ${c.name} fica a cerca de ${c.km} km de carro da nossa base, em Venda Nova. ${travelText(s)}`],
      get('Quanto custa a lavagem?'),
      get('Preciso ter torneira e tomada?'),
      get('Qual o horário de atendimento?'),
      get('Quando e como eu pago?'),
      promoQ(s),
    ].filter(Boolean)
  }
  if (page.slug.startsWith('estetica')) {
    return [
      ['O que é estética automotiva a domicílio?', 'É o cuidado com o carro feito no lugar onde ele está, sem você precisar levá-lo a um lava-jato. A equipe chega com o equipamento e os produtos e faz o serviço ali mesmo.'],
      get('O que está incluso?'),
      get('Quanto custa a lavagem?'),
      get('Quais bairros e cidades vocês atendem?'),
      get('Preciso ter torneira e tomada?'),
      get('E se chover?'),
    ]
  }
  return [
    get('O que está incluso?'),
    get('Quanto custa a lavagem?'),
    get('Quanto tempo demora?'),
    get('Preciso ter torneira e tomada?'),
    get('Vocês lavam em garagem de prédio?'),
    get('Quando e como eu pago?'),
    promoQ(s),
  ].filter(Boolean)
}
