// =====================================================================
//  Plano mensal (quinzenal ou semanal) — assinatura pelo site/app.
//  O cliente escolhe frequência, porte, onde o carro sempre fica, o dia e
//  o horário fixo. O deslocamento é calculado na hora (por visita × visitas
//  do mês) e a cobrança é recorrente pelo Mercado Pago.
//  Volta do pagamento: /app/plano?assinatura=ID (mostra o andamento).
// =====================================================================
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence, LayoutGroup } from 'motion/react'
import { ChevronLeft, Check, MapPin, Loader2, Repeat, CalendarDays, ShieldCheck, Sparkles, ChevronDown, MessageCircle, ArrowRight, Clock3, CreditCard, Car } from 'lucide-react'
import { BRAND, SIZES, SERVICE, sizeKey } from '../../config'
import { useStore, subscribeOnline, planStatus, refreshPublic, sizeInfo, REMOTE } from '../../lib/store'
import { plansOf, planQuote, planSlots, planFrom, FREQ_IDS, FREQ_TEXT, WEEKDAY_NAMES, WEEKDAY_SHORT } from '../../lib/plans'
import { lookupCEP, useAddressDistance } from '../../lib/geo'
import { money, money0, km as fmtKm, phoneMask, digits, cepMask, PHONE_PLACEHOLDER } from '../../lib/format'
import { Button, Input, Logo, spring, softSpring, useToast } from '../../components/ui'
import { siteHref } from '../../lib/hosts'
import './booking.css'
import './plan.css'

const rulesOf = (st) => [
  ['Horário fixo', 'Você escolhe o dia e o horário. Ele fica reservado só para você.'],
  ['Cobrança automática', 'Todo mês no cartão, pelo Mercado Pago. Sem boleto, sem lembrar de pagar.'],
  ['Remarcar', 'Pode remarcar com mais de 24 h de antecedência. Cancelar ou faltar com menos de 24 h conta como lavagem feita.'],
  ['Lavagens do mês', 'Não acumulam. No máximo 1 pode passar para o mês seguinte, se for remarcada.'],
  ['Cancelar o plano', 'Quando quiser, sem multa. Vale a partir do próximo mês.'],
  ['Deslocamento', st.feeEnabled === false ? 'Sem taxa de deslocamento.' : `Até ${st.freeKm ?? 4} km da nossa base é grátis. Acima disso, cobrado por visita, já somado na mensalidade.`],
]
// Entrada dos horários: um de cada vez, de cima para baixo
const SLOTS_V = { h: {}, s: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } }, x: { opacity: 0, y: -6, transition: { duration: 0.14 } } }
const SLOT_V = { h: { opacity: 0, y: 10, scale: 0.96 }, s: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 520, damping: 34 } } }
const RULES_V = { h: {}, s: { transition: { staggerChildren: 0.045, delayChildren: 0.05 } } }
const RULE_V = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } } }

export default function Plan() {
  const [params] = useSearchParams()
  const subId = params.get('assinatura')
  if (subId) return <PlanReturn id={subId} />
  return <PlanForm />
}

function PlanForm() {
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const plans = plansOf(s.settings)
  const me = s.session?.role === 'client' ? s.clients.find((c) => c.id === s.session.id) : null
  const lastAddr = me?.addresses?.[me.addresses.length - 1]
  useEffect(() => { refreshPublic() }, [])

  const [freq, setFreq] = useState(FREQ_IDS.includes(params.get('frequencia')) ? params.get('frequencia') : 'quinzenal')
  const [size, setSize] = useState(SIZES.some((x) => x.id === params.get('porte')) ? params.get('porte') : me?.cars?.[0] ? sizeKey(me.cars[0].size) : '')
  const [model, setModel] = useState(me?.cars?.[0]?.model || '')
  const [cep, setCep] = useState(cepMask(lastAddr?.cep))
  const [cepBusy, setCepBusy] = useState(false)
  const [cepErr, setCepErr] = useState('')
  const [street, setStreet] = useState(lastAddr?.street || '')
  const [number, setNumber] = useState(lastAddr?.number || '')
  const [district, setDistrict] = useState(lastAddr?.district || '')
  const [city, setCity] = useState(lastAddr?.city || 'Belo Horizonte')
  const [ref, setRef] = useState('')
  const [weekday, setWeekday] = useState(null)
  const [start, setStart] = useState('')
  const [name, setName] = useState(me?.name || '')
  const [phone, setPhone] = useState(me ? phoneMask(me.phone) : '')
  const [email, setEmail] = useState(me?.email || '')
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [done, setDone] = useState(null)

  const geo = useAddressDistance({ street, number, district, city, cep }, s.settings, { enabled: Boolean(size) })
  // Quem já lavou com a gente (logado) não ganha o desconto de boas-vindas; para os demais o servidor confere pelo WhatsApp
  const newClient = !(me && s.bookings.some((b) => b.clientId === me.id && b.status !== 'cancelado'))
  const q = useMemo(() => (size ? planQuote(s.settings, { freq, size, km: geo.km, newClient }) : null), [s.settings, freq, size, geo.km, newClient])
  const days = (s.settings.openDays || [1, 2, 3, 4, 5, 6]).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const slots = useMemo(() => (size && weekday != null ? planSlots(s.settings, size, weekday) : []), [s.settings, size, weekday])
  useEffect(() => { if (start && !slots.includes(start)) setStart('') }, [slots, start])

  const onCep = async (v) => {
    const m = cepMask(v)
    setCep(m); setCepErr('')
    if (m.replace(/\D/g, '').length !== 8) return
    setCepBusy(true)
    try {
      const a = await lookupCEP(m)
      if (a.street) setStreet(a.street)
      if (a.district) setDistrict(a.district)
      if (a.city) setCity(a.city)
      setTimeout(() => document.getElementById('pl-number')?.focus(), 150)
    } catch (e) { setCepErr(e.message) } finally { setCepBusy(false) }
  }

  const problem = () => {
    if (!size) return { field: 'size', msg: 'Escolha o porte do carro.' }
    if (street.trim().length < 2) return { field: 'cep', msg: 'Digite o CEP de onde o carro fica.' }
    if (!number.trim()) return { field: 'number', msg: 'Informe o número.' }
    if (geo.loading) return { toast: 'Calculando a distância até você…' }
    if (geo.km == null) return { field: 'cep', msg: geo.error || 'Não achamos esse endereço. Confira a rua e o bairro.' }
    if (q?.tooFar) return { field: 'area', msg: `O plano mensal atende até ${q.maxKm} km da nossa base. Para mais longe, fale com a gente no WhatsApp.` }
    if (weekday == null || !start) return { field: 'slot', msg: 'Escolha o dia e o horário fixo.' }
    if (model.trim().length < 2) return { field: 'model', msg: 'Informe o modelo do carro.' }
    if (name.trim().length < 2) return { field: 'name', msg: 'Informe seu nome.' }
    if (digits(phone).length < 10) return { field: 'phone', msg: 'Informe o WhatsApp com DDD.' }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return { field: 'email', msg: 'Informe um e-mail válido: o Mercado Pago manda o recibo para ele.' }
    return null
  }

  async function submit() {
    const pb = problem()
    if (pb) {
      if (pb.toast) { toast(pb.toast); return }
      setErrors({ [pb.field]: pb.msg })
      const el = document.getElementById(`pl-${pb.field}`)
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (el.matches('input')) setTimeout(() => el.focus({ preventScroll: true }), 250) }
      return
    }
    setSending(true)
    try {
      const res = await subscribeOnline({
        freq, size, km: geo.km, weekday, start, newClient,
        name: name.trim(), phone: digits(phone), email: email.trim(),
        car: { model: model.trim(), color: '' },
        address: { street: street.trim(), number: number.trim(), district: district.trim(), city: city.trim(), cep: cep.replace(/\D/g, ''), ref: ref.trim(), lat: geo.point?.lat, lng: geo.point?.lng, km: geo.km },
      })
      if (res.initPoint) { window.location.href = res.initPoint; return }
      setDone(res.sub)
    } catch (e) { toast(e.message) } finally { setSending(false) }
  }

  if (done) return <PlanDone sub={done} />

  const fromQ = Math.min(...FREQ_IDS.map((f) => planFrom(s.settings, f)))
  const cap = (t) => t.replace(/^./, (c) => c.toUpperCase())
  const clearErr = (k) => setErrors((e) => (e[k] ? { ...e, [k]: '' } : e))
  const sumRows = q && (
    <ul className="bk-prices">
      <li><span>Plano {q.label.toLowerCase()} · {q.visits} lavagens</span><b className="num">{money(q.price)}</b></li>
      <li><span>Deslocamento{q.km != null ? ` · ${fmtKm(q.km)}` : ''}{q.feeVisit ? <small> {money(q.feeVisit)} × {q.visits}</small> : null}</span><b className={`num ${q.km != null && !q.fee ? 'free' : ''}`}>{q.km == null ? '–' : q.fee ? money(q.fee) : 'Grátis'}</b></li>
      {q.discount > 0 && <li className="promo"><span><Sparkles aria-hidden="true" />1º mês, para quem nunca lavou</span><b className="num">− {money(q.discount)}</b></li>}
    </ul>
  )

  return (
    <div className="bk plan">
      <header className="bkh">
        <div className="bkh-in">
          <button type="button" className="bkh-back" aria-label="Voltar" onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></button>
          <span className="pl-title"><Repeat aria-hidden="true" />Plano mensal</span>
          <a href={siteHref()} className="bkh-logo" aria-label={`${BRAND.name}: ir para o site`}><Logo size={22} withText={false} /></a>
        </div>
      </header>

      <div className="bk-layout">
        <main className="bk-main" id="conteudo">
          <section className="bk-step">
            <div className="bk-head">
              <h1>Carro sempre limpo, sem sair de casa.</h1>
              <p className="bk-sub">Escolha de quanto em quanto tempo a gente passa aí. Horário fixo, cobrança automática e a partir de <b className="num">{money0(fromQ)}/mês</b>.</p>
            </div>

            {/* 1. Frequência */}
            <div className="bk-group">
              <span className="bk-label">1. De quanto em quanto tempo?</span>
              <div className="pl-freqs" role="radiogroup" aria-label="Frequência">
                {FREQ_IDS.map((f) => {
                  const fq = plans.freqs[f]
                  const qq = planQuote(s.settings, { freq: f, size: size || 'P', km: null, newClient: false })
                  const sel = freq === f
                  return (
                    <motion.button key={f} type="button" role="radio" aria-checked={sel} className={`pl-freq ${sel ? 'sel' : ''}`} onClick={() => setFreq(f)} whileTap={{ scale: 0.98 }} transition={spring}>
                      {f === 'quinzenal' && <span className="pl-tag">Mais escolhido</span>}
                      <b>{fq.label}</b>
                      <small>{FREQ_TEXT[f].every} · {fq.visits} lavagens/mês</small>
                      <span className="pl-from num">{size ? money0(qq.price) : `a partir de ${money0(planFrom(s.settings, f))}`}<em>/mês</em></span>
                      <span className="pl-save">Economize {qq.savingPct}%</span>
                      <span className="bc-radio" aria-hidden="true">{sel && <Check />}</span>
                    </motion.button>
                  )
                })}
              </div>
            </div>

            {/* 2. Porte */}
            <div className="bk-group" id="pl-size" tabIndex={-1}>
              <span className="bk-label">2. Qual é o carro?</span>
              <div className="bk-cards" role="radiogroup" aria-label="Porte do carro">
                {SIZES.map((x) => {
                  const qq = planQuote(s.settings, { freq, size: x.id, km: null, newClient: false })
                  const sel = size === x.id
                  return (
                    <motion.button key={x.id} type="button" role="radio" aria-checked={sel} className={`bk-card ${sel ? 'sel' : ''}`} onClick={() => { setSize(x.id); clearErr('size') }} whileTap={{ scale: 0.985 }} transition={spring}>
                      <span className="pl-car" aria-hidden="true"><Car /></span>
                      <span className="bc-txt"><b>{x.name}</b><small>{x.models.slice(0, 3).join(', ')}…</small><em className="num">{money0(qq.perWash)} por lavagem</em></span>
                      <span className="bc-price"><s className="num">{money0(qq.listMonthly)}</s><b className="num">{money0(qq.price)}</b><small>/mês</small></span>
                      <span className="bc-radio" aria-hidden="true">{sel && <Check />}</span>
                    </motion.button>
                  )
                })}
              </div>
              {errors.size && <p className="bk-err" role="alert">{errors.size}</p>}
            </div>

            {/* 3. Onde o carro fica */}
            <div className="bk-group">
              <span className="bk-label">3. Onde o carro sempre fica?</span>
              <div className={`field ${cepErr || errors.cep ? 'has-error' : ''}`}>
                <label htmlFor="pl-cep" className="sr-only">CEP</label>
                <span className="input input-affix bk-cep">
                  <input id="pl-cep" inputMode="numeric" autoComplete="postal-code" placeholder="CEP: 00000-000" value={cep} onChange={(e) => { onCep(e.target.value); clearErr('cep') }} />
                  {cepBusy ? <Loader2 aria-hidden="true" className="spin bk-cep-ico" /> : street ? <Check aria-hidden="true" className="bk-cep-ico ok" /> : null}
                </span>
                {(cepErr || errors.cep) && <span className="error" role="alert">{cepErr || errors.cep}</span>}
              </div>
              {(street || cep.replace(/\D/g, '').length === 8) && (
                <>
                  <div className="bk-addr">
                    <Input id="pl-street" label="Rua" autoComplete="address-line1" value={street} onChange={(e) => setStreet(e.target.value)} />
                    <Input id="pl-number" label="Número" inputMode="numeric" maxLength={8} value={number} onChange={(e) => { setNumber(e.target.value); clearErr('number') }} error={errors.number} />
                  </div>
                  <div className="bk-addr even">
                    <Input label="Bairro" value={district} onChange={(e) => setDistrict(e.target.value)} />
                    <Input label="Cidade" value={city} onChange={(e) => setCity(e.target.value)} />
                  </div>
                  <Input label="Complemento ou referência (opcional)" value={ref} onChange={(e) => setRef(e.target.value)} />
                  <AnimatePresence mode="wait" initial={false}>
                    {geo.loading ? (
                      <motion.p key="c" className="bk-dist calc" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Loader2 aria-hidden="true" className="spin" /><span>Calculando a distância…</span></motion.p>
                    ) : q && q.km != null ? (
                      <motion.p key={`k${q.km}`} id="pl-area" className={`bk-dist ${q.tooFar ? 'bad' : q.fee ? 'fee' : 'free'}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} aria-live="polite">
                        <MapPin aria-hidden="true" />
                        <span className="grow"><b className="num">{fmtKm(q.km)} da nossa base</b><small>{q.tooFar ? `Plano até ${q.maxKm} km` : q.feeVisit ? `${money(q.feeVisit)} por visita × ${q.visits} visitas` : 'Sem taxa de deslocamento'}</small></span>
                        <strong className="num">{q.tooFar ? 'Fora da área' : q.fee ? `+ ${money(q.fee)}/mês` : 'Grátis'}</strong>
                      </motion.p>
                    ) : geo.error ? <motion.p key="e" className="bk-err" role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{geo.error}</motion.p> : null}
                  </AnimatePresence>
                  {errors.area && <p className="bk-err" role="alert">{errors.area}</p>}
                </>
              )}
            </div>

            {/* 4. Dia e horário fixo */}
            <div className="bk-group" id="pl-slot" tabIndex={-1}>
              <span className="bk-label">4. Dia e horário fixo</span>
              <LayoutGroup id="pl-days">
                <div className="pl-days" role="radiogroup" aria-label="Dia da semana">
                  {days.map((d) => {
                    const sel = weekday === d
                    return (
                      <motion.button key={d} type="button" role="radio" aria-checked={sel} aria-label={cap(WEEKDAY_NAMES[d])} className={`pl-day ${sel ? 'sel' : ''}`} onClick={() => { setWeekday(d); clearErr('slot') }} whileTap={{ scale: 0.94 }} transition={spring}>
                        {sel && <motion.span layoutId="pl-day-thumb" className="pl-day-thumb" transition={spring} aria-hidden="true" />}
                        <span className="pl-day-txt">{WEEKDAY_SHORT[d]}</span>
                      </motion.button>
                    )
                  })}
                </div>
              </LayoutGroup>
              <LayoutGroup id="pl-slots">
                <AnimatePresence mode="wait" initial={false}>
                  {weekday != null && (
                    <motion.div key={`${weekday}-${size || 'x'}`} className="pl-slots" role="radiogroup" aria-label="Horário" variants={SLOTS_V} initial="h" animate="s" exit="x">
                      {!size ? <motion.p variants={SLOT_V} className="bk-hint pl-slots-msg">Escolha o porte do carro para ver os horários.</motion.p>
                        : !slots.length ? <motion.p variants={SLOT_V} className="bk-hint pl-slots-msg">Sem horários neste dia. Escolha outro.</motion.p>
                        : slots.map((h) => {
                          const sel = start === h
                          return (
                            <motion.button key={h} type="button" role="radio" aria-checked={sel} variants={SLOT_V} className={`pl-slot num ${sel ? 'sel' : ''}`} onClick={() => { setStart(h); clearErr('slot') }} whileTap={{ scale: 0.95 }}>
                              {sel && <motion.span layoutId="pl-slot-thumb" className="pl-slot-thumb" transition={spring} aria-hidden="true" />}
                              <span className="pl-slot-txt">{h}<AnimatePresence initial={false}>{sel && <motion.i key="ck" className="pl-slot-ck" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={spring}><Check aria-hidden="true" /></motion.i>}</AnimatePresence></span>
                            </motion.button>
                          )
                        })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </LayoutGroup>
              <AnimatePresence initial={false}>
                {weekday != null && start && (
                  <motion.p key="when" className="bk-hint pl-when" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
                    <span><CalendarDays aria-hidden="true" /> {cap(WEEKDAY_NAMES[weekday])}, às {start}, {FREQ_TEXT[freq].every}. A equipe confirma as datas pelo WhatsApp.</span>
                  </motion.p>
                )}
              </AnimatePresence>
              {errors.slot && <p className="bk-err" role="alert">{errors.slot}</p>}
            </div>

            {/* 5. Seus dados */}
            <div className="bk-group">
              <span className="bk-label">5. Seus dados</span>
              <Input id="pl-model" label="Modelo do carro" placeholder={size ? `Ex.: ${sizeInfo(size).models[0]}` : 'Ex.: Onix'} value={model} onChange={(e) => { setModel(e.target.value); clearErr('model') }} error={errors.model} />
              <div className="bk-addr even">
                <Input id="pl-name" label="Nome" autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); clearErr('name') }} error={errors.name} />
                <Input id="pl-phone" label="WhatsApp" type="tel" inputMode="tel" autoComplete="tel" placeholder={PHONE_PLACEHOLDER} value={phone} onChange={(e) => { setPhone(phoneMask(e.target.value)); clearErr('phone') }} error={errors.phone} disabled={Boolean(me)} />
              </div>
              <Input id="pl-email" label="E-mail" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); clearErr('email') }} error={errors.email} hint="Use o e-mail da sua conta do Mercado Pago (ou crie uma na hora do pagamento). O recibo de cada mês chega nele." />
            </div>

            <div className={`bk-incl ${rulesOpen ? 'open' : ''}`}>
              <button type="button" className="bk-incl-btn" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>
                <span>Como funciona o plano</span>
                <motion.span className="bk-incl-ico" animate={{ rotate: rulesOpen ? 180 : 0 }} transition={spring}><ChevronDown aria-hidden="true" /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {rulesOpen && (
                  <motion.div key="r" className="bk-incl-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3 }}>
                    <motion.ul className="pl-rules" variants={RULES_V} initial="h" animate="s">
                      {rulesOf(s.settings).map(([t, d]) => (
                        <motion.li key={t} variants={RULE_V}>
                          <span className="pr-ico" aria-hidden="true"><Check /></span>
                          <span className="pr-txt"><b>{t}</b><span>{d}</span></span>
                        </motion.li>
                      ))}
                    </motion.ul>
                    <p className="pl-rules-foot"><Sparkles aria-hidden="true" /><span>Cada visita é a {SERVICE.name.toLowerCase()}: por fora e por dentro.</span></p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <p className="bk-trust"><ShieldCheck aria-hidden="true" /><span>Pagamento seguro pelo Mercado Pago. Cancele quando quiser, sem multa.</span></p>
            <div className="bk-inline-cta">
              <Button block size="lg" variant="aqua" onClick={submit} loading={sending} icon={CreditCard}>Assinar e pagar{q ? ` ${money(q.firstCharge)}` : ''}</Button>
            </div>
          </section>
        </main>

        <aside className="bk-summary" aria-label="Resumo do plano">
          <div className="sum-card">
            <span className="sum-eyebrow">Seu plano</span>
            <ul className="sum-lines">
              <li className="on"><Repeat aria-hidden="true" /><span>{plans.freqs[freq].label} · {FREQ_TEXT[freq].short}</span></li>
              <li className={size ? 'on' : ''}><Car aria-hidden="true" /><span>{size ? sizeInfo(size).name : <em>Carro</em>}</span></li>
              <li className={q?.km != null ? 'on' : ''}><MapPin aria-hidden="true" /><span>{q?.km != null ? `${street}${number ? `, ${number}` : ''}` : <em>Endereço</em>}</span></li>
              <li className={start ? 'on' : ''}><Clock3 aria-hidden="true" /><span>{weekday != null && start ? `${cap(WEEKDAY_NAMES[weekday])} · ${start}` : <em>Dia e horário</em>}</span></li>
            </ul>
            {sumRows}
            <div className="sum-total"><span>{q ? (q.discount ? '1º mês' : 'Por mês') : 'A partir de'}</span>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.b key={q ? q.firstCharge : -fromQ} className="num" initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={spring}>{q ? money(q.firstCharge) : `${money0(fromQ)}/mês`}</motion.b>
              </AnimatePresence>
            </div>
            {q?.discount > 0 && <p className="pl-then">Depois, <b className="num">{money(q.monthly)}</b> por mês.</p>}
            <Button block size="lg" variant="aqua" className="bk-cta" onClick={submit} loading={sending}>Assinar<ArrowRight aria-hidden="true" className="btn-arrow" /></Button>
            <p className="sum-trust"><ShieldCheck aria-hidden="true" />Cancele quando quiser</p>
          </div>
        </aside>
      </div>

      <div className="bk-bar">
        <div className="bk-bar-in">
          <div className="bk-bar-total">
            <small>{q ? (q.discount ? <>1º mês · depois <span className="num">{money0(q.monthly)}</span></> : 'Por mês') : 'A partir de'}</small>
            <b className="num">{q ? money(q.firstCharge) : `${money0(fromQ)}/mês`}</b>
          </div>
          <div className="bk-bar-cta"><Button variant="aqua" className="bk-cta" onClick={submit} loading={sending}>Assinar<ArrowRight aria-hidden="true" className="btn-arrow" /></Button></div>
        </div>
      </div>
    </div>
  )
}

// Volta do Mercado Pago: acompanha até o pagamento ser confirmado
function PlanReturn({ id }) {
  const [sub, setSub] = useState(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let alive = true
    const load = () => planStatus(id).then((d) => { if (alive) setSub(d || false) }).catch(() => { if (alive) setSub((v) => v ?? false) })
    load()
    const t = setInterval(() => setTries((n) => n + 1), 4000)
    return () => { alive = false; clearInterval(t) }
  }, [id])
  useEffect(() => { if (tries && tries < 45 && sub?.status === 'aguardando_pagamento') planStatus(id).then((d) => d && setSub(d)).catch(() => {}) }, [tries]) // eslint-disable-line
  if (sub === null) return <div className="bk plan pl-center"><Loader2 className="spin" aria-hidden="true" /><p>Conferindo o pagamento…</p></div>
  if (sub === false) return <div className="bk plan pl-center"><p>Não encontramos essa assinatura.</p><Button href={`https://wa.me/${BRAND.whatsapp}`} variant="whats" icon={MessageCircle}>Falar no WhatsApp</Button></div>
  return <PlanDone sub={sub} />
}

function PlanDone({ sub }) {
  const active = sub.status === 'ativa'
  const cap = (t) => String(t || '').replace(/^./, (c) => c.toUpperCase())
  const freqText = sub.freqLabel === 'Semanal' ? 'toda semana' : 'a cada 15 dias'
  const wa = `Oi! Assinei o plano ${String(sub.freqLabel || '').toLowerCase()} da Movacar${sub.name ? ` (${sub.name})` : ''}. Meu horário fixo: ${WEEKDAY_NAMES[sub.weekday] || ''} às ${sub.start}.`
  return (
    <div className="bk plan pl-center">
      <motion.div className="pl-done" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
        <motion.span className={`pl-done-ico ${active ? 'ok' : 'wait'}`} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 16 }}>
          {active ? <Check aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
        </motion.span>
        <h1>{active ? `Plano ativo${sub.name ? `, ${String(sub.name).split(' ')[0]}` : ''}!` : 'Pagamento em análise'}</h1>
        <p>{active
          ? <>Seu horário fixo: <b>{cap(WEEKDAY_NAMES[sub.weekday])} às {sub.start}</b>, {freqText}. A equipe confirma as próximas datas pelo WhatsApp.</>
          : <>Assim que o Mercado Pago confirmar, seu plano {String(sub.freqLabel || '').toLowerCase()} fica ativo. Esta tela atualiza sozinha.</>}</p>
        <dl className="dn-list">
          <div><dt>Plano</dt><dd>{sub.freqLabel} · {sub.visits} lavagens/mês</dd></div>
          <div><dt>{sub.firstCharge != null && Number(sub.firstCharge) < Number(sub.monthly) ? '1º mês' : 'Por mês'}</dt><dd className="num">{money(sub.firstCharge ?? sub.monthly)}</dd></div>
          {sub.firstCharge != null && Number(sub.firstCharge) < Number(sub.monthly) && <div><dt>Depois</dt><dd className="num">{money(sub.monthly)}/mês</dd></div>}
        </dl>
        <div className="pl-done-actions">
          {!active && sub.initPoint && <Button variant="aqua" href={sub.initPoint} icon={CreditCard}>Concluir o pagamento</Button>}
          <Button variant="whats" icon={MessageCircle} href={`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(wa)}`} target="_blank" rel="noopener">Falar no WhatsApp</Button>
          {!REMOTE && <small className="muted">Modo demonstração: o plano foi salvo só neste aparelho.</small>}
        </div>
      </motion.div>
    </div>
  )
}
