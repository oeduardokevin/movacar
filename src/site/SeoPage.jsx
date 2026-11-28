// =====================================================================
//  Páginas de serviço e de cidades (para o Google): /estetica-automotiva-a-domicilio-bh,
//  /lavagem-de-carro-a-domicilio-bh e /lavagem-de-carro-a-domicilio/<cidade>.
//  Os textos ficam em ./content.js. O build gera o HTML pronto de cada uma (scripts/prerender.mjs).
// =====================================================================
import { useEffect } from 'react'
import { motion } from 'motion/react'
import { Check, MessageCircle, Car, MapPin, CalendarDays, Sparkles, Camera, Clock3, ShieldCheck, ChevronRight } from 'lucide-react'
import { BRAND, SIZES, SERVICE, EXTRAS } from '../config'
import { useStore } from '../lib/store'
import { money0 } from '../lib/format'
import { appHref } from '../lib/hosts'
import { STILL } from '../lib/ssr'
import { Button, Glass, LiquidBackground } from '../components/ui'
import { Nav, Footer, FinalCTA, FAQ, Reveal, SectionHead, MobileBar, ScrollProgress, useAnchorScroll } from './Landing'
import { pageFaq, hoursText, travelText, priceOf, CITY_PAGES, SERVICE_PAGES } from './content'
import './landing.css'

const wa = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`
const ease = [0.22, 1, 0.36, 1]
const enter = (delay = 0) => ({ initial: STILL ? false : { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, ease, delay } })

function Prices({ s }) {
  const dirty = EXTRAS.find((e) => e.id === 'sujo')
  return (
    <section className="section" id="precos">
      <div className="container narrow">
        <SectionHead eyebrow="Preços" title="Quanto custa" text={`${SERVICE.name}, por fora e por dentro. O preço depende do tamanho do carro.`} />
        <div className="seo-prices">
          {SIZES.map((z, k) => (
            <Reveal key={z.id} delay={k * 0.06} y={14}>
              <Glass className="seo-price" strong>
                <span className="sp-name">{z.name}</span>
                <strong className="sp-value num">{money0(priceOf(s, z.id))}</strong>
                <span className="sp-ex">{z.desc}. Ex.: {z.examples}</span>
                <Button size="sm" variant="aqua" href={appHref(`/agendar?porte=${z.id}`)} arrow>Agendar</Button>
              </Glass>
            </Reveal>
          ))}
        </div>
        <p className="price-note">{dirty ? `${dirty.name} (${dirty.desc.toLowerCase()}): + ${money0(dirty.price)}, avisado antes. ` : ''}{travelText(s)}</p>
      </div>
    </section>
  )
}

function Included({ withSteps }) {
  return (
    <section className="section alt" id="incluso">
      <div className="container narrow">
        <SectionHead eyebrow="O que está incluso" title={`${SERVICE.name}, por fora e por dentro`} />
        <Reveal>
          <Glass className="seo-included" strong>
            <div><span className="inc-h">Por fora</span><ul className="includes">{SERVICE.outside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
            <div><span className="inc-h">Por dentro</span><ul className="includes">{SERVICE.inside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
          </Glass>
        </Reveal>
        {withSteps && (
          <Reveal className="seo-steps-wrap">
            <h3 className="seo-h3">As {SERVICE.steps.length} etapas, em todo carro</h3>
            <ol className="all-steps">{SERVICE.steps.map((t, k) => <li key={t}><span className="num">{String(k + 1).padStart(2, '0')}</span>{t}</li>)}</ol>
          </Reveal>
        )}
      </div>
    </section>
  )
}

function HowTo({ s }) {
  const steps = [
    { icon: Car, t: 'Escolha o tamanho do carro', d: 'O preço aparece na hora.' },
    { icon: MapPin, t: 'Informe o endereço', d: 'Pelo CEP ou pela sua localização. O deslocamento aparece antes de confirmar.' },
    { icon: CalendarDays, t: 'Marque o horário', d: `Atendemos de ${hoursText(s)}.` },
    { icon: Sparkles, t: 'Receba o carro pronto', d: 'Você acompanha cada etapa pelo app, com fotos de antes e depois, e paga no fim.' },
  ]
  return (
    <section className="section" id="como-funciona">
      <div className="container narrow">
        <SectionHead eyebrow="Como funciona" title="Agendar leva 2 minutos" />
        <ol className="seo-how">
          {steps.map((x, k) => (
            <Reveal as="li" key={x.t} delay={k * 0.06} y={12}>
              <span className="step-dot"><x.icon aria-hidden="true" /></span>
              <div><b>{x.t}</b><p>{x.d}</p></div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Why() {
  const items = [
    { icon: Clock3, t: 'Você não sai de casa', d: 'Nada de ida, fila e volta do lava-jato. A lavagem acontece enquanto você segue o seu dia.' },
    { icon: Camera, t: 'Fotos de antes e depois', d: 'Cada etapa aparece no seu app, com as fotos guardadas a cada lavagem.' },
    { icon: ShieldCheck, t: 'O mesmo padrão sempre', d: `Checklist de ${SERVICE.steps.length} etapas e produtos profissionais, a maioria da Vonixx.` },
  ]
  return (
    <section className="section alt">
      <div className="container">
        <SectionHead eyebrow="Por que a domicílio" title="O cuidado de uma estética automotiva, sem você sair de casa" />
        <div className="seo-why">
          {items.map((x, k) => (
            <Reveal key={x.t} delay={k * 0.06} y={14}>
              <Glass className="benefit" strong>
                <span className="b-icon"><x.icon aria-hidden="true" /></span>
                <h3>{x.t}</h3>
                <p>{x.d}</p>
              </Glass>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function Places({ current, s }) {
  return (
    <section className="section" id="area">
      <div className="container narrow">
        <SectionHead eyebrow="Onde atendemos" title={BRAND.area} text={`Saímos do bairro ${BRAND.neighborhood}, em Venda Nova, e atendemos Belo Horizonte inteira e as cidades vizinhas, até ${s.maxKm} km. ${travelText(s)}`} />
        <ul className="seo-places">
          <li><a href="/lavagem-de-carro-a-domicilio-bh" aria-current={current === 'lavagem-de-carro-a-domicilio-bh' ? 'page' : undefined}><MapPin aria-hidden="true" />Belo Horizonte<ChevronRight aria-hidden="true" /></a></li>
          {CITY_PAGES.map((p) => (
            <li key={p.slug}><a href={`/${p.slug}`} aria-current={current === p.slug ? 'page' : undefined}><MapPin aria-hidden="true" />{p.city.name}<ChevronRight aria-hidden="true" /></a></li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Body({ page, s }) {
  if (page.kind === 'city') {
    const c = page.city
    return (
      <>
        <section className="section">
          <div className="container narrow seo-prose">
            <Reveal as="h2">Lavagem completa em {c.name}, no seu endereço</Reveal>
            <Reveal as="p">A equipe da Movacar vai até a sua casa ou o seu trabalho em {c.name} e lava o carro no local. Atendemos {c.spots}. O centro de {c.name} fica a cerca de {c.km} km de carro da nossa base, no bairro {BRAND.neighborhood}, em Venda Nova.</Reveal>
            <Reveal as="p">Você só precisa ter uma torneira e uma tomada perto do carro. O equipamento e os produtos vão com a equipe. {travelText(s)}</Reveal>
          </div>
        </section>
        <Included />
        <Prices s={s} />
        <HowTo s={s} />
      </>
    )
  }
  if (page.slug.startsWith('estetica')) {
    return (
      <>
        <section className="section">
          <div className="container narrow seo-prose">
            <Reveal as="h2">Estética automotiva no lugar onde o carro está</Reveal>
            <Reveal as="p">Estética automotiva a domicílio é o cuidado com o carro feito no seu endereço, sem levá-lo a um lava-jato. A equipe chega com o equipamento e os produtos e faz o serviço ali mesmo, na garagem, na rua ou no estacionamento do trabalho.</Reveal>
            <Reveal as="p">Hoje o serviço da Movacar é a {SERVICE.name}: lavagem por fora, com limpeza das rodas e das caixas de roda, e limpeza por dentro, com aspiração, painel, portas e vidros. Do local, usamos só a água da torneira e uma tomada perto do carro.</Reveal>
          </div>
        </section>
        <Why />
        <Included />
        <Prices s={s} />
        <HowTo s={s} />
      </>
    )
  }
  return (
    <>
      <Included withSteps />
      <Prices s={s} />
      <section className="section alt">
        <div className="container narrow seo-prose">
          <Reveal as="h2">O que você precisa ter no local</Reveal>
          <Reveal as="p">Uma torneira e uma tomada comum perto do carro. O resto vai com a equipe: lavadora, aspirador, panos de microfibra e produtos profissionais. Em garagem de prédio, confirme antes se o condomínio permite a lavagem.</Reveal>
        </div>
      </section>
      <HowTo s={s} />
    </>
  )
}

export default function SeoPage({ page }) {
  useAnchorScroll()
  const s = useStore((st) => st.settings)
  useEffect(() => { document.title = page.title }, [page.title])
  const minPrice = Math.min(...SIZES.map((z) => priceOf(s, z.id)))
  return (
    <div className="landing seo-page">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <ScrollProgress />
      <Nav base="/" />
      <main id="conteudo">
        <section className="seo-hero">
          <LiquidBackground />
          <div className="container narrow seo-hero-inner">
            <motion.nav className="crumbs" aria-label="Você está em" {...enter(0)}>
              <a href="/">Início</a><ChevronRight aria-hidden="true" />
              {page.kind === 'city' && <><a href="/lavagem-de-carro-a-domicilio-bh">Lavagem a domicílio</a><ChevronRight aria-hidden="true" /></>}
              <span aria-current="page">{page.kind === 'city' ? page.city.name : page.eyebrow}</span>
            </motion.nav>
            <motion.span className="hero-tag glass pill" {...enter(0.04)}><span className="live-dot" aria-hidden="true" /> {page.eyebrow}</motion.span>
            <motion.h1 {...enter(0.08)}>{page.h1}</motion.h1>
            <motion.p className="hero-sub" {...enter(0.14)}>{page.lead}</motion.p>
            <motion.div className="hero-ctas" {...enter(0.2)}>
              <Button size="lg" href={appHref('/agendar')} arrow>Agendar lavagem</Button>
              <Button size="lg" variant="glass-btn" icon={MessageCircle} href={wa(`Olá! Quero agendar uma lavagem com a ${BRAND.name}.`)} target="_blank" rel="noopener">WhatsApp</Button>
            </motion.div>
            <motion.ul className="hero-proof" {...enter(0.26)}>
              {[`A partir de ${money0(minPrice)}`, s.feeEnabled === false ? 'Sem taxa de deslocamento' : `Sem taxa até ${s.freeKm} km`, 'Paga depois de ver pronto'].map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}
            </motion.ul>
          </div>
        </section>
        <Body page={page} s={s} />
        <Places current={page.slug} s={s} />
        <FAQ items={pageFaq(page, s)} />
        <section className="section seo-more">
          <div className="container narrow">
            <span className="fs-h">Veja também</span>
            <div className="seo-more-links">
              {[{ slug: '', h1: 'Página inicial da Movacar' }, ...SERVICE_PAGES].filter((p) => p.slug !== page.slug).map((p) => <a key={p.slug || 'home'} href={`/${p.slug}`}>{p.h1}<ChevronRight aria-hidden="true" /></a>)}
            </div>
          </div>
        </section>
        <FinalCTA base="/" />
      </main>
      <Footer base="/" />
      <MobileBar />
    </div>
  )
}
