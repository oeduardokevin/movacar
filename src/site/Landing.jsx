import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence, useScroll, useTransform, useReducedMotion, useInView } from 'motion/react'
import {
  Droplets, ListChecks, Camera, MapPin, ShieldCheck, Sparkles, CalendarDays, Car, Check, X, ChevronDown,
  Handshake, LocateFixed, MessageCircle, ArrowUpRight, ArrowRight, Clock3, SprayCan, BadgeCheck, AppWindow, Repeat,
} from 'lucide-react'
import { BRAND, BASE, SIZES, SERVICE, COMING_SOON } from '../config'
import { useStore, addApplication } from '../lib/store'
import { money, money0, km as fmtKm, phoneMask, digits, cepMask, PHONE_PLACEHOLDER } from '../lib/format'
import { travelFee, getPosition, lookupCEP, useAddressDistance } from '../lib/geo'
import { Button, Glass, Logo, LiquidBackground, Input, Select, Sheet, useToast, spring, softSpring, ThemeToggle } from '../components/ui'
import { appHref } from '../lib/hosts'
import { promoInfo, promoWhen, promoOff, promoOffLabel } from '../lib/promo'
import { plansOf, planQuote, planFrom, FREQ_IDS, FREQ_TEXT } from '../lib/plans'
import InstagramFeed from './InstagramFeed'
import { IS_SSR, STILL } from '../lib/ssr'
import { homeFaq, SERVICE_PAGES, CITY_PAGES } from './content'
import './landing.css'

const wa = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`
const MIN_PRICE = Math.min(...SIZES.map((s) => s.price))
const ease = [0.22, 1, 0.36, 1]

// Fotos ilustrativas do processo de lavagem (banco de imagens, uso livre via Unsplash).
// Troque pelas fotos reais dos seus atendimentos assim que tiver — veja LEIA-ME.md.
const uphoto = (id, w) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`
export const GALLERY_PHOTOS = [
  { id: 'photo-1608506375591-b90e1f955e4b', alt: 'Espuma ativa sendo aplicada na lataria de um carro', cap: 'Espuma ativa em cada detalhe' },
  { id: 'photo-1694678505383-676d78ea3b96', alt: 'Pessoa lavando um carro à mão na garagem de casa', cap: 'Na sua garagem, sem pressa' },
  { id: 'photo-1607860108855-64acf2078ed9', alt: 'Água escorrendo em um carro recém-lavado', cap: 'Enxágue final, sem manchas' },
  { id: 'photo-1565381169814-50def2eb0387', alt: 'Pessoa lavando o pneu de um carro', cap: 'Rodas e pretinho, item por item' },
  { id: 'photo-1732357624591-f2137085659b', alt: 'Pano de microfibra secando a lataria do carro', cap: 'Acabamento com microfibra' },
  { id: 'photo-1633014041037-f5446fb4ce99', alt: 'Carro coberto de espuma de sabão durante a lavagem', cap: 'Lavagem completa, por fora e por dentro' },
]

export function Reveal({ children, delay = 0, y = 24, className = '', as = 'div', ...rest }) {
  const M = motion[as]
  return (
    <M className={className} initial={IS_SSR ? false : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.7, ease, delay }} {...rest}>
      {children}
    </M>
  )
}

// Título que aparece palavra por palavra, saindo do desfoque
function WordsReveal({ text, className = '', delay = 0 }) {
  const reduce = useReducedMotion()
  const words = text.split(' ')
  return (
    <motion.span className={className} initial={STILL ? false : 'h'} animate="s" transition={{ staggerChildren: 0.06, delayChildren: delay }}>
      {words.map((w, i) => (
        <motion.span key={i} style={{ display: 'inline-block', whiteSpace: 'pre' }}
          variants={{ h: reduce ? { opacity: 0 } : { opacity: 0, y: '0.35em', filter: 'blur(10px)' }, s: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease } } }}>
          {w}{i < words.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </motion.span>
  )
}

export function SectionHead({ eyebrow, title, text, center }) {
  return (
    <div className={`section-head ${center ? 'center' : ''}`}>
      <Reveal as="span" className="eyebrow">{eyebrow}</Reveal>
      <Reveal as="h2" delay={0.05}>{title}</Reveal>
      {text && <Reveal as="p" delay={0.1}>{text}</Reveal>}
    </div>
  )
}

/* ------------------------------------------------------------------ NAV */
const ALL_LINKS = [['beneficios', 'Por que Movacar'], ['como-funciona', 'Como funciona'], ['produtos', 'Produtos'], ['precos', 'Preços'], ['planos', 'Planos'], ['area', 'Área']]
// Planos mensais: menor preço do plano mais barato (quinzenal), para chamadas como "a partir de R$ 125/mês"
export const planMin = (settings) => planFrom(settings, 'quinzenal')

function MenuIcon({ open }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <motion.path stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" initial={false} animate={{ d: open ? 'M6 6L18 18' : 'M4 8L20 8' }} transition={spring} />
      <motion.path stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" initial={false} animate={{ d: open ? 'M6 18L18 6' : 'M4 16L20 16' }} transition={spring} />
    </svg>
  )
}

export function Nav({ base = '' }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(null)
  const [scrolled, setScrolled] = useState(false)
  const plansOn = useStore((st) => plansOf(st.settings).active)
  const LINKS = plansOn ? ALL_LINKS : ALL_LINKS.filter(([id]) => id !== 'planos')
  const { scrollY } = useScroll()
  useEffect(() => scrollY.on('change', (v) => setScrolled(v > 24)), [scrollY])
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open])
  return (
    <>
      <AnimatePresence>
        {open && <motion.div className="menu-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={() => setOpen(false)} />}
      </AnimatePresence>
      <header className={`nav-wrap ${scrolled ? 'scrolled' : ''} ${open ? 'menu-open' : ''}`}>
        <Glass as="nav" className="nav" strong pill aria-label="Principal">
          <a href={base ? '/' : '#top'} className="nav-logo" aria-label={`${BRAND.name}, início`} onClick={() => setOpen(false)}><Logo size={22} /></a>
          <ul className="nav-links" onMouseLeave={() => setActive(null)}>
            {LINKS.map(([id, label]) => (
              <li key={id}>
                <a href={`${base}#${id}`} onMouseEnter={() => setActive(id)} onFocus={() => setActive(id)}>
                  {active === id && <motion.span layoutId="nav-lens" className="nav-lens" transition={spring} />}
                  <span>{label}</span>
                  {id === 'planos' && <span className="nav-new">novo</span>}
                </a>
              </li>
            ))}
          </ul>
          <div className="nav-cta">
            <ThemeToggle />
            <Link to="/app" className="nav-login">Entrar</Link>
            <Button size="sm" variant="aqua" href={appHref('/agendar')} className="nav-book">Agendar</Button>
            <button type="button" className="nav-menu" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls="menu-mobile" onClick={() => setOpen(!open)}>
              <MenuIcon open={open} />
            </button>
          </div>
        </Glass>
        <AnimatePresence>
          {open && (
            <motion.div id="menu-mobile" className="menu-panel glass strong"
              initial={{ opacity: 0, y: -16, scale: 0.96, clipPath: 'inset(0% 0% 100% 0% round 28px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, clipPath: 'inset(0% 0% 0% 0% round 28px)' }}
              exit={{ opacity: 0, y: -10, scale: 0.98, clipPath: 'inset(0% 0% 100% 0% round 28px)', transition: { duration: 0.25, ease } }}
              transition={{ duration: 0.45, ease }}>
              <motion.ul initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } } }}>
                {LINKS.map(([id, label], k) => (
                  <motion.li key={id} variants={{ h: { opacity: 0, y: 14 }, s: { opacity: 1, y: 0, transition: { duration: 0.4, ease } } }}>
                    <a href={`${base}#${id}`} onClick={() => setOpen(false)}><span className="mi-n num">0{k + 1}</span><span className="grow">{label}</span><ArrowRight aria-hidden="true" /></a>
                  </motion.li>
                ))}
                <motion.li variants={{ h: { opacity: 0, y: 14 }, s: { opacity: 1, y: 0, transition: { duration: 0.4, ease } } }} className="menu-actions">
                  <Button variant="ghost" href={appHref()} block>Entrar</Button>
                  <Button variant="aqua" href={appHref('/agendar')} block arrow>Agendar lavagem</Button>
                </motion.li>
              </motion.ul>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </>
  )
}

/* ------------------------------------------------------------------ HERO */
const PHONE_STEPS = ['porte', 'horario', 'ok', 'live']
function HeroPhone() {
  const [i, setI] = useState(0)
  const reduce = useReducedMotion()
  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => setI((v) => (v + 1) % PHONE_STEPS.length), 2800)
    return () => clearInterval(t)
  }, [reduce])
  const step = PHONE_STEPS[i]
  return (
    <div className="phone-stage" aria-hidden="true">
      <motion.div className="phone" initial={STILL ? false : { y: 40, rotate: -3, opacity: 0 }} animate={{ y: 0, rotate: -2, opacity: 1 }} transition={{ duration: 1, ease, delay: 0.3 }}>
        <div className="phone-notch" />
        <div className="phone-screen">
          <div className="ps-top">
            <span style={{ color: '#0b1b24' }}><Logo size={16} withText={false} /></span>
            <div className="ps-steps">{PHONE_STEPS.slice(0, 3).map((s, k) => <span key={s} className={k <= Math.min(i, 2) ? 'on' : ''} />)}</div>
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={step} className="ps-body" initial={STILL && i === 0 ? false : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.35, ease }}>
              {step === 'porte' && (
                <>
                  <p className="ps-title">Qual o porte do seu carro?</p>
                  {SIZES.map((s, k) => (
                    <div key={s.id} className={`ps-opt ${k === 1 ? 'sel' : ''}`}>
                      <Car /><div><b>{s.name}</b><small>{s.desc}</small></div><em>{money0(s.price)}</em>
                    </div>
                  ))}
                </>
              )}
              {step === 'horario' && (
                <>
                  <p className="ps-title">Sexta, 10 de outubro</p>
                  <div className="ps-days">{['qui 9', 'sex 10', 'sáb 11', 'seg 13'].map((d, k) => <span key={d} className={k === 1 ? 'sel' : ''}>{d}</span>)}</div>
                  <div className="ps-slots">{['08:00', '08:30', '09:00', '10:00', '10:30', '13:30', '14:00', '15:30', '16:00'].map((h, k) => <span key={h} className={k === 3 ? 'sel' : ''}>{h}</span>)}</div>
                  <div className="ps-note"><MapPin /> 3,2 km · sem taxa</div>
                </>
              )}
              {step === 'ok' && (
                <div className="ps-ok">
                  <motion.div className="ps-check" initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 14 }}><Check /></motion.div>
                  <p className="ps-title">Agendado!</p>
                  <small>Lavagem Completa · {SIZES[1].name}</small>
                  <div className="ps-sum"><span>Sex, 10/10 · 10:00</span><b>{money0(SIZES[1].price)}</b></div>
                  <small className="ps-muted">Você paga depois de ver o carro pronto.</small>
                </div>
              )}
              {step === 'live' && (
                <div className="ps-live">
                  <span className="pill warn live"><span className="dot" />Lavando agora</span>
                  <p className="ps-title">Etapa 6 de 10</p>
                  <small>Vidros por fora e por dentro</small>
                  <div className="ps-bar"><motion.i initial={{ width: '40%' }} animate={{ width: '62%' }} transition={{ duration: 2.2 }} /></div>
                  <div className="ps-team"><span className="avatar">MV</span><div><b>Sua equipe</b><small>Chegou às 10:02</small></div></div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
      <motion.div className="float-card glass strong fc-1" initial={STILL ? false : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0, y: [0, -8, 0] }} transition={{ opacity: { delay: 0.9 }, x: { ...softSpring, delay: 0.9 }, y: { duration: 5, repeat: Infinity, ease: 'easeInOut' } }}>
        <span className="fc-icon aqua"><MapPin /></span>
        <div><b>Na sua porta</b><small>Em casa ou no trabalho</small></div>
      </motion.div>
      <motion.div className="float-card glass strong fc-2" initial={STILL ? false : { opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0, y: [0, 8, 0] }} transition={{ opacity: { delay: 1.1 }, x: { ...softSpring, delay: 1.1 }, y: { duration: 6, repeat: Infinity, ease: 'easeInOut' } }}>
        <span className="fc-icon sun"><Camera /></span>
        <div><b>Antes e depois</b><small>Fotos no seu app</small></div>
      </motion.div>
    </div>
  )
}

function Hero() {
  const heroSettings = useStore((st) => st.settings)
  const promo = promoInfo(heroSettings)
  const off = promoOff(promo, heroSettings.prices)
  const { scrollY } = useScroll()
  const [wide, setWide] = useState(() => window.innerWidth > 980)
  useEffect(() => { const r = () => setWide(window.innerWidth > 980); window.addEventListener('resize', r); return () => window.removeEventListener('resize', r) }, [])
  const y = useTransform(scrollY, [0, 700], wide ? [0, 90] : [0, 0])
  return (
    <section className="hero" id="top">
      <LiquidBackground />
      <div className="hero-inner">
        <div className="hero-copy">
          <motion.span className="hero-tag glass pill" initial={STILL ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
            <span className="live-dot" aria-hidden="true" /> Estética automotiva a domicílio em BH
          </motion.span>
          {off && (
            <motion.a className="hero-promo" href={appHref('/agendar')} initial={STILL ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.08 }}>
              <Sparkles aria-hidden="true" /><span><b>{promoOffLabel(off, money0)}</b> na primeira lavagem{promoWhen(promo) && ` · ${promoWhen(promo)}`}</span><ArrowRight aria-hidden="true" />
            </motion.a>
          )}
          <h1 aria-label="Seu carro limpo. Sem sair de casa.">
            <WordsReveal text="Seu carro limpo." className="h1-line" delay={0.1} />
            <WordsReveal text="Sem sair de casa." className="h1-line h1-accent" delay={0.35} />
          </h1>
          <motion.p className="hero-sub" initial={STILL ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.6 }}>
            Lavagem completa do carro, por fora e por dentro, na sua casa ou no trabalho. É só ter uma torneira e uma tomada por perto.
          </motion.p>
          <motion.div className="hero-ctas" initial={STILL ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.72 }}>
            <Button size="lg" href={appHref('/agendar')} magnetic arrow>Agendar lavagem</Button>
            <Button size="lg" variant="glass-btn" href="#precos">Ver preços</Button>
          </motion.div>
          {plansOf(heroSettings).active && (
            <motion.a className="hero-plan" href="#planos" initial={STILL ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.8 }}>
              <span className="hp-ico"><Repeat aria-hidden="true" /></span>
              <span className="hp-txt"><b>Novo: plano mensal</b><small>Lavagem a cada 15 dias ou toda semana, com horário fixo, a partir de <b className="num">{money0(planMin(heroSettings))}/mês</b></small></span>
              <ArrowRight aria-hidden="true" className="hp-go" />
            </motion.a>
          )}
          <motion.ul className="hero-proof" initial={STILL ? false : 'h'} animate="s" variants={{ s: { transition: { staggerChildren: 0.08, delayChildren: 0.9 } } }}>
            {[`A partir de ${money0(MIN_PRICE)}`, heroSettings.feeEnabled === false ? 'Sem taxa de deslocamento' : `Sem taxa até ${heroSettings.freeKm} km`, 'Paga na entrega'].map((t) => (
              <motion.li key={t} variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }}><Check aria-hidden="true" />{t}</motion.li>
            ))}
          </motion.ul>
        </div>
        <motion.div className="hero-visual" style={{ y }}>
          <div className="hero-photo" aria-hidden="true" style={{ backgroundImage: `url(${uphoto(GALLERY_PHOTOS[1].id, 900)})` }} />
          <HeroPhone />
        </motion.div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ BENEFÍCIOS */
// Compara o tempo que o CLIENTE gasta (não o tempo da lavagem):
// no lava-jato ele perde ~110 min; aqui gasta 2 min para agendar e fica livre enquanto lavamos.
function TimeBars() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  return (
    <div className="tbars" ref={ref}>
      <span className="tb-cap">Tempo que você gasta</span>
      <div className="tbar">
        <span>No lava-jato</span>
        <div className="tb-track"><motion.i className="conv" initial={{ scaleX: 0 }} animate={inView ? { scaleX: 1 } : {}} transition={{ duration: 1.2, ease }} /></div>
        <b className="num">~110 min</b>
      </div>
      <div className="tbar">
        <span>Com a {BRAND.name}</span>
        <div className="tb-track">
          <motion.i className="free" initial={{ scaleX: 0 }} animate={inView ? { scaleX: 1 } : {}} transition={{ duration: 0.9, ease, delay: 0.7 }} />
          <motion.i className="ours" initial={{ scaleX: 0 }} animate={inView ? { scaleX: 1 } : {}} transition={{ duration: 0.6, ease, delay: 0.5 }} />
        </div>
        <b className="num">2 min</b>
      </div>
      <p className="tb-note"><span><i className="k-ours" aria-hidden="true" />2 min para agendar</span><span><i className="k-free" aria-hidden="true" />A lavagem acontece enquanto você segue o seu dia</span></p>
    </div>
  )
}

function KitChips() {
  return (
    <div className="kit-chips">
      {[[SprayCan, 'Equipamento nosso'], [Sparkles, 'Produtos profissionais'], [Camera, 'Fotos no app']].map(([I, t], k) => (
        <Reveal key={t} delay={0.15 + k * 0.08} y={10} className="kit-chip"><I aria-hidden="true" />{t}</Reveal>
      ))}
    </div>
  )
}

function MiniChecklist() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const items = ['Rodas e pretinho', 'Lavagem de 2 baldes', 'Vidros e aspiração', 'Fotos no app']
  return (
    <ul className="mini-check" ref={ref}>
      {items.map((t, k) => (
        <li key={t}>
          <motion.span className="mc-box" initial={{ scale: 0.6, opacity: 0.3 }} animate={inView ? { scale: 1, opacity: 1 } : {}} transition={{ ...spring, delay: 0.2 + k * 0.18 }}>
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><motion.path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={inView ? { pathLength: 1 } : {}} transition={{ duration: 0.35, delay: 0.3 + k * 0.18 }} /></svg>
          </motion.span>
          {t}
        </li>
      ))}
    </ul>
  )
}

function Benefits() {
  const cards = [
    { icon: Clock3, title: 'Você não sai de casa', text: 'Ida, fila e volta do lava-jato tomam quase 2 horas do seu dia. Aqui você agenda em 2 minutos e segue a vida enquanto a gente lava.', extra: <TimeBars /> },
    { icon: MapPin, title: 'Levamos tudo até você', text: 'A equipe chega com o equipamento e os produtos. Do local, usamos só a água da torneira e uma tomada perto do carro.', extra: <KitChips />, hl: true },
    { icon: ShieldCheck, title: 'O mesmo padrão, sempre', text: 'Checklist de 10 etapas em todo carro, com fotos de antes e depois.', extra: <MiniChecklist /> },
  ]
  return (
    <section className="section" id="beneficios">
      <div className="container">
        <SectionHead eyebrow="Por que Movacar" title="Menos tempo perdido. Mais cuidado com o seu carro." />
        <div className="benefits">
          {cards.map((c, k) => (
            <Reveal key={c.title} delay={k * 0.08} className="benefit-wrap">
              <Glass className={`benefit ${c.hl ? 'hl' : ''}`} strong>
                <span className="b-icon"><c.icon aria-hidden="true" /></span>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
                <div className="b-extra">{c.extra}</div>
              </Glass>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ PRODUTOS */
const PRODUCTS = [
  { icon: Droplets, name: 'V-Floc', use: 'Shampoo neutro concentrado', text: 'Shampoo neutro, o da lavagem do dia a dia. Limpa sem agredir a pintura.' },
  { icon: SprayCan, name: 'Sintra Fast', use: 'Limpador bactericida do interior', text: 'Limpa e higieniza painel, portas e bancos por dentro do carro.' },
  { icon: Sparkles, name: 'Restaurax', use: 'Restaurador de plásticos', text: 'Restaura e dá acabamento aos plásticos do carro.' },
  { icon: AppWindow, name: 'Glazy', use: 'Limpa-vidros', text: 'Para vidros limpos, por fora e por dentro.' },
  { icon: Car, name: 'Revox', use: 'Pretinho para pneus', text: 'Selante que deixa os pneus com acabamento escuro no fim da lavagem.' },
]

function Products() {
  return (
    <section className="section" id="produtos">
      <div className="container">
        <SectionHead eyebrow="Produtos" title="Produtos profissionais. A maior parte, Vonixx." text="Nada de produto genérico no seu carro. Usamos linha profissional de estética automotiva, e a maioria dos nossos produtos é da Vonixx." />
        <div className="products">
          {PRODUCTS.map((p, k) => (
            <Reveal key={p.name} delay={k * 0.06} y={18} className="product-wrap">
              <Glass className="product" strong>
                <span className="b-icon"><p.icon aria-hidden="true" /></span>
                <small>{p.use}</small>
                <h3>{p.name}</h3>
                <p>{p.text}</p>
              </Glass>
            </Reveal>
          ))}
          <Reveal delay={0.35} y={18} className="product-wrap">
            <div className="product product-note">
              <BadgeCheck aria-hidden="true" />
              <p>O mesmo padrão em todo carro, com produto de qualidade e o cuidado de quem faz com capricho.</p>
            </div>
          </Reveal>
        </div>
        <p className="fineprint">Vonixx e os nomes dos produtos são marcas de seus respectivos proprietários. A Movacar é uma empresa independente e usa os produtos na sua lavagem.</p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ COMO FUNCIONA */
function HowItWorks() {
  const ref = useRef(null)
  const howSettings = useStore((st) => st.settings)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 80%', 'end 60%'] })
  const steps = [
    { icon: Car, t: 'Escolha o carro', d: 'Hatch pequeno ou outro veículo: o preço aparece na hora.' },
    { icon: MapPin, t: 'Informe o endereço', d: howSettings.feeEnabled === false ? 'Sem taxa de deslocamento.' : `Até ${howSettings.freeKm} km, sem taxa.` },
    { icon: CalendarDays, t: 'Marque o horário', d: 'Só horários livres.' },
    { icon: Sparkles, t: 'Receba pronto', d: 'Com foto de antes e depois no app.' },
  ]
  return (
    <section className="section alt" id="como-funciona">
      <div className="container">
        <SectionHead eyebrow="Como funciona" title="Agendar leva 2 minutos." center />
        <div className="steps" ref={ref}>
          <div className="steps-line" aria-hidden="true"><motion.i className="sl-h" style={{ scaleX: scrollYProgress }} /><motion.i className="sl-v" style={{ scaleY: scrollYProgress }} /></div>
          {steps.map((s, k) => (
            <Reveal key={s.t} delay={k * 0.1} className="step">
              <span className="step-dot"><s.icon aria-hidden="true" /></span>
              <div className="step-text">
                <span className="step-n num">Passo {k + 1}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal className="center-cta"><Button size="lg" variant="aqua" href={appHref('/agendar')} arrow>Começar agora</Button></Reveal>
      </div>
    </section>
  )
}

// Tela estreita (celular): acompanha o tamanho da janela
function useNarrow(max = 760) {
  const q = `(max-width: ${max}px)`
  const [on, setOn] = useState(() => !IS_SSR && typeof window !== 'undefined' && window.matchMedia?.(q).matches)
  useEffect(() => {
    const m = window.matchMedia?.(q)
    if (!m) return
    const f = () => setOn(m.matches)
    f(); m.addEventListener?.('change', f)
    return () => m.removeEventListener?.('change', f)
  }, [q])
  return on
}

/* ------------------------------------------------------------------ PREÇOS */
function Pricing() {
  const prices = useStore((s) => s.settings.prices)
  const settings = useStore((s) => s.settings)
  const promo = promoInfo(settings)
  const off = promoOff(promo, prices)
  const [sel, setSel] = useState('M')
  const [showSteps, setShowSteps] = useState(IS_SSR)
  const size = SIZES.find((s) => s.id === sel)
  // Preço normal e, com a promoção da 1ª lavagem, o preço promocional da categoria (só quando é menor)
  const list = prices[sel] ?? size.price
  const first = promo ? Math.min(promo.prices[sel] ?? promo.price, list) : list
  const hasDeal = first < list
  // No celular, o que está incluso fica recolhido num seletor (no computador fica sempre aberto)
  const narrow = useNarrow()
  const [incOpen, setIncOpen] = useState(false)
  const incCount = SERVICE.outside.length + SERVICE.inside.length
  const incLists = (
    <>
      <div><span className="inc-h">Por fora</span><ul className="includes">{SERVICE.outside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
      <div><span className="inc-h">Por dentro</span><ul className="includes">{SERVICE.inside.map((t) => <li key={t}><Check aria-hidden="true" />{t}</li>)}</ul></div>
    </>
  )
  return (
    <section className="section" id="precos">
      <div className="container narrow">
        <SectionHead eyebrow="Preços" title="Três preços, sem surpresa." text={`${SERVICE.name}, por fora e por dentro. Hatch pequeno, ${money0(prices.P ?? SIZES[0].price)}; sedã e SUV, ${money0(prices.M ?? SIZES[1].price)}; vans, picapes e SUVs grandes, ${money0(prices.G ?? SIZES[2].price)}.`} center />
        {off && (
          <Reveal className="promo-note-wrap">
            <a className="promo-note" href={appHref('/agendar')}>
              <Sparkles aria-hidden="true" />
              <span><b>{promoOffLabel(off, money0)}</b> na sua primeira lavagem na {BRAND.name}</span>
              {promoWhen(promo) ? <small>lavagens {promoWhen(promo)}</small> : <small>em qualquer tamanho de carro</small>}
            </a>
          </Reveal>
        )}
        <Reveal>
          <Glass className="price-card" strong>
            <div className="size-picker" role="radiogroup" aria-label="Porte do carro">
              {SIZES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={sel === s.id} className={`size-opt ${sel === s.id ? 'sel' : ''}`} onClick={() => setSel(s.id)}>
                  {sel === s.id && <motion.span layoutId="size-lens" className="size-lens" transition={spring} />}
                  <span className="so-name">{s.name}</span>
                  <span className="so-desc">{s.desc}</span>
                </button>
              ))}
            </div>
            <div className="price-main">
              <div className="price-left">
                {hasDeal && <span className="price-flag"><Sparkles aria-hidden="true" />1ª lavagem</span>}
                <div className={`price-big-wrap ${hasDeal ? 'deal' : ''}`}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div key={sel} className="price-row" initial={{ y: 30, opacity: 0, filter: 'blur(6px)' }} animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }} exit={{ y: -30, opacity: 0, filter: 'blur(6px)' }} transition={{ duration: 0.45, ease }}>
                      {hasDeal && (
                        <s className="price-was num" aria-label={`De ${money0(list)}`}>
                          {money0(list)}
                          <motion.i className="price-strike" aria-hidden="true" initial={STILL ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.4, ease, delay: 0.25 }} />
                        </s>
                      )}
                      <strong className="price-big num" aria-label={hasDeal ? `por ${money0(first)} na primeira lavagem` : undefined}>{money0(first)}</strong>
                    </motion.div>
                  </AnimatePresence>
                </div>
                {hasDeal && <span className="price-then">Na sua primeira lavagem. Depois, <b className="num">{money0(list)}</b> por lavagem.</span>}
                <span className="price-ex">Ex.: {size.examples}</span>
              </div>
              {narrow && !IS_SSR ? (
                <div className={`inc-select ${incOpen ? 'open' : ''}`}>
                  <button type="button" className="inc-trigger" aria-expanded={incOpen} aria-controls="inc-panel" onClick={() => setIncOpen(!incOpen)}>
                    <span className="inc-ico"><ListChecks aria-hidden="true" /></span>
                    <span className="inc-txt"><b>O que está incluso</b><small>{SERVICE.outside.length} por fora · {SERVICE.inside.length} por dentro</small></span>
                    <motion.span className="inc-chev" animate={{ rotate: incOpen ? 180 : 0 }} transition={spring}><ChevronDown aria-hidden="true" /></motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {incOpen && (
                      <motion.div id="inc-panel" key="inc" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.32, ease }} style={{ overflow: 'hidden' }}>
                        <div className="includes-wrap inc-panel" aria-label={`O que está incluso: ${incCount} itens`}>{incLists}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <div className="includes-wrap" aria-label="O que está incluso">{incLists}</div>
              )}
            </div>
            <div className="price-foot">
              <button type="button" className="link-toggle" aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)}>
                Ver as {SERVICE.steps.length} etapas <motion.span animate={{ rotate: showSteps ? 180 : 0 }} transition={spring} style={{ display: 'inline-flex' }}><ChevronDown aria-hidden="true" /></motion.span>
              </button>
              <Button variant="aqua" href={appHref(`/agendar?porte=${sel}`)} arrow>Agendar por {money0(first)}</Button>
            </div>
            <AnimatePresence initial={false}>
              {showSteps && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }} style={{ overflow: 'hidden' }}>
                  <ol className="all-steps">
                    {SERVICE.steps.map((s, k) => <li key={s}><span className="num">{String(k + 1).padStart(2, '0')}</span>{s}</li>)}
                  </ol>
                </motion.div>
              )}
            </AnimatePresence>
          </Glass>
        </Reveal>
        {plansOf(settings).active && (() => {
          const q = planQuote(settings, { freq: 'quinzenal', size: sel, km: null, newClient: false })
          return (
            <Reveal>
              <a className="plan-upsell" href="#planos">
                <span className="pu-ico"><Repeat aria-hidden="true" /></span>
                <span className="pu-txt"><b>Lava sempre? No plano mensal sai mais barato.</b><small>{size.name}: <b className="num">{money0(q.perWash)}</b> por lavagem no quinzenal ({money0(q.price)}/mês), com dia e horário fixos.</small></span>
                <span className="pu-go">Ver planos <ArrowRight aria-hidden="true" /></span>
              </a>
            </Reveal>
          )
        })()}
        <p className="price-note">Carro muito sujo (barro, pelo, areia): + R$ 30, avisado antes. Em breve: {COMING_SOON.map((c) => c.name.toLowerCase()).join(', ')}.</p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ PLANOS MENSAIS */
function MonthlyPlans() {
  const settings = useStore((s) => s.settings)
  const plans = plansOf(settings)
  const [sel, setSel] = useState('M')
  if (!plans.active) return null
  return (
    <section className="section alt" id="planos">
      <div className="container narrow">
        <SectionHead eyebrow="Planos mensais" title="Carro sempre limpo, sem pensar nisso." text="Horário fixo, a equipe vai até você e a cobrança é automática todo mês. Mais barato que lavar avulso. Cancele quando quiser." center />
        <Reveal>
          <div className="size-picker plan-size" role="radiogroup" aria-label="Porte do carro">
            {SIZES.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={sel === x.id} className={`size-opt ${sel === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}>
                {sel === x.id && <motion.span layoutId="plan-size-lens" className="size-lens" transition={spring} />}
                <span className="so-name">{x.name}</span>
              </button>
            ))}
          </div>
        </Reveal>
        <div className="plan-grid">
          {FREQ_IDS.map((f, k) => {
            const q = planQuote(settings, { freq: f, size: sel, km: null, newClient: false })
            return (
              <Reveal key={f} delay={k * 0.08}>
                <Glass className={`plan-card ${f === 'quinzenal' ? 'hl' : ''}`} strong>
                  {f === 'quinzenal' && <span className="plan-flag">Mais escolhido</span>}
                  <span className="plan-name">{q.label}</span>
                  <span className="plan-every">{FREQ_TEXT[f].every} · {q.visits} lavagens por mês</span>
                  <div className="plan-price">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.b key={sel + f} className="num" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} transition={{ duration: 0.35, ease }}>{money0(q.price)}</motion.b>
                    </AnimatePresence>
                    <small>/mês</small>
                  </div>
                  <span className="plan-was num"><s>{money0(q.listMonthly)}</s> avulso · <em>economize {money0(q.saving)} ({q.savingPct}%)</em></span>
                  <ul className="includes">
                    <li><Check aria-hidden="true" />{q.visits} lavagens completas, por fora e por dentro</li>
                    <li><Check aria-hidden="true" />Dia e horário fixos, reservados para você</li>
                    <li><Check aria-hidden="true" />Cobrança automática no cartão</li>
                    <li><Check aria-hidden="true" />Cancele quando quiser, sem multa</li>
                  </ul>
                  <Button variant={f === 'quinzenal' ? 'aqua' : ''} href={appHref(`/plano?frequencia=${f}&porte=${sel}`)} arrow block>Assinar o {q.label.toLowerCase()}</Button>
                </Glass>
              </Reveal>
            )
          })}
        </div>
        <p className="price-note">Deslocamento à parte, calculado pelo endereço onde o carro fica: até {settings.freeKm} km é grátis. Plano até {plans.maxKm} km da nossa base.</p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ GALERIA */
function Gallery() {
  return (
    <section className="section alt" id="galeria">
      <div className="container">
        <SectionHead eyebrow="Como fica" title="O capricho que buscamos em cada carro." text="Fotos ilustrativas do processo — em breve, trocamos por fotos dos seus atendimentos." />
        <div className="gallery-grid">
          {GALLERY_PHOTOS.map((p, k) => (
            <Reveal key={p.id} delay={k * 0.06} y={20} className="gallery-item">
              <img src={uphoto(p.id, 640)} srcSet={`${uphoto(p.id, 420)} 420w, ${uphoto(p.id, 640)} 640w, ${uphoto(p.id, 900)} 900w`} sizes="(max-width: 720px) 45vw, 300px" alt={p.alt} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
              <span className="gallery-cap">{p.cap}</span>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ COMPARATIVO */
function Compare() {
  const priceM = useStore((s) => s.settings.prices?.M) ?? SIZES[1].price
  const rows = [
    ['Onde', 'Você leva o carro', 'Na sua porta'],
    ['Tempo que você gasta', 'Cerca de 2 horas entre ida, fila e volta', '2 minutos para agendar'],
    ['Durante a lavagem', 'Você espera no local', 'Você segue o seu dia e acompanha cada etapa pelo app'],
    ['Horário', 'Fila', 'Marcado pelo app'],
    ['Padrão', 'Varia com o movimento', 'Checklist de 10 etapas'],
    ['Fotos antes e depois', 'Não', 'Guardadas no seu app, a cada lavagem'],
    ['Preço (sedã ou SUV)', 'R$ 100 a 170 na lavagem geral', `${money0(priceM)}, na sua porta`],
  ]
  return (
    <section className="section alt">
      <div className="container narrow">
        <SectionHead eyebrow="Comparativo" title="Movacar ou lava-jato?" center />
        <div className="cmp" role="table" aria-label="Comparação entre lava-jato comum e Movacar">
          <div className="cmp-head" role="row">
            <span role="columnheader" className="cmp-label-h"><span className="sr-only">Critério</span></span>
            <span role="columnheader" className="cmp-col them">Lava-jato comum</span>
            <span role="columnheader" className="cmp-col us"><Logo size={14} /></span>
          </div>
          {rows.map(([label, them, us], k) => (
            <Reveal key={label} delay={k * 0.05} y={12} className="cmp-row" role="row">
              <span role="rowheader" className="cmp-label">{label}</span>
              <span role="cell" className="cmp-cell them"><X aria-hidden="true" /><span>{them}</span></span>
              <span role="cell" className="cmp-cell us"><Check aria-hidden="true" /><span>{us}</span></span>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ ÁREA */
const MAP = { W: 520, H: 520, cx: 260, cy: 262, R: 232 }
// Escala radial com raiz quadrada: espalha os bairros perto da base e mantém tudo dentro do mapa.
function project(p, settings, kmReal) {
  const dx = (p.lng - BASE.lng) * Math.cos((BASE.lat * Math.PI) / 180) * 111.32
  const dy = -(p.lat - BASE.lat) * 110.57
  const d = Math.hypot(dx, dy)
  if (d < 0.01) return [MAP.cx, MAP.cy]
  const road = Math.min(kmReal ?? d * settings.roadFactor, settings.maxKm * 1.04)
  const r = MAP.R * Math.sqrt(road / settings.maxKm)
  return [MAP.cx + (dx / d) * r, MAP.cy + (dy / d) * r]
}
const ringR = (km, settings) => MAP.R * Math.sqrt(km / settings.maxKm)

function AreaMap({ target, km }) {
  const settings = useStore((s) => s.settings)
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.3 })
  const { cx, cy } = MAP
  const ring = (k) => ringR(k, settings)
  const R = ring(settings.maxKm)
  const mid = Math.round(((settings.freeKm + settings.maxKm) / 2) / 5) * 5
  const rings = [{ km: settings.maxKm, label: `até ${settings.maxKm} km` }, { km: mid, label: `${mid} km` }, { km: settings.freeKm, label: `${settings.freeKm} km grátis`, free: true }]
  const [tx, ty] = target ? project(target, settings, km) : [cx, cy]
  const mx = (cx + tx) / 2 - (ty - cy) * 0.2
  const my = (cy + ty) / 2 + (tx - cx) * 0.2
  const route = `M${cx},${cy} Q${mx.toFixed(1)},${my.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`
  return (
    <svg ref={ref} viewBox={`0 0 ${MAP.W} ${MAP.H}`} className="area-map" role="img" aria-label={`Área atendida: ${BRAND.area}`}>
      <defs>
        <radialGradient id="mz-free"><stop offset="0" stopColor="var(--aqua)" stopOpacity=".38" /><stop offset="1" stopColor="var(--aqua)" stopOpacity=".1" /></radialGradient>
        <linearGradient id="mz-sweep" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="var(--aqua)" stopOpacity="0" /><stop offset="1" stopColor="var(--aqua)" stopOpacity=".14" /></linearGradient>
        <pattern id="mz-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill="var(--line-2)" /></pattern>
        <clipPath id="mz-clip"><circle cx={cx} cy={cy} r={R} /></clipPath>
      </defs>
      <rect width={MAP.W} height={MAP.H} fill="url(#mz-dots)" opacity=".6" />
      <g clipPath="url(#mz-clip)">
        <g className="sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <path d={`M${cx},${cy} L${cx + R},${cy} A${R},${R} 0 0 0 ${(cx + R * Math.cos(-0.8)).toFixed(1)},${(cy + R * Math.sin(-0.8)).toFixed(1)} Z`} fill="url(#mz-sweep)" />
        </g>
      </g>
      {rings.map((r, k) => (
        <motion.g key={r.km} initial={{ opacity: 0, scale: 0.5 }} animate={inView ? { opacity: 1, scale: 1 } : {}} transition={{ duration: 1, ease, delay: 0.1 + (2 - k) * 0.12 }} style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <circle cx={cx} cy={cy} r={ring(r.km)} fill={r.free ? 'url(#mz-free)' : 'none'} stroke={r.free ? 'var(--aqua)' : 'var(--line-2)'} strokeWidth={r.free ? 1.6 : 1.2} strokeDasharray={r.free ? undefined : '3 6'} />
        </motion.g>
      ))}
      {target && (
        <g key={route}>
          <motion.path d={route} fill="none" stroke="var(--aqua-deep)" strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease }} />
          <circle r="5" fill="var(--sun)" stroke="var(--surface)" strokeWidth="2">
            <animateMotion dur="2.4s" repeatCount="indefinite" path={route} />
          </circle>
          <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring, delay: 0.7 }} style={{ transformOrigin: `${tx}px ${ty}px` }}>
            <circle cx={tx} cy={ty} r="8" fill="var(--sun)" stroke="var(--surface)" strokeWidth="2.5" />
            <text x={tx} y={ty - 15} textAnchor="middle" fontSize="13" fontWeight="750" fill="var(--ink)">Você</text>
          </motion.g>
        </g>
      )}
      {rings.map((r) => (
        <g key={'lb' + r.km} className="ring-label" transform={`translate(${cx} ${cy - ring(r.km)})`}>
          <rect x={-(r.label.length * 3.8 + 12)} y="-11.5" width={r.label.length * 7.6 + 24} height="23" rx="11.5" fill={r.free ? 'var(--aqua)' : 'var(--surface)'} stroke={r.free ? 'none' : 'var(--line-2)'} />
          <text x="0" y="4" textAnchor="middle" fontSize="11" fontWeight="700" fill={r.free ? '#032a31' : 'var(--ink-2)'}>{r.label}</text>
        </g>
      ))}
      <g>
        <circle cx={cx} cy={cy} r="12" fill="var(--aqua)" className="base-pulse" />
        <circle cx={cx} cy={cy} r="10" fill="var(--ink)" />
        <circle cx={cx} cy={cy} r="4" fill="var(--aqua)" />
        <text className="base-label" x={cx} y={cy + 30} textAnchor="middle" fontSize="13" fontWeight="750" fill="var(--ink)">{BRAND.name}</text>
        <text x={cx} y={cy + 46} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--ink-2)">{BRAND.neighborhood}</text>
      </g>
    </svg>
  )
}

function Area() {
  const settings = useStore((s) => s.settings)
  const [cep, setCep] = useState('')
  const [addr, setAddr] = useState(null)
  const [pos, setPos] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const geo = useAddressDistance({ street: addr?.street, district: addr?.district, city: addr?.city, cep: addr ? cep : '', gps: pos }, settings)
  const kmv = geo.km
  const fee = travelFee(kmv, settings)
  const onCep = async (v) => {
    const m = cepMask(v)
    setCep(m); setErr('')
    if (m.replace(/\D/g, '').length !== 8) { if (!pos) setAddr(null); return }
    setLoading(true)
    try { const a = await lookupCEP(m); setPos(null); setAddr(a) } catch (e) { setErr(e.message); setAddr(null) } finally { setLoading(false) }
  }
  const locate = async () => {
    setErr(''); setLoading(true)
    try { setPos(await getPosition()); setAddr(null); setCep('') } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }
  const where = pos ? 'Sua localização' : addr ? [addr.district, addr.city].filter(Boolean).join(' · ') : ''
  return (
    <section className="section" id="area">
      <div className="container">
        <SectionHead eyebrow="Área de atuação" title={`${BRAND.area}.`} text={`Saímos do bairro ${BRAND.neighborhood}, em Belo Horizonte, e atendemos a cidade inteira e as vizinhas. Digite seu CEP e veja na hora quanto fica o deslocamento${settings.feeEnabled ? ` — os primeiros ${settings.freeKm} km são por nossa conta` : ''}.`} />
        <Reveal className="area-card card">
          <div className="area-map-wrap"><AreaMap target={geo.point} km={geo.km} /></div>
          <div className="area-side">
            <Input label="Seu CEP" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={cep} onChange={(e) => onCep(e.target.value)} />
            <Button variant="ghost" size="sm" icon={LocateFixed} loading={loading && !addr} onClick={locate}>Usar minha localização</Button>
            {(err || geo.error) && <p className="error-text" role="alert">{err || geo.error}</p>}
            <div className="area-result" aria-live="polite">
              <div><small>{where || 'Distância'}</small><b className="num">{geo.loading || loading ? '…' : kmv != null ? fmtKm(kmv) : '—'}</b></div>
              <div className={kmv == null ? '' : fee.outOfArea ? 'bad' : fee.fee ? 'fee' : 'free'}><small>Deslocamento</small><b className="num">{geo.loading || loading ? '…' : kmv == null ? '—' : fee.outOfArea ? 'Consulte' : fee.fee ? `+ ${money(fee.fee)}` : 'Grátis'}</b></div>
            </div>
            <p className="muted small">{kmv != null && fee.outOfArea ? `Esse endereço passa de ${settings.maxKm} km. Chame no WhatsApp que a gente vê como atender.` : `Distância de carro até você. Acima de ${settings.freeKm} km: ${money0(settings.feePerKm)} por km, mostrado antes de confirmar.`}</p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ FAQ */
export function FAQ({ items, title = 'Perguntas frequentes' }) {
  const faqSettings = useStore((st) => st.settings)
  const qs = items || homeFaq(faqSettings)
  // Na página pronta (build) todas as respostas vêm abertas, para o Google ler todas
  const [open, setOpen] = useState(IS_SSR ? 'all' : 0)
  return (
    <section className="section alt" id="duvidas">
      <div className="container faq">
        <SectionHead eyebrow="Dúvidas" title={title} />
        <div className="faq-list">
          {qs.map(([q, a], k) => (
            <Reveal key={q} delay={k * 0.05} y={12} className={`faq-item ${open === k || open === 'all' ? 'open' : ''}`}>
              <button type="button" aria-expanded={open === k || open === 'all'} onClick={() => setOpen(open === k ? -1 : k)}>
                <span>{q}</span>
                <motion.span initial={false} animate={{ rotate: open === k || open === 'all' ? 45 : 0 }} transition={spring} className="faq-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {(open === k || open === 'all') && (
                  <motion.div initial={IS_SSR ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="faq-a">
                    <p>{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ PARCEIROS */
function PartnerSheet({ open, onClose }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', phone: '', district: '', hasKit: 'Não tenho kit', experience: '' })
  const [errors, setErrors] = useState({})
  const [sent, setSent] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: k === 'phone' ? phoneMask(e.target.value) : e.target.value })
  const [sending, setSending] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const er = {}
    if (f.name.trim().length < 3) er.name = 'Escreva seu nome completo.'
    if (digits(f.phone).length < 10) er.phone = 'Informe o WhatsApp com DDD.'
    if (!f.district.trim()) er.district = 'Diga o bairro ou a cidade.'
    setErrors(er)
    if (Object.keys(er).length) return
    setSending(true)
    try {
      await addApplication({ ...f, name: f.name.trim(), phone: digits(f.phone) })
      setSent(true)
      toast('Cadastro recebido.')
    } catch (err) { toast(err.message) } finally { setSending(false) }
  }
  const msg = `Olá! Quero ser parceiro da ${BRAND.name}.\nNome: ${f.name}\nWhatsApp: ${f.phone}\nRegião: ${f.district}\nKit: ${f.hasKit}\nExperiência: ${f.experience || '-'}`
  return (
    <Sheet open={open} onClose={onClose} title={sent ? 'Cadastro recebido' : 'Seja parceiro'}>
      {!sent ? (
        <form onSubmit={submit} noValidate className="stack" style={{ gap: 14 }}>
          <p className="muted">Receba agendamentos perto de você e fique com 70% de cada lavagem.</p>
          <Input label="Nome completo" autoComplete="name" value={f.name} onChange={set('name')} error={errors.name} />
          <Input label="WhatsApp" type="tel" inputMode="tel" autoComplete="tel" placeholder={PHONE_PLACEHOLDER} value={f.phone} onChange={set('phone')} error={errors.phone} />
          <Input label="Bairro ou cidade" value={f.district} onChange={set('district')} error={errors.district} />
          <Select label="Equipamento" value={f.hasKit} onChange={set('hasKit')}>
            <option>Não tenho kit</option><option>Tenho parte do kit</option><option>Tenho kit completo</option>
          </Select>
          <Input label="Experiência (opcional)" placeholder="Ex.: 2 anos em lava-jato" value={f.experience} onChange={set('experience')} />
          <Button type="submit" variant="aqua" block arrow loading={sending}>Enviar cadastro</Button>
        </form>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <p className="muted">Para agilizar, mande seus dados no nosso WhatsApp.</p>
          <Button variant="aqua" icon={MessageCircle} href={wa(msg)} target="_blank" rel="noopener" block>Enviar no WhatsApp</Button>
        </div>
      )}
    </Sheet>
  )
}

function PartnerBand() {
  const [open, setOpen] = useState(false)
  return (
    <section className="partner-band">
      <div className="container pb-inner">
        <Reveal className="pb-copy">
          <span className="pb-icon"><Handshake aria-hidden="true" /></span>
          <div>
            <h2>Lave carros com a nossa marca.</h2>
            <p>Parceiros autônomos recebem agendamentos na sua região e ficam com 70% de cada lavagem.</p>
          </div>
        </Reveal>
        <Reveal delay={0.1}><Button variant="aqua" arrow onClick={() => setOpen(true)}>Quero ser parceiro</Button></Reveal>
      </div>
      <PartnerSheet open={open} onClose={() => setOpen(false)} />
    </section>
  )
}

/* ------------------------------------------------------------------ CTA + FOOTER */
export function FinalCTA({ base = '' }) {
  const finalSettings = useStore((st) => st.settings)
  const finalPlans = plansOf(finalSettings)
  return (
    <section className="final" id="agendar">
      <LiquidBackground />
      <div className="container final-inner">
        <Reveal as="h2">Seu carro limpo, <span className="h1-accent">sem sair de casa.</span></Reveal>
        <Reveal as="p" delay={0.05}>Escolha o horário. Você só paga depois de ver o resultado.</Reveal>
        <Reveal className="hero-ctas center" delay={0.1}>
          <Button size="lg" href={appHref('/agendar')} magnetic arrow>Agendar lavagem</Button>
          <Button size="lg" variant="glass-btn" icon={MessageCircle} href={wa(`Olá! Quero agendar uma lavagem com a ${BRAND.name}.`)} target="_blank" rel="noopener">WhatsApp</Button>
        </Reveal>
        {finalPlans.active && (
          <Reveal as="p" className="final-plan" delay={0.15}>
            <Repeat aria-hidden="true" /> Quer o carro sempre limpo? <a href={`${base}#planos`}>Conheça o plano mensal, a partir de {money0(planMin(finalSettings))}/mês</a>
          </Reveal>
        )}
      </div>
    </section>
  )
}

export function Footer({ base = '' }) {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="stack" style={{ gap: 10 }}>
          <Logo size={20} />
          <p className="muted">{BRAND.tagline}. {BRAND.city}.</p>
        </div>
        <nav className="footer-links" aria-label="Rodapé">
          <a href={`${base}#precos`}>Preços</a><a href={`${base}#planos`}>Planos mensais</a><a href={`${base}#area`}>Área</a>
          <a href={appHref()}>Entrar</a><a href={appHref('/entrar?perfil=equipe')}>Equipe</a><a href={appHref('/entrar?perfil=parceiro')}>Parceiros</a>
          <a href={`https://instagram.com/${BRAND.instagram}`} target="_blank" rel="noopener">Instagram <ArrowUpRight aria-hidden="true" /></a>
        </nav>
      </div>
      <div className="container footer-seo">
        <nav aria-label="Serviços">
          <span className="fs-h">Serviços</span>
          {SERVICE_PAGES.map((p) => <a key={p.slug} href={`/${p.slug}`}>{p.h1}</a>)}
        </nav>
        <nav aria-label="Cidades atendidas">
          <span className="fs-h">Cidades atendidas</span>
          <a href="/lavagem-de-carro-a-domicilio-bh">Belo Horizonte</a>
          {CITY_PAGES.map((p) => <a key={p.slug} href={`/${p.slug}`}>{p.city.name}</a>)}
        </nav>
      </div>
      <div className="container footer-bottom muted">© {new Date().getFullYear()} {BRAND.name}</div>
    </footer>
  )
}

// Barra fixa no celular: aparece depois do topo e some perto do final
export function MobileBar() {
  const { scrollY } = useScroll()
  const [show, setShow] = useState(false)
  const settings = useStore((st) => st.settings)
  const promo = promoInfo(settings)
  const minList = Math.min(...SIZES.map((z) => settings.prices?.[z.id] ?? z.price))
  const minFirst = promo ? Math.min(promo.price, minList) : minList
  useEffect(() => scrollY.on('change', (v) => {
    const end = document.getElementById('agendar')?.getBoundingClientRect().top ?? 9e9
    setShow(v > 560 && end > window.innerHeight * 0.85)
  }), [scrollY])
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="mobile-bar" initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }} transition={spring}>
          <div className="mb-text">{minFirst < minList
            ? <><span>1ª lavagem a partir de</span><b className="num"><s className="mb-was">{money0(minList)}</s> {money0(minFirst)}</b></>
            : <><span>Lavagem completa</span><b className="num">a partir de {money0(MIN_PRICE)}</b></>}</div>
          <Button variant="aqua" size="sm" href={appHref('/agendar')} arrow>Agendar</Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ScrollProgress() {
  const { scrollYProgress } = useScroll()
  return <motion.div className="scroll-progress" style={{ scaleX: scrollYProgress }} aria-hidden="true" />
}

// Links "#secao" rolam suavemente até a seção da própria página
export function useAnchorScroll() {
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target.closest?.('a[href^="#"]')
      if (!a) return
      const href = a.getAttribute('href')
      if (href.startsWith('#/')) return
      const el = document.getElementById(href.slice(1))
      if (el) { e.preventDefault(); setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 10) }
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])
}

export default function Landing() {
  useAnchorScroll()
  useEffect(() => { document.title = `${BRAND.name} · Estética automotiva e lavagem de carro a domicílio em BH` }, [])
  return (
    <div className="landing">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <ScrollProgress />
      <Nav />
      <main id="conteudo">
        <Hero />
        <Benefits />
        <HowItWorks />
        <Products />
        <Gallery />
        <InstagramFeed />
        <Pricing />
        <MonthlyPlans />
        <Compare />
        <Area />
        <FAQ />
        <PartnerBand />
        <FinalCTA />
      </main>
      <Footer />
      <MobileBar />
    </div>
  )
}
