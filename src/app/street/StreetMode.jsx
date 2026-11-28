import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  Navigation, Phone, MessageCircle, MapPin, Car, Clock3, CircleCheck, Play, Flag, QrCode, CreditCard, Banknote, Copy, Check,
  Sparkles, Timer, Route, BellRing, TriangleAlert, Wallet, ListChecks, PartyPopper, StickyNote, Building2, Droplets, Camera, Star, Smartphone, Send, RefreshCw, LoaderCircle } from 'lucide-react'
import { useStore, clientById, sizeInfo, stepTo, updateBooking, registerPayment, undoPayment, splitFor, cardFeePct, LIVE_STATUS, findMpPayment, createMpPix, mpPixStatus, REMOTE } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, today, relDay, phoneMask, km as fmtKm, minutesLabel, pct, plateMask, telLink, csvMoney } from '../../lib/format'
import { pixPayload, pixKeyError } from '../../lib/pix'
import { SERVICE, EXTRAS, BRAND, CHARGE_METHODS } from '../../config'
import { Button, StatusPill, Segmented, useToast, spring, softSpring } from '../../components/ui'
import PixQR from '../../components/PixQR'
import { waLink, reviewMsg } from '../admin/shared'
import { PhotoCapture, StageBar } from '../../components/WashBits'
import { washProgress } from '../../lib/wash'
import { mpChargeUrl, mpAppUrl } from '../../lib/mpTap'
import './street.css'

// ---------------------------------------------------------------- utilidades
const hhmm = (iso) => { if (!iso) return '–'; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const clock = (sec) => { const s = Math.max(0, Math.floor(sec)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60; return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` }
function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return n
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

function addressLine(a) {
  return [[a.street, a.number].filter(Boolean).join(', '), a.district && a.district !== 'Minha localização' ? a.district : '', a.city || '', 'MG'].filter(Boolean).join(' - ')
}
function mapLinks(a) {
  const q = encodeURIComponent(addressLine(a))
  const has = a.lat && a.lng
  return {
    google: has ? `https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}&travelmode=driving` : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`,
    waze: has ? `https://waze.com/ul?ll=${a.lat},${a.lng}&navigate=yes` : `https://waze.com/ul?q=${q}&navigate=yes`,
    apple: has ? `https://maps.apple.com/?daddr=${a.lat},${a.lng}&dirflg=d` : `https://maps.apple.com/?daddr=${q}&dirflg=d`,
  }
}
const isPaid = (b) => b.payment?.status === 'pago'
// Pedido de avaliação no Google: marca na lavagem quando foi enviado, para não pedir duas vezes
const canAskReview = (client) => Boolean(BRAND.googleReview && client?.phone)
const markReviewAsked = (b) => { if (!b?.reviewAskedAt) updateBooking(b.id, { reviewAskedAt: new Date().toISOString() }) }
const isDone = (b) => b.status === 'concluido' && isPaid(b)

// Mensagem de WhatsApp por etapa (para clientes sem o app com avisos ligados)
function waMsg(stage, first, b) {
  return {
    ir: `Olá, ${first}! Aqui é da ${BRAND.name}. Estamos saindo agora para a sua lavagem. Chegamos em poucos minutos.`,
    chegar: `Olá, ${first}! A equipe da ${BRAND.name} chegou ao local. Pode liberar o carro, por favor?`,
    iniciar: `${first}, começamos a lavagem do seu carro agora. Avisamos quando terminar!`,
    lavando: `${first}, começamos a lavagem do seu carro agora. Avisamos quando terminar!`,
    pagar: `Pronto, ${first}! Seu carro está limpo. Total: ${money(b.total)}. Obrigado por escolher a ${BRAND.name}!`,
  }[stage]
}

// ---------------------------------------------------------------- tela
export default function StreetMode() {
  const s = useStore()
  const role = s.session.role
  const t = today()
  const [scope, setScope] = useState(() => { try { return localStorage.getItem('movacar-rua-escopo') || 'equipe' } catch { return 'equipe' } })
  const [pickedId, setPickedId] = useState(null)
  const [justPaid, setJustPaid] = useState(null)
  useEffect(() => { try { localStorage.setItem('movacar-rua-escopo', scope) } catch { /* ignora */ } }, [scope])

  const jobs = useMemo(() => s.bookings
    .filter((b) => b.date === t && b.status !== 'cancelado')
    .filter((b) => (role === 'partner' ? b.partnerId === s.session.id : scope === 'todas' ? true : !b.partnerId))
    .sort(sortByDateTime), [s.bookings, t, role, scope, s.session.id])
  const pending = jobs.filter((b) => !isDone(b))
  // prioridade: o que já está em andamento, depois o próximo horário
  const auto = pending.find((b) => b.status === 'concluido') || pending.find((b) => LIVE_STATUS.includes(b.status)) || pending[0]
  const current = (pickedId && jobs.find((b) => b.id === pickedId && !isDone(b))) || auto
  const doneCount = jobs.length - pending.length
  // a cada novo cliente ou etapa, volta para o topo
  const key = `${current?.id}-${current?.status}-${Boolean(justPaid)}`
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }, [key])

  if (justPaid) return <PaidFlash info={justPaid} onDone={() => setJustPaid(null)} next={current} s={s} />

  return (
    <div className="page street">
      <div className="street-head">
        <div>
          <span className="eyebrow"><Route aria-hidden="true" />Modo rua · {relDay(t)}</span>
          <h1>{pending.length ? (current ? `${current.start} · ${clientById(s, current.clientId)?.name?.split(' ')[0] || 'Cliente'}` : 'Hoje') : jobs.length ? 'Dia encerrado' : 'Sem lavagens hoje'}</h1>
        </div>
        {role === 'admin' && (
          <Segmented options={[{ value: 'equipe', label: 'Equipe própria' }, { value: 'todas', label: 'Todas' }]} value={scope} onChange={(v) => { setScope(v); setPickedId(null) }} label="Quais lavagens" />
        )}
      </div>

      {jobs.length > 0 && <Queue jobs={jobs} current={current} s={s} onPick={(id) => setPickedId(id)} doneCount={doneCount} />}

      <AnimatePresence mode="wait">
        {!jobs.length ? (
          <motion.div key="empty" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <NoJobs s={s} role={role} scope={scope} />
          </motion.div>
        ) : !current ? (
          <motion.div key="summary" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <DaySummary jobs={jobs} s={s} role={role} />
          </motion.div>
        ) : (
          <motion.div key={current.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={softSpring}>
            <JobScreen b={current} s={s} role={role} onPaid={(info) => { setPickedId(null); setJustPaid(info) }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ---------------------------------------------------------------- fila do dia
function Queue({ jobs, current, s, onPick, doneCount }) {
  return (
    <div className="street-queue" role="list" aria-label="Lavagens de hoje">
      <span className="sq-count num">{doneCount}/{jobs.length}</span>
      <div className="sq-track">
        {jobs.map((b) => {
          const done = isDone(b)
          const on = current?.id === b.id
          return (
            <button key={b.id} type="button" role="listitem" className={`sq-item ${done ? 'done' : ''} ${on ? 'on' : ''} ${LIVE_STATUS.includes(b.status) ? 'live' : ''}`} onClick={() => !done && onPick(b.id)} disabled={done} aria-current={on ? 'step' : undefined}>
              {on && <motion.span layoutId="sq-lens" className="sq-lens" transition={spring} />}
              <b className="num">{b.start}</b>
              <small className="truncate">{done ? 'Pago' : clientById(s, b.clientId)?.name?.split(' ')[0] || 'Cliente'}</small>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- lavagem atual
const STAGE = (b) => (b.status === 'concluido' ? 'pagar' : b.status === 'em_lavagem' ? 'lavando' : b.status === 'chegou' ? 'iniciar' : b.status === 'a_caminho' ? 'chegar' : 'ir')
const STEPS = [
  { id: 'ir', label: 'Rota' }, { id: 'chegar', label: 'Chegada' }, { id: 'iniciar', label: 'Início' }, { id: 'lavando', label: 'Lavagem' }, { id: 'pagar', label: 'Cobrança' },
]

function JobScreen({ b, s, role, onPaid }) {
  const toast = useToast()
  const c = clientById(s, b.clientId)
  const car = c?.cars?.find((x) => x.id === b.carId)
  const stage = STAGE(b)
  const first = c?.name?.split(' ')[0] || 'cliente'
  const links = mapLinks(b.address || {})
  const [busy, setBusy] = useState(false)
  const go = async (target, msg) => {
    setBusy(true)
    try { await stepTo(b.id, target); toast(msg) } finally { setBusy(false) }
  }
  const stageIdx = STEPS.findIndex((x) => x.id === stage)
  const beforeRef = useRef(null)
  const afterRef = useRef(null)
  const [shooting, setShooting] = useState(false)
  const photos = b.photos || {}
  const extras = (b.extras || []).map((id) => EXTRAS.find((e) => e.id === id)?.name).filter(Boolean)
  // Chegou e ainda não iniciou: depois de 10 min o botão chama atenção. Se iniciar bem depois da chegada
  // (15 min ou mais), pergunta quando começou (agora, há 10 ou há 20 min), para o tempo da lavagem ficar certo.
  // Não começa sozinho: antes de iniciar a equipe grava os vídeos para o Instagram.
  const tick = useNow(15000)
  const arrived = b.arrivedAt ? Date.parse(b.arrivedAt) : null
  const sinceArrive = stage === 'iniciar' && arrived ? Math.floor((tick - arrived) / 60000) : 0
  const late = sinceArrive >= 10
  const [askStart, setAskStart] = useState(false)
  const start = (msg) => {
    if (role !== 'partner' && arrived && Math.floor((Date.now() - arrived) / 60000) >= 15) { setAskStart(true); return }
    go('em_lavagem', msg)
  }
  const startAt = async (agoMin) => {
    setAskStart(false)
    const at = new Date(Date.now() - agoMin * 60000)
    await go('em_lavagem', agoMin ? `Serviço iniciado às ${hhmm(at.toISOString())}.` : 'Serviço iniciado agora. Cronômetro rodando.')
    if (agoMin) updateBooking(b.id, { startedAt: at.toISOString() })
  }
  // opções de "há quanto tempo começou" que não passam da hora de chegada
  const agoOpts = [10, 20].filter((m) => arrived && Date.now() - m * 60000 >= arrived)

  return (
    <div className="job-screen">
      <ol className="stage-bar" aria-label="Etapas">
        {STEPS.map((st, k) => (
          <li key={st.id} className={`${k < stageIdx ? 'done' : ''} ${k === stageIdx ? 'on' : ''}`}><i aria-hidden="true" />{st.label}</li>
        ))}
      </ol>

      {(stage === 'ir' || stage === 'chegar') && <RouteHero b={b} stage={stage} links={links} />}
      {stage === 'iniciar' && <StartNudge b={b} min={sinceArrive} late={late} />}
      {stage === 'iniciar' && <PhotoCapture ref={beforeRef} booking={b} kind="antes" title="Foto de antes" hint="Tire antes de molhar o carro. O cliente recebe no app junto com o aviso de início." onBusy={setShooting} />}
      {stage === 'lavando' && <WashTimer b={b} />}
      {stage === 'lavando' && <ClientSees b={b} />}
      {stage === 'lavando' && <PhotoCapture ref={afterRef} booking={b} kind="depois" title="Foto de depois" hint="Tire com o carro pronto, do mesmo ângulo da primeira. Vai junto com o aviso de carro pronto." onBusy={setShooting} />}
      {stage === 'pagar' && <Charge b={b} s={s} role={role} onPaid={onPaid} client={c} car={car} />}

      {stage !== 'pagar' && <section className="dest-card">
        <div className="dest-top">
          <div className="dest-who">
            <b>{c?.name || 'Cliente'}</b>
            <span className="muted num">{phoneMask(c?.phone)}</span>
          </div>
          <StatusPill status={b.status} />
        </div>
        <div className="dest-addr">
          <MapPin aria-hidden="true" />
          <div>
            <b>{b.address?.street}, {b.address?.number}</b>
            <span>{b.address?.district}{b.km != null ? ` · ${fmtKm(b.km)}` : ''}</span>
            {b.address?.ref && <span className="dest-ref"><Building2 aria-hidden="true" />{b.address.ref}</span>}
            {b.address?.water && <span className={`dest-water ${b.address.water}`}><Droplets aria-hidden="true" />{b.address.water === 'nossa' ? 'Sem torneira ou tomada: confirmar com o cliente' : 'Torneira e tomada no local'}</span>}
          </div>
        </div>
        <div className="dest-grid">
          <div><small>Serviço</small><b>{SERVICE.name}</b><span>{sizeInfo(b.size).name} · ~{b.minutes} min</span></div>
          <div><small>Carro</small><b>{car?.model || 'Carro'}</b><span>{[car?.color, car?.plate && plateMask(car.plate)].filter(Boolean).join(' · ') || '—'}</span></div>
          <div className="dest-money"><small>A cobrar</small><b className="num">{money(b.total)}</b><span>{b.payment?.method ? `Prefere ${b.payment.method}` : ''}</span></div>
        </div>
        {(extras.length > 0 || b.notes) && (
          <div className="dest-notes">
            {extras.map((e) => <span key={e} className="pill sun">{e}</span>)}
            {b.notes && <p><StickyNote aria-hidden="true" />{b.notes}</p>}
          </div>
        )}
        <div className="dest-contact">
          {c?.phone && <Button size="sm" variant="ghost" icon={Phone} href={telLink(c.phone)}>Ligar</Button>}
          {c?.phone && <Button size="sm" variant="ghost" icon={MessageCircle} href={waLink(c.phone, waMsg(stage, first, b))} target="_blank" rel="noopener">WhatsApp</Button>}
          {stage !== 'ir' && stage !== 'chegar' && <Button size="sm" variant="ghost" icon={Navigation} href={links.google} target="_blank" rel="noopener">Mapa</Button>}
        </div>
      </section>}

      {stage !== 'pagar' && (
        <div className={`street-action ${late ? 'nudge' : ''}`}>
          {askStart && (
            <div className="start-ask" role="dialog" aria-label="Quando a lavagem começou?">
              <b>Quando a lavagem começou?</b>
              <span>Vocês chegaram às {hhmm(b.arrivedAt)}, há {minutesLabel(Math.floor((Date.now() - arrived) / 60000))}.</span>
              <div className="start-ask-btns">
                <Button variant="aqua" loading={busy} onClick={() => startAt(0)}>Agora</Button>
                {agoOpts.map((m) => <Button key={m} variant="ghost" loading={busy} onClick={() => startAt(m)}>Há {m} min ({hhmm(new Date(Date.now() - m * 60000).toISOString())})</Button>)}
              </div>
            </div>
          )}
          {stage === 'ir' && (
            <>
              <Button variant="aqua" size="lg" block icon={Navigation} loading={busy} onClick={() => { go('a_caminho', 'Rota iniciada.'); window.open(links.google, '_blank', 'noopener') }}>Ir até o cliente</Button>
              <div className="sa-alt">
                <Button size="sm" variant="ghost" href={links.waze} target="_blank" rel="noopener" onClick={() => go('a_caminho', 'Rota iniciada.')}>Abrir no Waze</Button>
                {isIOS() && <Button size="sm" variant="ghost" href={links.apple} target="_blank" rel="noopener" onClick={() => go('a_caminho', 'Rota iniciada.')}>Apple Mapas</Button>}
              </div>
            </>
          )}
          {stage === 'chegar' && <Button variant="aqua" size="lg" block icon={MapPin} loading={busy} onClick={() => go('chegou', 'Chegada registrada.')}>Cheguei no local</Button>}
          {stage === 'iniciar' && (photos.antes
            ? !askStart && <Button variant="aqua" size="lg" block icon={Play} loading={busy} onClick={() => start('Serviço iniciado. Cronômetro rodando.')}>Iniciar serviço</Button>
            : <>
                <Button variant="aqua" size="lg" block icon={Camera} loading={shooting} onClick={() => beforeRef.current?.open()}>Tirar foto de antes</Button>
                {!askStart && <button type="button" className="link-btn sa-skip" disabled={busy || shooting} onClick={() => start('Serviço iniciado sem foto de antes.')}>Iniciar sem foto</button>}
              </>)}
          {stage === 'lavando' && (photos.depois
            ? <Button variant="good" size="lg" block icon={Flag} loading={busy} onClick={() => go('concluido', 'Serviço finalizado. Tempo registrado.')}>Finalizar serviço</Button>
            : <>
                <Button variant="good" size="lg" block icon={Camera} loading={shooting} onClick={() => afterRef.current?.open()}>Tirar foto de depois</Button>
                <button type="button" className="link-btn sa-skip" disabled={busy || shooting} onClick={() => go('concluido', 'Serviço finalizado sem foto de depois.')}>Finalizar sem foto</button>
              </>)}
          {!((stage === 'iniciar' && !photos.antes) || (stage === 'lavando' && !photos.depois)) && <p className="sa-note"><BellRing aria-hidden="true" />{stage === 'ir' ? 'Ao sair, o cliente recebe o aviso "estamos a caminho".' : stage === 'chegar' ? 'O cliente recebe o aviso de que a equipe chegou.' : stage === 'iniciar' ? 'O cronômetro começa e o cliente acompanha as etapas pelo app.' : 'O cliente recebe o aviso de carro pronto, com a foto.'}</p>}
        </div>
      )}
    </div>
  )
}

// Chegou e não iniciou: mostra há quanto tempo está no local e, passando de 10 min, lembra de iniciar
function StartNudge({ b, min, late }) {
  useEffect(() => {
    if (!late) return
    const k = `movacar-comecar-${b.id}`
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1') } catch { /* ignora */ }
    try { navigator.vibrate?.([220, 120, 220]) } catch { /* iPhone não vibra pelo site */ }
  }, [late, b.id])
  if (!b.arrivedAt) return null
  return (
    <motion.div className={`start-nudge ${late ? 'late' : ''}`} role="status" aria-live="polite" layout transition={{ duration: 0.25 }}>
      <span className="sn-ico"><Timer aria-hidden="true" /></span>
      <span className="grow">
        <b>{late ? 'Já começou a lavagem?' : min < 1 ? 'Chegada registrada agora' : `No local há ${minutesLabel(min)}`}</b>
        <small>{late ? `No local há ${minutesLabel(min)}. Terminando os vídeos, tire a foto de antes e toque em "Iniciar serviço": o tempo da lavagem só conta a partir daí.` : 'Gravou os vídeos? Tire a foto de antes e inicie o serviço.'}</small>
      </span>
    </motion.div>
  )
}

// Cabeçalho "de rota": mapa estilizado com o destino pulsando
function RouteHero({ b, stage, links }) {
  const now = useNow(30000)
  const [h, m] = b.start.split(':').map(Number)
  const at = new Date(); at.setHours(h, m, 0, 0)
  const diff = Math.round((at.getTime() - now) / 60000)
  const when = diff > 1 ? `em ${minutesLabel(diff)}` : diff >= -5 ? 'agora' : `${minutesLabel(-diff)} de atraso`
  return (
    <a className={`route-hero ${stage}`} href={links.google} target="_blank" rel="noopener" aria-label="Abrir rota no Google Maps">
      <svg className="rh-map" viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><pattern id="rh-grid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" fill="none" stroke="currentColor" strokeOpacity=".08" /></pattern></defs>
        <rect width="400" height="150" fill="url(#rh-grid)" />
        <path d="M-10 118 C 60 108, 90 64, 150 70 S 250 124, 300 88 S 360 34, 410 30" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="14" strokeLinecap="round" />
        <motion.path d="M22 112 C 70 104, 96 66, 150 70 S 250 124, 300 88 S 336 52, 330 46" fill="none" stroke="var(--aqua)" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 10"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }} />
        <circle cx="22" cy="112" r="7" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
      </svg>
      <span className="rh-pin" aria-hidden="true"><MapPin /></span>
      <div className="rh-info">
        <span>{stage === 'ir' ? 'Próximo destino' : 'A caminho'}</span>
        <b className="num">{b.start} · {when}</b>
      </div>
    </a>
  )
}

// ---------------------------------------------------------------- o que o cliente está vendo
// As etapas avançam pelo relógio: a equipe não precisa tocar em nada entre "Iniciar" e "Finalizar".
function ClientSees({ b }) {
  const now = useNow(15000)
  const p = washProgress(b, now)
  if (!p) return null
  return (
    <section className="client-sees" aria-label="O que o cliente vê no app">
      <div className="cs-head">
        <div><small>O cliente vê agora</small><b>{p.stage.name}</b></div>
        <span className="num">{p.index + 1} de {p.plan.length}</span>
      </div>
      <StageBar progress={p} />
    </section>
  )
}

// ---------------------------------------------------------------- cronômetro
function WashTimer({ b }) {
  const now = useNow(1000)
  const [open, setOpen] = useState(false)
  const [checks, setChecks] = useState([])
  const started = b.startedAt ? new Date(b.startedAt).getTime() : now
  const sec = (now - started) / 1000
  const est = (b.minutes || 60) * 60
  const pct = Math.min(1, sec / est)
  const over = sec > est
  const R = 88
  const C = 2 * Math.PI * R
  return (
    <section className={`wash-timer ${over ? 'over' : ''}`}>
      <div className="wt-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r={R} fill="none" stroke="var(--line-2)" strokeWidth="10" />
          <circle cx="100" cy="100" r={R} fill="none" stroke={over ? 'var(--sun)' : 'var(--aqua)'} strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 100 100)" style={{ transition: 'stroke-dashoffset 1s linear' }} />
        </svg>
        <div className="wt-center">
          <Timer aria-hidden="true" />
          <b className="num" aria-live="off">{clock(sec)}</b>
          <small>{over ? `passou ${minutesLabel(Math.round((sec - est) / 60))} da média` : `média ${minutesLabel(b.minutes)}`}</small>
        </div>
      </div>
      <div className="wt-side">
        <p><span className="muted">Começou às</span> <b className="num">{hhmm(b.startedAt)}</b></p>
        <button type="button" className="link-btn" onClick={() => setOpen(!open)} aria-expanded={open}><ListChecks aria-hidden="true" style={{ width: 16, verticalAlign: -3 }} /> Checklist ({checks.length}/{SERVICE.steps.length})</button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div className="job-checklist" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              {SERVICE.steps.map((st, k) => (
                <label key={st} className={`chk ${checks.includes(k) ? 'on' : ''}`}>
                  <input type="checkbox" checked={checks.includes(k)} onChange={() => setChecks(checks.includes(k) ? checks.filter((x) => x !== k) : [...checks, k])} />
                  <span className="chk-box" aria-hidden="true"><Check /></span>{st}
                </label>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- cobrança
const METHOD_ICON = { Pix: QrCode, 'Crédito': CreditCard, 'Débito': CreditCard, Dinheiro: Banknote }

function Charge({ b, s, role, onPaid, client, car }) {
  const toast = useToast()
  const st = s.settings
  const pref = b.payment?.method === 'Cartão' ? 'Crédito' : CHARGE_METHODS.includes(b.payment?.method) ? b.payment.method : 'Pix'
  const [method, setMethod] = useState(pref)
  const [copied, setCopied] = useState('')
  const split = splitFor(s, b, method)
  const pixErr = pixKeyError(st.pixKey, st.pixKeyType)
  const staticCode = useMemo(() => (pixErr ? '' : pixPayload({ key: st.pixKey, type: st.pixKeyType, name: st.pixName, city: st.pixCity, amount: b.total, txid: b.code })), [pixErr, st.pixKey, st.pixKeyType, st.pixName, st.pixCity, b.total, b.code])

  // Pix pelo Mercado Pago: QR com o valor e "Pago" sozinho quando o cliente paga.
  // Se o Mercado Pago falhar, cai no QR da chave (confirmação na mão).
  const pixAuto = REMOTE && st.pixAuto !== false
  const PIX_KEY = `movacar-mppix-${b.id}`
  const [mpPix, setMpPix] = useState(() => { try { const v = JSON.parse(sessionStorage.getItem(PIX_KEY) || 'null'); return v && v.total === b.total ? v : null } catch { return null } })
  const [pixState, setPixState] = useState(mpPix ? 'ready' : 'idle') // idle | loading | ready | error
  useEffect(() => {
    if (method !== 'Pix' || !pixAuto || pixState === 'loading' || pixState === 'error' || (mpPix && mpPix.total === b.total)) return
    setPixState('loading')
    createMpPix(b.id).then((r) => {
      if (!r?.qr) throw new Error('sem qr')
      const v = { id: r.id, qr: r.qr, total: b.total }
      setMpPix(v); setPixState('ready')
      try { sessionStorage.setItem(PIX_KEY, JSON.stringify(v)) } catch { /* ignora */ }
    }).catch(() => setPixState('error'))
  }, [method, pixAuto, b.total, pixState]) // eslint-disable-line
  const autoPix = pixAuto && pixState === 'ready' && mpPix
  const code = autoPix ? mpPix.qr : staticCode
  const pixPaid = useRef(false)
  useEffect(() => {
    if (method !== 'Pix' || !autoPix) return
    const tick = async () => {
      if (pixPaid.current || document.visibilityState !== 'visible') return
      try {
        const r = await mpPixStatus(b.id, mpPix.id)
        if (r?.status === 'approved' && !pixPaid.current) {
          pixPaid.current = true
          try { sessionStorage.removeItem(PIX_KEY) } catch { /* ignora */ }
          registerPayment(b.id, 'Pix', { mpPaymentId: mpPix.id, fee: r.fee })
          toast(`Pix de ${money(r.amount)} recebido.`)
          onPaid({ id: b.id, total: b.total, method: 'Pix', split: { ...splitFor(s, b, 'Pix'), fee: r.fee }, minutes: b.workMinutes, role })
        } else if (r?.status === 'cancelled' || r?.status === 'expired') {
          try { sessionStorage.removeItem(PIX_KEY) } catch { /* ignora */ }
          setMpPix(null); setPixState('idle')
        }
      } catch { /* sem conexão: tenta de novo no próximo ciclo */ }
    }
    tick()
    const t = setInterval(tick, 3000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [method, autoPix, mpPix?.id]) // eslint-disable-line
  const copy = async (txt, what) => {
    try { await navigator.clipboard.writeText(txt); setCopied(what); setTimeout(() => setCopied(''), 1800) } catch { toast('Não deu para copiar. Selecione o texto e copie.') }
  }
  const pay = () => {
    registerPayment(b.id, method)
    if (role === 'admin') toast(`Recebido ${money(b.total)} no ${method}.`, { action: { label: 'Desfazer', onClick: () => undoPayment(b.id) } })
    onPaid({ id: b.id, total: b.total, method, split, minutes: b.workMinutes, role })
  }
  // Cartão: copia o valor e abre o Tap do Mercado Pago (veja src/lib/mpTap.js).
  // Ao voltar para o app, conferimos no Mercado Pago e damos "Pago" sozinhos.
  const WAIT_KEY = `movacar-mp-espera-${b.id}`
  const [since, setSince] = useState(() => { try { return sessionStorage.getItem(WAIT_KEY) || '' } catch { return '' } })
  const [checking, setChecking] = useState(false)
  const [lastCheck, setLastCheck] = useState(null) // null | 'nada' | 'erro'
  const startWait = () => {
    const t = new Date().toISOString()
    setSince(t); setLastCheck(null)
    try { sessionStorage.setItem(WAIT_KEY, t) } catch { /* ignora */ }
  }
  const stopWait = () => { setSince(''); try { sessionStorage.removeItem(WAIT_KEY) } catch { /* ignora */ } }
  const goMp = async (url) => {
    try { await navigator.clipboard.writeText(csvMoney(b.total)) } catch { /* segue mesmo sem copiar */ }
    startWait()
    toast(`Valor ${money(b.total)} copiado. Depois de cobrar, volte para cá: a gente confirma sozinho.`)
    window.location.href = url
  }
  const check = async (manual) => {
    if (checking) return
    setChecking(true)
    try {
      const r = await findMpPayment(b.id, since || new Date(Date.now() - 30 * 60e3).toISOString())
      if (r?.found) {
        const p = r.payment
        stopWait()
        registerPayment(b.id, p.method, { mpPaymentId: p.id, fee: p.fee, installments: p.installments })
        toast(`Aprovado no Mercado Pago: ${money(p.amount)} no ${p.method.toLowerCase()}${p.installments > 1 ? ` em ${p.installments}x` : ''}.`)
        onPaid({ id: b.id, total: b.total, method: p.method, split: { ...splitFor(s, b, p.method), fee: p.fee }, minutes: b.workMinutes, role })
        return
      }
      setLastCheck('nada')
      if (manual) toast(r?.demo ? 'Modo demonstração: não dá para conferir no Mercado Pago.' : `Ainda não achamos um pagamento de ${money(b.total)} aprovado no Mercado Pago.`)
    } catch {
      setLastCheck('erro')
      if (manual) toast('Não deu para falar com o Mercado Pago agora. Tente de novo ou toque em "Pago".')
    } finally { setChecking(false) }
  }
  // Enquanto espera: confere ao voltar para o app e a cada 4 s (por até 15 min)
  useEffect(() => {
    if (!since || method === 'Pix' || method === 'Dinheiro') return
    const onVis = () => { if (document.visibilityState === 'visible') check(false) }
    document.addEventListener('visibilitychange', onVis)
    onVis()
    const t = setInterval(() => {
      if (Date.now() - Date.parse(since) > 15 * 60e3) { clearInterval(t); return }
      if (document.visibilityState === 'visible') check(false)
    }, 4000)
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t) }
  }, [since, method]) // eslint-disable-line
  const tapUrl = mpChargeUrl({ amount: b.total, description: `Lavagem ${b.code || ''} ${client?.name?.split(' ')[0] || ''}`.trim(), method })
  const appUrl = mpAppUrl()
  const feePct = cardFeePct(st, method)
  const isPartnerJob = Boolean(b.partnerId)
  return (
    <section className="charge">
      <div className="charge-done">
        <CircleCheck aria-hidden="true" />
        <div>
          <b>Serviço finalizado · {client?.name?.split(' ')[0] || 'Cliente'}{car?.model ? ` · ${car.model}` : ''}</b>
          <span>Feito em <b className="num">{minutesLabel(b.workMinutes)}</b>{b.startedAt ? ` · ${hhmm(b.startedAt)}–${hhmm(b.finishedAt)}` : ''}</span>
        </div>
      </div>

      {!b.photos?.depois && <PhotoCapture booking={b} kind="depois" title="Faltou a foto de depois" hint="Ainda dá tempo: o cliente recebe no app assim que você enviar." />}

      <div className="charge-amount">
        <small>Valor a cobrar</small>
        <b className="num">{money(b.total)}</b>
      </div>

      <div className="method-grid" role="radiogroup" aria-label="Forma de pagamento">
        {CHARGE_METHODS.map((m) => {
          const Ico = METHOD_ICON[m]
          return (
            <button key={m} type="button" role="radio" aria-checked={method === m} className={`method ${method === m ? 'on' : ''}`} onClick={() => setMethod(m)}>
              {method === m && <motion.span layoutId="method-lens" className="method-lens" transition={spring} />}
              <Ico aria-hidden="true" /><span>{m}</span>
            </button>
          )
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={method} className="method-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
          {method === 'Pix' && pixAuto && (pixState === 'loading' || pixState === 'idle') && (
            <div className="mp-wait" role="status"><LoaderCircle aria-hidden="true" className="spin" /><span className="grow"><b>Gerando o Pix de {money(b.total)}…</b></span></div>
          )}
          {method === 'Pix' && pixAuto && pixState === 'error' && (
            <div className="banner sun"><TriangleAlert aria-hidden="true" /><span className="grow">Não deu para gerar o Pix pelo Mercado Pago agora. Use o QR abaixo e confirme o pagamento na mão.</span><Button size="sm" variant="ghost" onClick={() => setPixState('idle')}>Tentar de novo</Button></div>
          )}
          {method === 'Pix' && !(pixAuto && (pixState === 'loading' || pixState === 'idle')) && (!code ? (
            <div className="banner sun"><TriangleAlert aria-hidden="true" /><span className="grow">{role === 'admin' ? 'Cadastre a chave Pix da empresa em Configurações para gerar o QR Code com o valor.' : 'A chave Pix da empresa ainda não foi cadastrada. Avise a equipe.'}</span></div>
          ) : (
            <div className="pix-box">
              <PixQR value={code} label={`QR Code Pix de ${money(b.total)}`} />
              <div className="pix-side">
                <p>Peça para o cliente abrir o app do banco, escolher <b>Pix › Ler QR Code</b> e apontar a câmera. O valor de <b className="num">{money(b.total)}</b> já vem preenchido.</p>
                {autoPix && <p className="pix-auto"><LoaderCircle aria-hidden="true" className="spin" /> Assim que o Pix cair, a lavagem fica paga sozinha.</p>}
                <Button size="sm" variant="ghost" icon={copied === 'pix' ? Check : Copy} onClick={() => copy(code, 'pix')}>{copied === 'pix' ? 'Copiado!' : 'Copiar Pix copia e cola'}</Button>
                {client?.phone && <Button size="sm" variant="ghost" icon={Send} href={waLink(client.phone, code)} target="_blank" rel="noopener">Mandar o Pix no WhatsApp do cliente</Button>}
                <small className="muted">{autoPix ? 'Recebedor: Movacar, pelo Mercado Pago' : `Recebedor: ${st.pixName} · chave ${st.pixKeyType}`}</small>
              </div>
            </div>
          ))}
          {(method === 'Crédito' || method === 'Débito') && (
            <div className="card-box">
              <p>Cobre <b className="num">{money(b.total)}</b> no <b>{method.toLowerCase()}</b> pelo <b>Tap do Mercado Pago</b>. O valor já vai copiado: se a tela de cobrança abrir vazia, é só colar. Depois peça para o cliente encostar o cartão ou o celular atrás do seu.</p>
              {since && (
                <div className="mp-wait" role="status" aria-live="polite">
                  <LoaderCircle aria-hidden="true" className="spin" />
                  <span className="grow"><b>Aguardando o Mercado Pago</b><small>Cobrou no Tap? Volte para cá: assim que aparecer aprovado, damos "Pago" sozinhos.{lastCheck === 'erro' ? ' (sem conexão, tentando de novo)' : ''}</small></span>
                </div>
              )}
              {tapUrl ? (
                <div className="tap-actions">
                  <Button variant="aqua" size="lg" block icon={Smartphone} onClick={() => goMp(tapUrl)}>Cobrar {money(b.total)} no Tap</Button>
                  {appUrl && appUrl !== tapUrl && <Button size="sm" variant="ghost" onClick={() => goMp(appUrl)}>Só abrir o app do Mercado Pago</Button>}
                </div>
              ) : (
                <p className="muted">No celular, este botão abre o Mercado Pago com o valor. No computador, cobre pelo app no celular.</p>
              )}
              <div className="tap-row">
                <Button size="sm" variant="ghost" icon={copied === 'val' ? Check : Copy} onClick={() => copy(csvMoney(b.total), 'val')}>{copied === 'val' ? 'Valor copiado' : `Copiar valor ${money(b.total)}`}</Button>
                <Button size="sm" variant="ghost" icon={checking ? LoaderCircle : RefreshCw} onClick={() => check(true)} disabled={checking}>Conferir no Mercado Pago</Button>
              </div>
            </div>
          )}
          {method === 'Dinheiro' && <p className="muted">Receba {money(b.total)} em dinheiro e confira o troco.</p>}
        </motion.div>
      </AnimatePresence>

      <dl className="split">
        <div><dt>Cobrado do cliente</dt><dd className="num">{money(b.total)}</dd></div>
        {split.fee > 0 && <div><dt>Taxa da maquininha ({pct(feePct)})</dt><dd className="num neg">− {money(split.fee)}</dd></div>}
        {isPartnerJob && <div><dt>{role === 'partner' ? 'Seu repasse' : 'Repasse do parceiro'} ({pct(split.pct)})</dt><dd className="num">{role === 'partner' ? money(split.partner) : `− ${money(split.partner)}`}</dd></div>}
        {role === 'partner'
          ? <div className="hl"><dt>Você recebe</dt><dd className="num">{money(split.partner)}</dd></div>
          : <div className="hl"><dt>Fica para a empresa</dt><dd className="num">{money(split.company)}</dd></div>}
      </dl>

      {BRAND.googleReview && (
        <div className="review-ask">
          <Star aria-hidden="true" />
          <div className="grow">
            <b>Peça a avaliação no Google</b>
            <span>Com o carro pronto na frente do cliente. O link vai pelo WhatsApp.</span>
          </div>
          {client?.phone
            ? <Button size="sm" variant="ghost" icon={b.reviewAskedAt ? Check : MessageCircle} href={waLink(client.phone, reviewMsg(client))} target="_blank" rel="noopener" onClick={() => markReviewAsked(b)}>{b.reviewAskedAt ? 'Enviado' : 'Enviar'}</Button>
            : <Button size="sm" variant="ghost" icon={copied === 'rev' ? Check : Copy} onClick={() => copy(BRAND.googleReview, 'rev')}>{copied === 'rev' ? 'Copiado' : 'Copiar link'}</Button>}
        </div>
      )}

      <div className="street-action">
        <Button variant="good" size="lg" block icon={Wallet} onClick={pay}>Pago · {money(b.total)} no {method}</Button>
        <p className="sa-note">Toque só depois de ver o {method === 'Pix' ? 'Pix cair na conta' : method === 'Dinheiro' ? 'dinheiro na mão' : 'pagamento aprovado na maquininha'}. Em seguida abre o próximo cliente.</p>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- confirmação e próximo
function PaidFlash({ info, onDone, next, s }) {
  const b = s.bookings.find((x) => x.id === info.id)
  const client = b && clientById(s, b.clientId)
  // Com o cliente ainda ali, logo depois de pagar: é a melhor hora para pedir a avaliação.
  // Se ainda não foi pedida, a tela espera a equipe escolher; senão some sozinha.
  const [ask] = useState(() => canAskReview(client) && !b?.reviewAskedAt)
  useEffect(() => { if (ask) return; const t = setTimeout(onDone, 2200); return () => clearTimeout(t) }, []) // eslint-disable-line
  const nc = next && clientById(s, next.clientId)
  const first = client?.name?.split(' ')[0] || 'o cliente'
  return (
    <div className="page street">
      <motion.div className={`paid-flash ${ask ? 'asking' : ''}`} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={softSpring} onClick={ask ? undefined : onDone} role="status">
        <motion.span className="pf-check" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 16, delay: 0.1 }}><Check aria-hidden="true" /></motion.span>
        <h2>Pagamento registrado</h2>
        <p className="num">{money(info.total)} · {info.method}{info.minutes ? ` · serviço de ${minutesLabel(info.minutes)}` : ''}</p>
        {ask && (
          <motion.div className="pf-review" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.25 }}>
            <span className="pf-stars" aria-hidden="true">{[0, 1, 2, 3, 4].map((k) => <Star key={k} />)}</span>
            <b>Peça a avaliação para {first} agora</b>
            <span>Com o carro pronto na frente é a melhor hora de pedir. A mensagem e o link do Google já vão prontos no WhatsApp.</span>
            <Button variant="good" size="lg" block icon={MessageCircle} href={waLink(client.phone, reviewMsg(client))} target="_blank" rel="noopener" onClick={() => { markReviewAsked(b); setTimeout(onDone, 600) }}>Pedir avaliação no WhatsApp</Button>
            <button type="button" className="link-btn" onClick={onDone}>Agora não</button>
          </motion.div>
        )}
        <p className="pf-next">{next ? <>Próximo: <b className="num">{next.start}</b> · {nc?.name?.split(' ')[0] || 'Cliente'} · {next.address?.district}</> : 'Era o último de hoje.'}</p>
      </motion.div>
    </div>
  )
}

// ---------------------------------------------------------------- sem lavagens
function NoJobs({ s, role, scope }) {
  const t = today()
  const upcoming = s.bookings.filter((b) => b.date > t && b.status !== 'cancelado' && (role === 'partner' ? b.partnerId === s.session.id : scope === 'todas' || !b.partnerId)).sort(sortByDateTime)
  const n = upcoming[0]
  return (
    <div className="panel street-empty">
      <Car aria-hidden="true" />
      <h2>Nenhuma lavagem para hoje</h2>
      <p className="muted">{n ? `A próxima é ${relDay(n.date).toLowerCase()} às ${n.start}, em ${n.address?.district}.` : 'Quando houver agendamento para hoje, ele aparece aqui na ordem dos horários.'}</p>
    </div>
  )
}

// ---------------------------------------------------------------- resumo do dia
export function daySummary(jobs, s, role) {
  const done = jobs.filter((b) => b.status === 'concluido')
  const paid = done.filter(isPaid)
  const gross = paid.reduce((a, b) => a + b.total, 0)
  const fees = paid.reduce((a, b) => a + (Number(b.payment?.fee) || 0), 0)
  const txs = s.transactions.filter((x) => x.category === 'Repasse a parceiro' && done.some((b) => b.id === x.bookingId))
  const payouts = txs.reduce((a, x) => a + x.amount, 0)
  const work = done.reduce((a, b) => a + (Number(b.workMinutes) || 0), 0)
  const timed = done.filter((b) => b.workMinutes)
  const starts = done.map((b) => b.departedAt || b.arrivedAt || b.startedAt).filter(Boolean).sort()
  const ends = done.map((b) => b.finishedAt).filter(Boolean).sort()
  const journey = starts.length && ends.length ? Math.max(0, Math.round((new Date(ends[ends.length - 1]) - new Date(starts[0])) / 60000)) : null
  const byMethod = {}
  paid.forEach((b) => { byMethod[b.payment.method] = (byMethod[b.payment.method] || 0) + b.total })
  const mine = role === 'partner' ? payouts : gross - fees - payouts
  return { done, paid, gross, fees, payouts, work, avg: timed.length ? Math.round(work / timed.length) : null, journey, byMethod, mine, first: starts[0], last: ends[ends.length - 1] }
}

function DaySummary({ jobs, s, role }) {
  const d = daySummary(jobs, s, role)
  const unpaid = d.done.filter((b) => !isPaid(b))
  return (
    <div className="day-summary">
      <motion.div className="ds-hero" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
        <PartyPopper aria-hidden="true" className="ds-ico" />
        <span className="eyebrow">Lavagens encerradas por hoje</span>
        <h2 className="num">{money(d.mine)}</h2>
        <p>{role === 'partner' ? 'é o que você ganhou hoje' : 'ficou para a empresa hoje (já sem taxas e repasses)'}</p>
      </motion.div>
      <div className="stats ds-stats">
        <div className="stat"><span className="k"><Sparkles aria-hidden="true" />Lavagens</span><span className="v num">{d.done.length}</span><span className="s">de {jobs.length} marcadas</span></div>
        <div className="stat"><span className="k"><Wallet aria-hidden="true" />Recebido</span><span className="v num">{money(d.gross)}</span><span className="s">{Object.entries(d.byMethod).map(([k, v]) => `${k} ${money(v)}`).join(' · ') || '—'}</span></div>
        <div className="stat"><span className="k"><Timer aria-hidden="true" />Tempo lavando</span><span className="v num">{minutesLabel(d.work)}</span><span className="s">média {minutesLabel(d.avg)} por carro</span></div>
        <div className="stat"><span className="k"><Clock3 aria-hidden="true" />Jornada</span><span className="v num">{minutesLabel(d.journey)}</span><span className="s">{d.first ? `${hhmm(d.first)} até ${hhmm(d.last)}` : 'da 1ª saída à última entrega'}</span></div>
      </div>
      {role !== 'partner' && (d.fees > 0 || d.payouts > 0) && (
        <p className="muted ds-note">Taxas da maquininha: {money(d.fees)} · Repasses a parceiros: {money(d.payouts)}</p>
      )}
      {unpaid.length > 0 && <div className="banner sun"><TriangleAlert aria-hidden="true" /><span className="grow">{unpaid.length} lavagem(ns) finalizada(s) sem pagamento registrado.</span></div>}
      <div className="panel">
        <div className="panel-head"><h2>Hoje, carro a carro</h2></div>
        <div className="list">
          {d.done.map((b) => (
            <div key={b.id} className="li" style={{ cursor: 'default' }}>
              <span className="time-chip"><b className="num">{b.start}</b><small>{minutesLabel(b.workMinutes)}</small></span>
              <div className="li-main"><b className="truncate">{clientById(s, b.clientId)?.name || 'Cliente'}</b><small>{sizeInfo(b.size).name} · {b.address?.district}</small></div>
              <span className={`pill ${isPaid(b) ? 'good' : 'sun'}`}>{isPaid(b) ? b.payment.method : 'A receber'}</span>
              <b className="num">{money(b.total)}</b>
            </div>
          ))}
        </div>
      </div>
      <p className="muted" style={{ textAlign: 'center', fontSize: 14 }}>Tudo já está em Relatórios e no Financeiro.</p>
    </div>
  )
}
