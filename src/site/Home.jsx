// =====================================================================
//  Página inicial enxuta (no ar desde 29/10/2026; a página completa antiga continua em Landing.jsx)
//  Papel do site: levar a pessoa ao agendamento o mais rápido possível.
//  Quem somos e o trabalho em si ficam no Instagram.
//   1. Topo: o que é, preço do carro e o botão de agendar, sem rolar.
//   2. Como funciona em 3 passos curtos.
//   3. Antes e depois: carros de clientes (fotos em public/fotos). Toque amplia.
//   3b. Quem cuida do seu carro: os 3 sócios (foto da equipe).
//   4. Preços dos 4 portes (selo "Mais agendado") + aviso do plano mensal.
//   5. Onde atendemos: BH e cidades vizinhas, com links para as páginas das cidades.
//   6. Dúvidas que travam o agendamento.
//   7. Chamada final + rodapé curto.
// =====================================================================
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, LayoutGroup } from 'motion/react'
import { Check, MapPin, Wallet, CalendarCheck, Truck, MessageCircle, ArrowRight, Repeat, ChevronDown, Camera, Sparkles, Handshake, X, Expand, Flame, Navigation, Users, ShieldCheck } from 'lucide-react'
import { BRAND, SIZES, SERVICE } from '../config'
import { useStore, referrerPublic } from '../lib/store'
import { savedRef } from '../lib/origin'
import { money0 } from '../lib/format'
import { appHref } from '../lib/hosts'
import { promoInfo } from '../lib/promo'
import { plansOf, planQuote } from '../lib/plans'
import { IS_SSR, STILL } from '../lib/ssr'
import { Button, Logo, LiquidBackground, ThemeToggle, spring } from '../components/ui'
import { FAQ, Footer, MobileBar, Reveal, PartnerSheet, useAnchorScroll } from './Landing'
import { homeFaqShort, CITIES } from './content'
import './landing.css'
import './home.css'

const wa = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`

// Porte mais agendado até agora (conferido no banco em 30/10/2026: hatch). Revise de tempos em tempos.
const POPULAR = 'P'

// Antes e depois: fotos de clientes, placas borradas. Arquivos em public/fotos (720 e 1200 px de largura).
const GALLERY = [
  { file: 'antes-depois-jetour-externo', car: 'Jetour T2', part: 'Por fora', alt: 'Jetour T2 cinza coberto de poeira antes e limpo depois da lavagem' },
  { file: 'antes-depois-jetour-interno', car: 'Jetour T2', part: 'Por dentro', alt: 'Assoalho do Jetour T2 com lixo antes e o interior limpo depois' },
  { file: 'antes-depois-crv-interno', car: 'Honda CR-V', part: 'Por dentro', alt: 'Interior do Honda CR-V com copo e sujeira no tapete antes e limpo depois' },
]
const photo = (f, w) => `/fotos/${f}-${w}.webp`
const ease = [0.22, 1, 0.36, 1]

// Preço normal e o da 1ª lavagem (quando a promoção está ligada e é menor) de cada porte
function usePrices() {
  const settings = useStore((st) => st.settings)
  const promo = promoInfo(settings)
  return SIZES.map((z) => {
    const list = settings.prices?.[z.id] ?? z.price
    const first = promo ? Math.min(promo.prices[z.id] ?? promo.price, list) : list
    return { ...z, list, first, deal: first < list }
  })
}

/* ------------------------------------------------------------------ topo fixo */
// Veio pelo QR Code de um parceiro: mostra de quem é a indicação (só no navegador, depois de abrir)
function useReferral() {
  const [ref, setRef] = useState(null)
  useEffect(() => {
    const code = savedRef()
    if (!code) return
    setRef({ code, name: '' })
    referrerPublic(code).then((r) => { if (r?.name) setRef({ code, name: r.name }) })
  }, [])
  return ref
}

function SlimNav() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on(); window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className={`h2-nav ${scrolled ? 'scrolled' : ''}`}>
      <div className="h2-nav-in">
        <a href="#top" className="h2-logo" aria-label={`${BRAND.name}, início`}><Logo size={22} /></a>
        <nav className="h2-links" aria-label="Principal">
          <a href="#antes-e-depois">Antes e depois</a>
          <a href="#precos">Preços</a>
          <a href="#duvidas">Dúvidas</a>
        </nav>
        <div className="h2-nav-cta">
          <ThemeToggle />
          <a href={appHref()} className="h2-login">Entrar</a>
          <Button size="sm" variant="aqua" href={appHref('/agendar')}>Agendar</Button>
        </div>
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ 1. topo com o agendamento */
function QuickHero() {
  const settings = useStore((st) => st.settings)
  const prices = usePrices()
  const [sel, setSel] = useState('M')
  const cur = prices.find((p) => p.id === sel)
  const anyDeal = prices.some((p) => p.deal)
  const free = settings.feeEnabled === false ? 'Sem taxa de deslocamento' : `Sem taxa até ${settings.freeKm} km`
  const referral = useReferral()
  return (
    <section className="h2-hero" id="top">
      <LiquidBackground />
      <div className="h2-hero-in">
        <div className="h2-copy">
          <motion.span className="h2-tag" initial={STILL ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
            <MapPin aria-hidden="true" /> Lavagem a domicílio em BH e região
          </motion.span>
          {referral && (
            <motion.p className="h2-ref" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
              <Handshake aria-hidden="true" /><span>Indicação {referral.name ? <>de <b>{referral.name}</b></> : 'de parceiro'}{anyDeal ? ': na 1ª lavagem você paga menos' : ''}</span>
            </motion.p>
          )}
          <motion.h1 initial={STILL ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.05 }}>
            Seu carro limpo, <span className="h2-accent">sem sair de casa.</span>
          </motion.h1>
          <motion.p className="h2-sub" initial={STILL ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.12 }}>
            Lavagem completa, por fora e por dentro, onde o carro estiver. Você agenda em 2 minutos e paga só no final.
          </motion.p>
          <ul className="h2-proof">
            {[free, 'Paga no final: Pix, cartão ou dinheiro', 'Fotos de antes e depois no app'].map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}
          </ul>
        </div>

        {/* Cartão de agendamento: escolhe o carro e vai direto para os horários */}
        <motion.div className="h2-book" initial={STILL ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.15 }}>
          <div className="h2-book-head">
            <b>Qual é o seu carro?</b>
            {anyDeal && <span className="h2-deal"><Sparkles aria-hidden="true" />Desconto na 1ª lavagem</span>}
          </div>
          <LayoutGroup id="h2-size">
            <div className="h2-sizes" role="radiogroup" aria-label="Tamanho do carro">
              {prices.map((p) => (
                <motion.button key={p.id} type="button" role="radio" aria-checked={sel === p.id} className={`h2-size ${sel === p.id ? 'sel' : ''}`} onClick={() => setSel(p.id)} whileTap={{ scale: 0.97 }} transition={spring}>
                  {sel === p.id && <motion.span layoutId="h2-size-thumb" className="h2-size-thumb" transition={spring} aria-hidden="true" />}
                  <span className="h2-size-txt">
                    <b>{p.name}</b>
                    <small>{p.models.slice(0, 3).join(', ')}…</small>
                  </span>
                  <span className="h2-size-price num">
                    {p.deal && <s>{money0(p.list)}</s>}
                    <b>{money0(p.first)}</b>
                  </span>
                </motion.button>
              ))}
            </div>
          </LayoutGroup>
          <Button size="lg" variant="aqua" block href={appHref(`/agendar?porte=${sel}`)} arrow>
            Ver horários livres
          </Button>
          <p className="h2-book-foot">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={sel} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                {cur.deal ? <>1ª lavagem por <b className="num">{money0(cur.first)}</b>, depois {money0(cur.list)}.</> : <>Lavagem completa por <b className="num">{money0(cur.list)}</b>.</>}
              </motion.span>
            </AnimatePresence>
            {' '}<a href={wa(`Olá! Quero agendar uma lavagem com a ${BRAND.name}.`)} target="_blank" rel="noopener">Prefere o WhatsApp?</a>
          </p>
        </motion.div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 2. como funciona */
function Steps() {
  const steps = [
    [CalendarCheck, 'Agende aqui', 'Escolha o dia e o horário. Leva 2 minutos.'],
    [Truck, 'A gente vai até você', 'A equipe leva o equipamento e os produtos.'],
    [Wallet, 'Pague no final', 'Depois de ver o carro pronto.'],
  ]
  return (
    <section className="h2-sec" id="como-funciona" aria-label="Como funciona">
      <div className="h2-wrap">
        <ol className="h2-steps">
          {steps.map(([I, t, d], k) => (
            <Reveal as="li" key={t} delay={k * 0.06} y={14}>
              <span className="h2-step-n num">{k + 1}</span>
              <span className="h2-step-ico"><I aria-hidden="true" /></span>
              <b>{t}</b>
              <span>{d}</span>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 3. antes e depois */
function BeforeAfter() {
  const [open, setOpen] = useState(null) // índice da foto ampliada
  return (
    <section className="h2-sec" id="antes-e-depois">
      <div className="h2-wrap">
        <Reveal className="h2-head">
          <h2>Antes e depois</h2>
          <p>Carros de clientes, lavados na garagem deles. Toque na foto para ampliar.</p>
        </Reveal>
        <ul className="h2-ba" aria-label="Fotos de antes e depois">
          {GALLERY.map((g, k) => (
            <Reveal as="li" key={g.file} delay={k * 0.06} y={14}>
              <button type="button" className="h2-ba-card" onClick={() => setOpen(k)} aria-label={`Ampliar: ${g.car}, ${g.part.toLowerCase()}`}>
                <img src={photo(g.file, 720)} srcSet={`${photo(g.file, 720)} 720w, ${photo(g.file, 1200)} 1200w`} sizes="(max-width: 760px) 86vw, 350px" width="720" height="477" loading="lazy" decoding="async" alt={g.alt} />
                <span className="h2-ba-cap"><b>{g.car}</b><small>{g.part}</small><Expand aria-hidden="true" /></span>
              </button>
            </Reveal>
          ))}
        </ul>
        <p className="h2-ba-more"><Camera aria-hidden="true" /> Mais carros no <a href={`https://instagram.com/${BRAND.instagram}`} target="_blank" rel="noopener">@{BRAND.instagram}</a></p>
      </div>
      <Lightbox index={open} onClose={() => setOpen(null)} onNav={setOpen} />
    </section>
  )
}

function Lightbox({ index, onClose, onNav }) {
  const closeRef = useRef(null)
  const g = index == null ? null : GALLERY[index]
  useEffect(() => {
    if (index == null) return
    const prev = document.activeElement
    const html = document.documentElement
    const was = html.style.overflow
    html.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onNav((index + 1) % GALLERY.length)
      if (e.key === 'ArrowLeft') onNav((index + GALLERY.length - 1) % GALLERY.length)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); html.style.overflow = was; prev?.focus?.() }
  }, [index]) // eslint-disable-line
  return (
    <AnimatePresence>
      {g && (
        <motion.div className="h2-lb" role="dialog" aria-modal="true" aria-label={`${g.car}, ${g.part.toLowerCase()}: antes e depois`} onClick={onClose}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <motion.figure onClick={(e) => e.stopPropagation()} initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.97, opacity: 0 }} transition={spring}>
            <img src={photo(g.file, 1200)} width="1200" height="795" alt={g.alt} />
            <figcaption>
              <span><b>{g.car}</b> · {g.part}</span>
              <span className="h2-lb-nav">
                {GALLERY.map((x, k) => <button key={x.file} type="button" aria-label={`Foto ${k + 1}`} aria-current={k === index} onClick={() => onNav(k)} />)}
              </span>
            </figcaption>
          </motion.figure>
          <button ref={closeRef} type="button" className="h2-lb-x" onClick={onClose} aria-label="Fechar"><X aria-hidden="true" /></button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ------------------------------------------------------------------ 3b. quem cuida do seu carro */
const TEAM = ['Eduardo', 'Pedro', 'Samuel']
function Team() {
  return (
    <section className="h2-sec" id="quem-somos">
      <div className="h2-wrap">
        <Reveal className="h2-team">
          <figure className="h2-team-photo">
            <img src={photo('equipe', 640)} srcSet={`${photo('equipe', 640)} 640w, ${photo('equipe', 1080)} 1080w`} sizes="(max-width: 760px) 92vw, 420px" width="640" height="800" loading="lazy" decoding="async" alt="Eduardo, Pedro e Samuel, os sócios da Movacar, na garagem de um cliente" />
          </figure>
          <div className="h2-team-txt">
            <span className="h2-team-tag"><Users aria-hidden="true" />Quem cuida do seu carro</span>
            <h2>Somos o {TEAM[0]}, o {TEAM[1]} e o {TEAM[2]}.</h2>
            <p>Os três sócios da Movacar vão juntos em todo atendimento. Quem fala com você no WhatsApp é quem chega na sua porta e lava o seu carro.</p>
            <blockquote>“Cuidamos do seu carro como se fosse o nosso: com calma, do jeito certo e atentos a cada detalhe.”</blockquote>
            <ul className="h2-team-list">
              <li><Check aria-hidden="true" />Os três sócios em todo atendimento</li>
              <li><Camera aria-hidden="true" />Fotos de antes e depois no app</li>
              <li><ShieldCheck aria-hidden="true" />Você só paga depois de ver o carro pronto</li>
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 5. onde atendemos */
function Areas() {
  const settings = useStore((st) => st.settings)
  return (
    <section className="h2-sec h2-areas-sec" id="onde-atendemos">
      <div className="h2-wrap">
        <Reveal className="h2-areas">
          <div className="h2-areas-txt">
            <h2>Onde atendemos</h2>
            <p>Belo Horizonte inteira e as cidades vizinhas, até {settings.maxKm} km. No agendamento você vê na hora se o seu endereço está na área e quanto fica o deslocamento.</p>
            <Button variant="ghost" icon={Navigation} href={appHref('/agendar')}>Conferir meu endereço</Button>
          </div>
          <ul className="h2-areas-list" aria-label="Cidades atendidas">
            <li><a href="/lavagem-de-carro-a-domicilio-bh"><MapPin aria-hidden="true" /><span><b>Belo Horizonte</b><small>Venda Nova, Pampulha, Norte, Centro-Sul e demais regiões</small></span><ArrowRight aria-hidden="true" className="h2-areas-go" /></a></li>
            {CITIES.map((c) => (
              <li key={c.slug}><a href={`/lavagem-de-carro-a-domicilio/${c.slug}`}><MapPin aria-hidden="true" /><span><b>{c.name}</b><small>{c.spots.charAt(0).toUpperCase() + c.spots.slice(1)}</small></span><ArrowRight aria-hidden="true" className="h2-areas-go" /></a></li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 4. preços */
function Prices() {
  const settings = useStore((st) => st.settings)
  const prices = usePrices()
  const plans = plansOf(settings)
  const [inc, setInc] = useState(IS_SSR)
  const q = plans.active ? planQuote(settings, { freq: 'quinzenal', size: 'P', km: null, newClient: false }) : null
  return (
    <section className="h2-sec" id="precos">
      <div className="h2-wrap">
        <Reveal className="h2-head">
          <h2>Preços</h2>
          <p>{SERVICE.name}, por fora e por dentro. {settings.feeEnabled === false ? 'Sem taxa de deslocamento.' : `Sem taxa nos primeiros ${settings.freeKm} km.`}</p>
        </Reveal>
        <div className="h2-prices">
          {prices.map((p, k) => (
            <Reveal key={p.id} delay={k * 0.06} y={14}>
              <a className={`h2-price ${p.id === POPULAR ? 'popular' : ''}`} href={appHref(`/agendar?porte=${p.id}`)}>
                {p.id === POPULAR && <span className="h2-popular"><Flame aria-hidden="true" />Mais agendado</span>}
                <span className="h2-price-txt"><b>{p.name}</b><small>{p.examples}</small></span>
                <span className="h2-price-val num">
                  {p.deal && <small>1ª lavagem</small>}
                  {p.deal && <s>{money0(p.list)}</s>}
                  <b>{money0(p.first)}</b>
                </span>
                <span className="h2-price-go" aria-hidden="true"><ArrowRight /></span>
              </a>
            </Reveal>
          ))}
        </div>

        <div className={`h2-inc ${inc ? 'open' : ''}`}>
          <button type="button" aria-expanded={inc} onClick={() => setInc(!inc)}>
            <span>O que está incluso <small>{SERVICE.outside.length + SERVICE.inside.length} itens</small></span>
            <motion.span animate={{ rotate: inc ? 180 : 0 }} transition={spring} className="h2-inc-ico"><ChevronDown aria-hidden="true" /></motion.span>
          </button>
          <AnimatePresence initial={false}>
            {inc && (
              <motion.div initial={IS_SSR ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} style={{ overflow: 'hidden' }}>
                <div className="h2-inc-cols">
                  <div><span>Por fora</span><ul>{SERVICE.outside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
                  <div><span>Por dentro</span><ul>{SERVICE.inside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {q && (
          <Reveal>
            <a className="plan-upsell" href={appHref('/plano?frequencia=quinzenal')}>
              <span className="pu-ico"><Repeat aria-hidden="true" /></span>
              <span className="pu-txt"><b>Lava sempre? Tem plano mensal.</b><small>A partir de <b className="num">{money0(q.price)}/mês</b> no quinzenal, com dia e horário fixos.</small></span>
              <span className="pu-go">Ver planos <ArrowRight aria-hidden="true" /></span>
            </a>
          </Reveal>
        )}
        <p className="h2-note">Carro muito sujo (barro, pelo, areia): + R$ 30, avisado antes.</p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 7. chamada final */
function FinalBook({ onPartner }) {
  return (
    <section className="h2-final" id="agendar">
      <div className="h2-wrap">
        <Reveal as="h2">Pronto para deixar o carro limpo?</Reveal>
        <Reveal as="p" delay={0.05}>Escolha o horário agora. Você só paga depois de ver o resultado.</Reveal>
        <Reveal className="h2-final-ctas" delay={0.1}>
          <Button size="lg" variant="aqua" href={appHref('/agendar')} arrow>Agendar lavagem</Button>
          <Button size="lg" variant="ghost" icon={MessageCircle} href={wa(`Olá! Quero agendar uma lavagem com a ${BRAND.name}.`)} target="_blank" rel="noopener">WhatsApp</Button>
        </Reveal>
        <Reveal as="p" className="h2-ig" delay={0.15}>
          <Camera aria-hidden="true" /> Acompanhe o dia a dia da equipe no <a href={`https://instagram.com/${BRAND.instagram}`} target="_blank" rel="noopener">@{BRAND.instagram}</a>
        </Reveal>
        <p className="h2-partner"><Handshake aria-hidden="true" /> Trabalha com estética automotiva? <button type="button" onClick={onPartner}>Seja parceiro</button></p>
      </div>
    </section>
  )
}

export default function Home() {
  useAnchorScroll()
  const [partner, setPartner] = useState(false)
  useEffect(() => { document.title = `${BRAND.name} · Lavagem de carro a domicílio em BH` }, [])
  const faqSettings = useStore((st) => st.settings)
  return (
    <div className="landing h2">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <SlimNav />
      <main id="conteudo">
        <QuickHero />
        <Steps />
        <BeforeAfter />
        <Team />
        <Prices />
        <Areas />
        <FAQ items={homeFaqShort(faqSettings)} title="Antes de agendar" />
        <FinalBook onPartner={() => setPartner(true)} />
      </main>
      <Footer />
      <PartnerSheet open={partner} onClose={() => setPartner(false)} />
      <MobileBar />
    </div>
  )
}
