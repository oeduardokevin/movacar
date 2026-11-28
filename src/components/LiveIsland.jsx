// =====================================================================
//  Ilha ao vivo: a "Dynamic Island" do app da Movacar.
//  Recolhida, é uma pílula escura no topo com o que está acontecendo agora
//  (tempo de lavagem correndo, a caminho, no local, ✓ concluída, ou o
//  placar do dia). Tocando, abre o painel com etapa, previsão e o dia.
//  place="bar": dentro da barra do topo (celular). place="desk": no topo da tela (computador).
// =====================================================================
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Car, MapPin, CalendarClock, Route, ChevronRight } from 'lucide-react'
import { islandMode, elapsedClock, washProgress, describe } from '../lib/live'
import { hhmm, useNow } from '../lib/wash'
import { money, minutesLabel } from '../lib/format'
import './island.css'

const ease = [0.22, 1, 0.36, 1]
const pop = { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 }

// Anel de progresso da lavagem
function Ring({ pct = 0, size = 18 }) {
  const r = (size - 4) / 2
  const c = 2 * Math.PI * r
  return (
    <svg className="il-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="il-ring-bg" />
      <circle cx={size / 2} cy={size / 2} r={r} className="il-ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.02, Math.min(1, pct)))} />
    </svg>
  )
}

// ✓ desenhado na hora (símbolo de concluído)
function DoneMark({ size = 18 }) {
  return (
    <svg className="il-done" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" className="il-done-bg" />
      <path d="M7 12.5l3.2 3.2L17 9" className="il-done-tick" />
    </svg>
  )
}

function Segments({ p }) {
  return (
    <div className="il-segs" role="progressbar" aria-valuemin={0} aria-valuemax={p.plan.length} aria-valuenow={p.index + 1} aria-valuetext={`Etapa ${p.index + 1} de ${p.plan.length}: ${p.stage.name}`}>
      {p.plan.map((st, k) => {
        const fill = p.done || k < p.index ? 1 : k === p.index ? p.stagePct : 0
        return <span key={st.id} className={k === p.index && !p.done ? 'on' : ''} style={{ flexGrow: st.share }}><i style={{ transform: `scaleX(${fill})` }} /></span>
      })}
    </div>
  )
}

// O que aparece na pílula recolhida
function Compact({ mode, L, role, now, place }) {
  const b = L.live || L.flash
  const d = describe(L.s, b)
  if (mode === 'em_lavagem') {
    const p = washProgress(b, now)
    return (
      <>
        <Ring pct={p?.pct || 0} />
        <b className="il-clock num">{elapsedClock(b.startedAt, now)}</b>
        {role === 'client'
          ? place === 'desk' && <span className="il-sub truncate">Lavando · Etapa {(p?.index || 0) + 1} de {p?.plan.length || 4}</span>
          : <span className="il-sub truncate">{place === 'desk' ? `${d.name} · Etapa ${(p?.index || 0) + 1} de ${p?.plan.length || 4}` : d.name}</span>}
      </>
    )
  }
  if (mode === 'chegou') return <><MapPin aria-hidden="true" className="il-ic" /><b>No local</b><span className="il-sub num">{elapsedClock(b.arrivedAt, now)}</span></>
  if (mode === 'a_caminho') return role === 'client' ? <><Car aria-hidden="true" className="il-ic" /><b>A caminho</b></> : <><Car aria-hidden="true" className="il-ic" /><b>A caminho</b><span className="il-sub truncate">{d.name}</span></>
  if (mode === 'done') return <><DoneMark /><b>Pronto</b><span className="il-sub truncate">{b.workMinutes ? minutesLabel(b.workMinutes) : d.name}</span></>
  if (mode === 'day-done') return <><DoneMark /><b>Dia fechado</b><span className="il-sub num">{L.done}/{L.total}</span></>
  // próximo horário
  if (role === 'client') return <><CalendarClock aria-hidden="true" className="il-ic" /><b>Hoje</b><span className="il-sub num">às {L.next?.start}</span></>
  return (
    <>
      <CalendarClock aria-hidden="true" className="il-ic" />
      <b className="num">Hoje {L.done}/{L.total}</b>
      {L.next && <span className="il-sub num truncate">{L.next.start}{place === 'desk' ? ` · ${describe(L.s, L.next).name}` : ''}</span>}
    </>
  )
}

const LABEL = { em_lavagem: 'Lavando agora', chegou: 'No local', a_caminho: 'A caminho', done: 'Concluída', next: 'Hoje', 'day-done': 'Dia fechado' }

function Panel({ mode, L, role, now, onClose, id }) {
  const b = L.live || L.flash
  const d = describe(L.s, b)
  const team = role !== 'client'
  const p = mode === 'em_lavagem' ? washProgress(b, now) : null
  const list = L.jobs.slice(0, 6)
  return (
    <motion.div id={id} className="il-panel" role="dialog" aria-label="Agora na Movacar"
      initial={{ opacity: 0, y: -10, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96, transition: { duration: 0.14 } }} transition={pop}>
      <div className="il-head">
        <span className={`il-chip m-${mode}`}><i aria-hidden="true" />{LABEL[mode]}</span>
        {team && L.total > 0 && <span className="il-score num">{L.done} de {L.total} feitas hoje</span>}
      </div>

      {b && (
        <div className="il-job">
          <div className="il-who">
            <b className="truncate">{team ? d.name : d.car ? `Seu ${d.car}` : 'Seu carro'}{d.partner && team ? <small> · {d.partner}</small> : null}</b>
            <span className="truncate">{[team && d.car, d.place, `${b.start}`].filter(Boolean).join(' · ')}</span>
          </div>
          {mode === 'em_lavagem' && p && (
            <>
              <div className="il-big">
                <b className="num">{elapsedClock(b.startedAt, now)}</b>
                <span>{p.over ? 'Últimos detalhes' : `de ~${p.total} min`}</span>
              </div>
              <p className="il-stage"><span className="num">Etapa {p.index + 1} de {p.plan.length}</span> · {p.stage.name}</p>
              <Segments p={p} />
              <dl className="il-facts">
                <div><dt>Começou</dt><dd className="num">{hhmm(b.startedAt)}</dd></div>
                <div><dt>Previsão</dt><dd className="num">{p.over ? 'agora' : hhmm(p.eta)}</dd></div>
                <div><dt>Faltam</dt><dd className="num">{p.over ? '–' : `~${p.left} min`}</dd></div>
              </dl>
            </>
          )}
          {mode === 'chegou' && (
            <p className="il-note">No local há <b className="num">{minutesLabel(Math.floor((now - Date.parse(b.arrivedAt || now)) / 60000))}</b>.{team ? ' Tire a foto de antes e toque em "Iniciar serviço" para o tempo contar.' : ' Pode liberar o carro, por favor.'}</p>
          )}
          {mode === 'a_caminho' && (
            <p className="il-note">{b.departedAt ? <>Saiu às <b className="num">{hhmm(b.departedAt)}</b>. </> : null}Horário marcado: <b className="num">{b.start}</b>.</p>
          )}
          {mode === 'done' && (
            <div className="il-donebox">
              <DoneMark size={38} />
              <div><b>Lavagem concluída</b><span>{b.workMinutes ? `Feita em ${minutesLabel(b.workMinutes)}` : 'Tudo pronto'}{team ? ` · ${money(b.total)}` : ''}</span></div>
            </div>
          )}
        </div>
      )}

      {!b && role === 'client' && L.next && <p className="il-note">Sua lavagem é hoje às <b className="num">{L.next.start}</b>. Avisamos quando a equipe sair.</p>}

      {team && list.length > 0 && (
        <ol className="il-day" aria-label="Lavagens de hoje">
          {list.map((x) => {
            const st = x.status === 'concluido' ? 'done' : ['a_caminho', 'chegou', 'em_lavagem'].includes(x.status) ? 'live' : 'todo'
            return (
              <li key={x.id} className={`${st} ${b && x.id === b.id ? 'me' : ''}`}>
                <span className="il-dot" aria-hidden="true">{st === 'done' && <svg viewBox="0 0 24 24"><path d="M7 12.5l3.2 3.2L17 9" /></svg>}</span>
                <b className="num">{x.start}</b>
                <span className="truncate">{describe(L.s, x).name}{x.partnerId ? ' · parceiro' : ''}</span>
                <small className="num">{money(x.total)}</small>
              </li>
            )
          })}
          {L.jobs.length > list.length && <li className="more">+{L.jobs.length - list.length} no dia</li>}
        </ol>
      )}
      {team && L.total > 0 && <p className="il-sum"><span>Feito hoje</span><b className="num">{money(L.doneSum)}</b><span className="muted num">de {money(L.sum)}</span></p>}

      <Link to={team ? '/app/rua' : '/app/inicio'} className="il-cta" onClick={onClose}>
        {team ? <><Route aria-hidden="true" />Abrir o Modo rua</> : <>Acompanhar a lavagem</>}<ChevronRight aria-hidden="true" />
      </Link>
    </motion.div>
  )
}

export default function LiveIsland({ role, L, place = 'bar' }) {
  const mode = islandMode(L, role)
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const id = useId()
  const loc = useLocation()
  const fast = mode === 'em_lavagem' || mode === 'chegou'
  const now = useNow(fast ? 1000 : 30000, Boolean(mode))
  useEffect(() => { setOpen(false) }, [loc.pathname])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  if (!mode) return null
  const b = L.live || L.flash
  const said = mode === 'done' ? `Lavagem concluída${b ? ` de ${describe(L.s, b).name}` : ''}` : LABEL[mode]
  return (
    <div ref={wrap} className={`island place-${place} m-${mode} ${open ? 'is-open' : ''}`}>
      <motion.button layout type="button" className="il-pill" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={id}
        aria-label={`${said}. Toque para ${open ? 'fechar' : 'ver detalhes'}.`} transition={pop}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={mode} className="il-face" initial={{ opacity: 0, filter: 'blur(4px)', scale: 0.9 }} animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }} exit={{ opacity: 0, filter: 'blur(4px)', scale: 0.9 }} transition={{ duration: 0.26, ease }}>
            <Compact mode={mode} L={L} role={role} now={now} place={place} />
          </motion.span>
        </AnimatePresence>
      </motion.button>
      <span className="sr-only" aria-live="polite">{said}</span>
      <AnimatePresence>{open && <Panel mode={mode} L={L} role={role} now={now} onClose={() => setOpen(false)} id={id} />}</AnimatePresence>
    </div>
  )
}
