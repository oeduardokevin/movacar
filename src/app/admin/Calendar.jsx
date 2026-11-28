import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronLeft, ChevronRight, CalendarPlus, CalendarDays, CalendarRange, Plus, Check } from 'lucide-react'
import { useStore, clientById, sizeInfo, STATUS, updateBooking } from '../../lib/store'
import { sortByDateTime, hoursFor } from '../../lib/schedule'
import { today, addDays, fromISODate, toISODate, toMin, toHHMM, monthName, WEEKDAYS_SHORT, dateLong, money0, pad } from '../../lib/format'
import { Button, Segmented, IconButton, useToast } from '../../components/ui'
import { NewBookingSheet, useBookingActions, useRowMenu } from './shared'
import { useDragReschedule, canDrag } from './useDragReschedule'
import './calendar.css'

const VIEWS = [{ value: 'dia', label: 'Dia' }, { value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mês' }, { value: 'ano', label: 'Ano' }]
// No celular: lista de compromissos (padrão), linha do tempo de 1 ou 3 dias e mês com a lista do dia.
const VIEWS_MOBILE = [{ value: 'lista', label: 'Lista' }, { value: 'dia', label: 'Dia' }, { value: '3dias', label: '3 dias' }, { value: 'mes', label: 'Mês' }]
const ALL_VIEWS = ['lista', 'dia', '3dias', 'semana', 'mes', 'ano']
// altura de 1 hora na linha do tempo: lavagens de 30 a 40 min precisam caber nome e horário
const hourHeight = (cols) => (cols === 1 ? 88 : 72)
const cap = (t) => t.replace(/^./, (c) => c.toUpperCase())
const endOf = (e) => toHHMM(toMin(e.start) + (e.minutes || 60))
const isPending = (e) => e.status !== 'concluido'

const mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 700px)') : null
function useIsMobile() {
  return useSyncExternalStore((f) => { mq?.addEventListener?.('change', f); return () => mq?.removeEventListener?.('change', f) }, () => Boolean(mq?.matches), () => false)
}
const startOfWeek = (iso) => { const d = fromISODate(iso); const wd = (d.getDay() + 6) % 7; return addDays(iso, -wd) }

function layoutDay(events) {
  // distribui eventos que se sobrepõem em colunas
  const sorted = [...events].sort((a, b) => toMin(a.start) - toMin(b.start))
  const cols = []
  const placed = sorted.map((e) => {
    const s = toMin(e.start), en = s + (e.minutes || 60)
    let c = cols.findIndex((end) => end <= s)
    if (c === -1) { c = cols.length; cols.push(en) } else cols[c] = en
    return { e, s, en, c }
  })
  return placed.map((p) => ({ ...p, n: Math.max(1, ...placed.filter((q) => q.s < p.en && p.s < q.en).map((q) => q.c + 1)) }))
}

export default function Calendar() {
  const s = useStore()
  const [params, setParams] = useSearchParams()
  const mobile = useIsMobile()
  const [rawView, setView] = useState(() => (ALL_VIEWS.includes(params.get('visao')) ? params.get('visao') : window.innerWidth <= 700 ? 'lista' : 'semana'))
  // cada tamanho de tela tem o seu conjunto de visões; ao redimensionar, cai na equivalente
  const view = mobile ? ({ semana: '3dias', ano: 'mes' }[rawView] || rawView) : ({ lista: 'semana', '3dias': 'semana' }[rawView] || rawView)
  const [weeks, setWeeks] = useState(4)
  const [onlyPending, setOnlyPending] = useState(false)
  const [cursor, setCursor] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(params.get('data') || '') ? params.get('data') : today()))
  useEffect(() => { if (params.get('visao') || params.get('data')) setParams({}, { replace: true }) }, []) // eslint-disable-line
  const bk = useBookingActions()
  const [preset, setPreset] = useState(null)
  const [dir, setDir] = useState(1)
  const events = useMemo(() => s.bookings.filter((b) => b.status !== 'cancelado'), [s.bookings])
  const byDate = useMemo(() => {
    const m = {}
    events.forEach((b) => { (m[b.date] ||= []).push(b) })
    Object.values(m).forEach((l) => l.sort(sortByDateTime))
    return m
  }, [events])
  // A grade cobre do dia que abre mais cedo ao que fecha mais tarde (ex.: sábado começa às 8h)
  const ownHours = Object.values(s.settings.dayHours || {})
  const minOpen = Math.min(s.settings.openHour, ...ownHours.map((x) => Number(x.open)))
  const maxClose = Math.max(s.settings.closeHour, ...ownHours.map((x) => Number(x.close)))

  const move = (n) => {
    setDir(n)
    const d = fromISODate(cursor)
    if (view === 'dia') setCursor(addDays(cursor, n))
    else if (view === '3dias') setCursor(addDays(cursor, 3 * n))
    else if (view === 'semana' || view === 'lista') setCursor(addDays(cursor, 7 * n))
    else if (view === 'mes') { d.setDate(1); d.setMonth(d.getMonth() + n); setCursor(toISODate(d)) }
    else { d.setFullYear(d.getFullYear() + n); setCursor(toISODate(d)) }
  }
  const cd = fromISODate(cursor)
  const title = view === 'dia' ? dateLong(cursor).replace(/^./, (c) => c.toUpperCase())
    : view === 'semana' ? (() => { const a = startOfWeek(cursor), b = addDays(a, 6); const A = fromISODate(a), B = fromISODate(b); return `${A.getDate()}${A.getMonth() !== B.getMonth() ? ' ' + monthName(A.getMonth(), true) : ''} – ${B.getDate()} ${monthName(B.getMonth(), true)} ${B.getFullYear()}` })()
    : view === 'mes' ? `${monthName(cd.getMonth())} ${cd.getFullYear()}`.replace(/^./, (c) => c.toUpperCase())
    : String(cd.getFullYear())
  const newAt = (date, time) => setPreset({ date, time })
  const toast = useToast()
  // Soltou uma lavagem arrastada em outro dia/horário
  const reschedule = (b, { date, start }) => {
    const prev = { date: b.date, start: b.start }
    updateBooking(b.id, { date, start })
    const st = toMin(start), en = st + (b.minutes || 60)
    const clash = (byDate[date] || []).find((o) => o.id !== b.id && toMin(o.start) < en && st < toMin(o.start) + (o.minutes || 60))
    const who = clash ? clientById(s, clash.clientId)?.name?.split(' ')[0] : ''
    toast(`Remarcado para ${dateLong(date).replace(/^./, (c) => c.toUpperCase())} às ${start}${clash ? ` · fica junto com ${who || 'outra lavagem'}` : ''}`,
      { duration: 7000, action: { label: 'Desfazer', onClick: () => updateBooking(b.id, prev) } })
  }
  const goToday = () => { setDir(cursor < today() ? 1 : -1); setCursor(today()) }
  const pick = (d) => { setDir(d < cursor ? -1 : 1); setCursor(d) }
  const gridDays = view === 'dia' ? [cursor] : view === '3dias' ? [cursor, addDays(cursor, 1), addDays(cursor, 2)] : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i))
  // ...e se estica para mostrar lavagens marcadas fora do expediente (a equipe pode agendar em qualquer horário)
  const shown = gridDays.flatMap((d) => byDate[d] || [])
  const openH = Math.max(0, Math.min(minOpen - 1, ...shown.map((b) => Math.floor(toMin(b.start) / 60))))
  const closeH = Math.min(24, Math.max(maxClose + 1, ...shown.map((b) => Math.ceil((toMin(b.start) + (b.minutes || 60)) / 60))))
  const stepName = view === 'mes' ? ['Mês anterior', 'Próximo mês'] : view === 'dia' ? ['Dia anterior', 'Próximo dia'] : view === '3dias' ? ['3 dias antes', '3 dias depois'] : ['Semana anterior', 'Próxima semana']
  const openDay = (d) => { setCursor(d); setView('dia') }
  // Botão direito em um espaço vazio ou no cabeçalho do dia
  const slotMenu = useRowMenu(({ date, time }) => [
    { title: dateLong(date).replace(/^./, (c) => c.toUpperCase()), sub: time ? `às ${time}` : `${byDate[date]?.length || 0} lavagens marcadas` },
    { label: time ? `Agendar às ${time}` : 'Novo agendamento neste dia', icon: CalendarPlus, onSelect: () => newAt(date, time || '') },
    view !== 'dia' && { label: 'Abrir este dia', icon: CalendarDays, onSelect: () => openDay(date) },
    view !== 'semana' && { label: 'Ver a semana', icon: CalendarRange, onSelect: () => { setCursor(date); setView('semana') } },
  ])

  return (
    <div className="page cal-page">
      {mobile ? (
        <div className="calm-head">
          <div className="calm-top">
            <h1 className="calm-title">{cap(monthName(cd.getMonth()))} <span className="num">{cd.getFullYear()}</span></h1>
            <div className="calm-nav">
              <IconButton icon={ChevronLeft} label={stepName[0]} onClick={() => move(-1)} />
              <IconButton icon={ChevronRight} label={stepName[1]} onClick={() => move(1)} />
              <button type="button" className="calm-today" onClick={goToday} disabled={cursor === today()}>Hoje</button>
            </div>
          </div>
          <div className="calm-seg"><Segmented options={VIEWS_MOBILE} value={view} onChange={setView} label="Visualização" /></div>
        </div>
      ) : (
        <div className="cal-head">
          <div className="hstack" style={{ gap: 6 }}>
            <IconButton icon={ChevronLeft} label="Anterior" onClick={() => move(-1)} />
            <IconButton icon={ChevronRight} label="Próximo" onClick={() => move(1)} />
            <Button size="sm" variant="ghost" onClick={goToday}>Hoje</Button>
            <h1 className="cal-title">{title}</h1>
          </div>
          <div className="page-actions">
            <Segmented options={VIEWS} value={view} onChange={(v) => { setView(v) }} label="Visualização" />
            <Button size="sm" icon={CalendarPlus} onClick={() => newAt(cursor, '')}>Agendar</Button>
          </div>
        </div>
      )}
      {mobile && view !== 'mes' && <WeekStrip cursor={cursor} byDate={byDate} onPick={pick} />}

      <AnimatePresence mode="wait" custom={dir}>
        <motion.div key={view + (view === 'dia' || view === '3dias' || view === 'lista' ? cursor : view === 'semana' ? startOfWeek(cursor) : view === 'mes' ? cursor.slice(0, 7) : cursor.slice(0, 4))}
          initial={{ opacity: 0, x: 24 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 * dir, transition: { duration: 0.12 } }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
          {view === 'lista' && (
            <AgendaList from={cursor} days={weeks * 7} byDate={byDate} s={s} onOpen={bk.open} bind={bk.bind} onNew={newAt} onDay={(d) => { setCursor(d); setView('dia') }} onlyPending={onlyPending} onTogglePending={() => setOnlyPending((v) => !v)} onMore={() => setWeeks((w) => w + 4)} />
          )}
          {(view === 'dia' || view === 'semana' || view === '3dias') && (
            <TimeGrid days={gridDays} byDate={byDate} s={s} openH={openH} closeH={closeH} onOpen={bk.open} bind={bk.bind} slotMenu={slotMenu} onNew={newAt} onDay={openDay} mobile={mobile} onMove={reschedule} />
          )}
          {view === 'mes' && (mobile
            ? <MonthMobile cursor={cursor} byDate={byDate} s={s} onOpen={bk.open} bind={bk.bind} onPick={setCursor} onNew={newAt} />
            : <MonthGrid cursor={cursor} byDate={byDate} s={s} onOpen={bk.open} bind={bk.bind} slotMenu={slotMenu} onDay={openDay} />)}
          {view === 'ano' && <YearGrid cursor={cursor} byDate={byDate} onMonth={(d) => { setCursor(d); setView('mes') }} />}
        </motion.div>
      </AnimatePresence>

      {mobile && <motion.button type="button" className="cal-fab" onClick={() => newAt(cursor, '')} aria-label="Novo agendamento" title="Novo agendamento" whileTap={{ scale: 0.92 }}><Plus aria-hidden="true" /></motion.button>}

      <div className={`legend-row ${mobile && (view === 'lista' || view === 'mes') ? 'is-hidden' : ''}`}>
        <span className="legend-tip only-desktop">Arraste uma lavagem para remarcar · botão direito para editar ou excluir</span>
        {['agendado', 'a_caminho', 'concluido'].map((k) => <span key={k}><i className={`ev-dot ${STATUS[k].tone}`} />{k === 'agendado' ? 'Agendado / confirmado' : k === 'a_caminho' ? 'Em andamento' : 'Concluído'}</span>)}
      </div>

      {bk.sheets}
      <NewBookingSheet open={Boolean(preset)} preset={preset} onClose={() => setPreset(null)} />
    </div>
  )
}

function TimeGrid({ days, byDate, s, openH, closeH, onOpen, bind, slotMenu, onNew, onDay, mobile, onMove }) {
  const HOUR_H = hourHeight(days.length)
  const hours = Array.from({ length: closeH - openH }, (_, i) => openH + i)
  const t = today()
  const scroller = useRef(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(i) }, [])
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const dnd = useDragReschedule({ scroller, openH, closeH, hourH: HOUR_H, onDrop: onMove })
  const dragId = dnd.drag?.e.id
  const evBody = (e, start = e.start) => {
    const cl = clientById(s, e.clientId)
    const car = cl?.cars?.find((x) => x.id === e.carId)
    return <><b className="truncate">{cl?.name || 'Cliente removido'}</b><small className="truncate num">{start} – {dnd.endAt(start, e)} · {car?.model || sizeInfo(e.size).name}</small></>
  }
  // ao abrir, leva a tela até a hora atual (se hoje estiver à vista) ou até a primeira lavagem
  const dayKey = days.join()
  useEffect(() => {
    const el = scroller.current?.querySelector('.tg-now') || scroller.current?.querySelector('.ev')
    if (!el) return undefined
    const id = setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'auto' }), 320)
    return () => clearTimeout(id)
  }, [dayKey])
  const timeAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const min = openH * 60 + Math.floor(((e.clientY - r.top) / HOUR_H) * 2) * 30
    return toHHMM(Math.max(openH * 60, Math.min(min, (closeH - 1) * 60))) // qualquer hora visível na grade
  }
  const onGridClick = (e, d) => {
    if (e.target.closest('.ev') || dnd.drag) return
    onNew(d, timeAt(e))
  }
  const onGridMenu = (e, d) => {
    if (e.target.closest('.ev')) return
    slotMenu({ date: d, time: timeAt(e) }).onContextMenu(e)
  }
  return (
    <div className={`tg card ${mobile ? 'is-mobile' : ''} ${days.length === 1 ? 'one' : ''}`} ref={scroller}>
      <div className="tg-inner" style={{ '--cols': days.length, '--hh': `${HOUR_H}px` }}>
        <div className="tg-headrow">
          <div className="tg-gutter" />
          {days.map((d) => {
            const dt = fromISODate(d)
            const count = byDate[d]?.length || 0
            return (
              <button key={d} type="button" className={`tg-dayhead ${d === t ? 'today' : ''}`} onClick={() => onDay(d)} {...slotMenu({ date: d })}>
                <small>{WEEKDAYS_SHORT[dt.getDay()]}</small><b className="num">{dt.getDate()}</b>
                {count > 0 && <em className="num">{count}</em>}
              </button>
            )
          })}
        </div>
        <div className="tg-body" style={{ height: hours.length * HOUR_H }}>
          <div className="tg-gutter">{hours.map((h) => <span key={h} style={{ top: (h - openH) * HOUR_H }} className="num">{pad(h)}:00</span>)}</div>
          {days.map((d) => {
            const closed = !s.settings.openDays.includes(fromISODate(d).getDay())
            const dh = hoursFor(s.settings, d)
            return (
              <div key={d} data-date={d} className={`tg-col ${closed ? 'closed' : ''} ${dnd.drag?.target?.date === d ? 'is-over' : ''}`} onClick={(e) => onGridClick(e, d)} onContextMenu={(e) => onGridMenu(e, d)} role="presentation">
                {hours.map((h) => <div key={h} className={`tg-hour ${h < dh.open || h >= dh.close ? 'off' : ''}`} style={{ top: (h - openH) * HOUR_H }} />)}
                {d === t && nowMin > openH * 60 && nowMin < closeH * 60 && <div className="tg-now" style={{ top: ((nowMin - openH * 60) / 60) * HOUR_H }} />}
                <AnimatePresence>
                  {dnd.drag?.target?.date === d && dnd.drag.phase === 'lift' && (
                    <motion.div key="drop" className="ev-drop" aria-hidden="true"
                      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, top: dnd.drag.target.top }} exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      transition={{ type: 'spring', stiffness: 600, damping: 40 }}
                      style={{ height: Math.max(30, (dnd.durOf(dnd.drag.e) / 60) * HOUR_H - 3) }}>
                      <span className="num">{dnd.drag.target.start} – {dnd.endAt(dnd.drag.target.start, dnd.drag.e)}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
                {layoutDay(byDate[d] || []).map(({ e, s: st, en, c, n }) => {
                  const cl = clientById(s, e.clientId)
                  const car = cl?.cars?.find((x) => x.id === e.carId)
                  const top = ((st - openH * 60) / 60) * HOUR_H
                  const h = Math.max(30, ((en - st) / 60) * HOUR_H - 3)
                  return (
                    <motion.button key={e.id} type="button" className={`ev ${STATUS[e.status].tone} ${e.status} ${canDrag(e) ? 'can-drag' : ''} ${dragId === e.id ? 'is-src' : ''}`} style={{ top, height: h, left: `calc(${(c / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` }}
                      onClick={() => onOpen(e.id)} {...dnd.handlers(e, bind(e))} whileHover={dragId ? undefined : { scale: 1.02 }} whileTap={canDrag(e) ? undefined : { scale: 0.97 }} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: dragId === e.id ? 0.4 : 1, scale: 1 }}
                      aria-description={canDrag(e) ? 'Arraste para remarcar' : undefined}>
                      <b className="truncate">{cl?.name || 'Cliente removido'}</b>
                      {h >= 40 && <small className="truncate num">{e.start} – {endOf(e)} · {car?.model || sizeInfo(e.size).name}</small>}
                      {h > 64 && <small className="truncate">{e.address.district} · {money0(e.total)}</small>}
                    </motion.button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      {dnd.ghost((e, tg) => evBody(e, tg?.start || e.start), (e) => STATUS[e.status].tone)}
    </div>
  )
}

// ---------------------------------------------------------------- celular: faixa da semana
function WeekStrip({ cursor, byDate, onPick }) {
  const start = startOfWeek(cursor)
  const t = today()
  return (
    <div className="ws-wrap"><div className="ws glass strong" role="group" aria-label="Dias da semana">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
        const dt = fromISODate(d)
        const n = byDate[d]?.length || 0
        const open = (byDate[d] || []).filter(isPending).length
        return (
          <button key={d} type="button" className={`ws-day ${d === cursor ? 'sel' : ''} ${d === t ? 'today' : ''}`} onClick={() => onPick(d)} aria-pressed={d === cursor} aria-label={`${cap(dateLong(d))}${n ? `, ${n} ${n === 1 ? 'lavagem' : 'lavagens'}` : ', sem lavagens'}`}>
            <small aria-hidden="true">{WEEKDAYS_SHORT[dt.getDay()]}</small>
            <b className="num" aria-hidden="true">{dt.getDate()}</b>
            <i className={n ? (open ? 'has' : 'has done') : ''} aria-hidden="true" />
          </button>
        )
      })}
    </div></div>
  )
}

// Cartão de uma lavagem (lista e mês no celular)
function EventCard({ e, s, onOpen, bind }) {
  const cl = clientById(s, e.clientId)
  const car = cl?.cars?.find((x) => x.id === e.carId)
  const paid = e.payment?.status === 'pago'
  const partner = e.partnerId ? s.partners.find((p) => p.id === e.partnerId)?.name?.split(' ')[0] : null
  return (
    <motion.button type="button" className={`ag-ev ${STATUS[e.status].tone} ${e.status}`} onClick={() => onOpen(e.id)} {...bind(e)} whileTap={{ scale: 0.98 }}>
      <span className="ag-ev-top"><b className="truncate">{cl?.name || 'Cliente removido'}</b><span className="num">{money0(e.total)}</span></span>
      <span className="ag-ev-sub"><span className="num">{e.start} – {endOf(e)}</span> · {car?.model || sizeInfo(e.size).name}{e.address?.district ? ` · ${e.address.district}` : ''}</span>
      <span className="ag-ev-tags">
        <span className="ag-st">{e.status === 'concluido' ? <Check aria-hidden="true" /> : <i aria-hidden="true" />}{STATUS[e.status].label}</span>
        {e.status === 'concluido' && <span className={paid ? 'ag-tag' : 'ag-tag due'}>{paid ? `Pago · ${e.payment.method}` : 'A receber'}</span>}
        {partner && <span className="ag-tag">Parceiro: {partner}</span>}
      </span>
    </motion.button>
  )
}

// ---------------------------------------------------------------- celular: lista de compromissos
function AgendaList({ from, days, byDate, s, onOpen, bind, onNew, onDay, onlyPending, onTogglePending, onMore }) {
  const t = today()
  const range = Array.from({ length: days }, (_, i) => addDays(from, i))
  const all = range.flatMap((d) => byDate[d] || [])
  const pending = all.filter(isPending).length
  const list = (d) => (byDate[d] || []).filter((e) => !onlyPending || isPending(e))
  // agrupa por semana: "Esta semana", "Próxima semana" ou o intervalo de datas
  const groups = []
  range.forEach((d) => {
    const w = startOfWeek(d)
    if (!groups.length || groups[groups.length - 1].w !== w) groups.push({ w, days: [] })
    groups[groups.length - 1].days.push(d)
  })
  const label = (w) => {
    const a = fromISODate(w), b = fromISODate(addDays(w, 6))
    const span = `${a.getDate()}${a.getMonth() !== b.getMonth() ? ` de ${monthName(a.getMonth(), true)}` : ''} a ${b.getDate()} de ${monthName(b.getMonth(), true)}`
    const tw = startOfWeek(t)
    return w === tw ? ['Esta semana', span] : w === addDays(tw, 7) ? ['Próxima semana', span] : w === addDays(tw, -7) ? ['Semana passada', span] : [span, '']
  }
  return (
    <div className="ag">
      <div className="ag-bar">
        <p><b className="num">{all.length}</b> {all.length === 1 ? 'lavagem' : 'lavagens'} em {days / 7} semanas{pending ? <> · <b className="num">{pending}</b> {pending === 1 ? 'pendente' : 'pendentes'}</> : ''}</p>
        <button type="button" className={`ag-filter ${onlyPending ? 'on' : ''}`} aria-pressed={onlyPending} onClick={onTogglePending}>{onlyPending && <Check aria-hidden="true" />}Só pendentes</button>
      </div>
      {groups.map((g) => {
        const shown = g.days.filter((d) => list(d).length > 0 || d === from)
        const [name, span] = label(g.w)
        return (
          <section key={g.w} className="ag-week" aria-label={name}>
            <h2 className="ag-range"><span>{name}</span>{span && <small>{span}</small>}</h2>
            {shown.length === 0 ? <p className="ag-none">{onlyPending ? 'Nada pendente' : 'Sem lavagens marcadas'}</p> : shown.map((d) => {
              const dt = fromISODate(d)
              const evs = list(d)
              return (
                <div key={d} className="ag-day">
                  <button type="button" className={`ag-date ${d === t ? 'today' : ''}`} onClick={() => onDay(d)} aria-label={`Abrir ${dateLong(d)} na linha do tempo`}>
                    <small>{WEEKDAYS_SHORT[dt.getDay()]}</small><b className="num">{dt.getDate()}</b>
                  </button>
                  <div className="ag-events">
                    {evs.length ? evs.map((e) => <EventCard key={e.id} e={e} s={s} onOpen={onOpen} bind={bind} />) : (
                      <div className="ag-free">
                        <span>{onlyPending && (byDate[d] || []).length ? 'Nada pendente neste dia' : d === t ? 'Nenhuma lavagem hoje' : 'Nenhuma lavagem neste dia'}</span>
                        <button type="button" className="link-btn" onClick={() => onNew(d, '')}>Agendar</button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </section>
        )
      })}
      <button type="button" className="ag-more" onClick={onMore}>Mostrar mais 4 semanas</button>
    </div>
  )
}

// ---------------------------------------------------------------- celular: mês com a lista do dia escolhido
function MonthMobile({ cursor, byDate, s, onOpen, bind, onPick, onNew }) {
  const d = fromISODate(cursor)
  const first = toISODate(new Date(d.getFullYear(), d.getMonth(), 1))
  const start = startOfWeek(first)
  const last = toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0))
  const rows = Math.ceil((Math.round((fromISODate(last) - fromISODate(start)) / 864e5) + 1) / 7)
  const cells = Array.from({ length: rows * 7 }, (_, i) => addDays(start, i))
  const t = today()
  const evs = byDate[cursor] || []
  return (
    <div className="mm-wrap">
      <div className="mm card">
        <div className="mm-head" aria-hidden="true">{['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((w) => <span key={w}>{w}</span>)}</div>
        <div className="mm-grid">
          {cells.map((c) => {
            const out = fromISODate(c).getMonth() !== d.getMonth()
            const list = byDate[c] || []
            return (
              <button key={c} type="button" className={`mm-cell ${out ? 'is-out' : ''} ${c === t ? 'today' : ''} ${c === cursor ? 'sel' : ''}`} onClick={() => onPick(c)} aria-pressed={c === cursor} aria-label={`${cap(dateLong(c))}${list.length ? `, ${list.length} ${list.length === 1 ? 'lavagem' : 'lavagens'}` : ''}`}>
                <b className="num" aria-hidden="true">{fromISODate(c).getDate()}</b>
                <span className="mm-dots" aria-hidden="true">{list.slice(0, 3).map((e) => <i key={e.id} className={`ev-dot ${STATUS[e.status].tone}`} />)}{list.length > 3 && <em className="num">+{list.length - 3}</em>}</span>
              </button>
            )
          })}
        </div>
      </div>
      <section className="mm-day" aria-live="polite">
        <h2>{cap(dateLong(cursor))}{cursor === t ? ' · hoje' : ''}</h2>
        {evs.length ? <div className="ag-events">{evs.map((e) => <EventCard key={e.id} e={e} s={s} onOpen={onOpen} bind={bind} />)}</div> : (
          <div className="ag-free"><span>Nenhuma lavagem neste dia</span><button type="button" className="link-btn" onClick={() => onNew(cursor, '')}>Agendar</button></div>
        )}
      </section>
    </div>
  )
}

function MonthGrid({ cursor, byDate, s, onOpen, bind, slotMenu, onDay }) {
  const d = fromISODate(cursor)
  const first = toISODate(new Date(d.getFullYear(), d.getMonth(), 1))
  const start = startOfWeek(first)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const t = today()
  return (
    <div className="mg card">
      <div className="mg-head">{['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((w) => <span key={w}>{w}</span>)}</div>
      <div className="mg-grid">
        {cells.map((c) => {
          const out = fromISODate(c).getMonth() !== d.getMonth()
          const list = byDate[c] || []
          return (
            <div key={c} className={`mg-cell ${out ? 'is-out' : ''} ${c === t ? 'today' : ''}`} onContextMenu={(e) => { if (!e.target.closest('.mg-ev')) slotMenu({ date: c }).onContextMenu(e) }}>
              <button type="button" className="mg-day num" onClick={() => onDay(c)} aria-label={`Abrir ${dateLong(c)}`}>{fromISODate(c).getDate()}</button>
              <div className="mg-evs">
                {list.slice(0, 3).map((e) => (
                  <button key={e.id} type="button" className={`mg-ev ${STATUS[e.status].tone}`} onClick={() => onOpen(e.id)} {...bind(e)}>
                    <i className={`ev-dot ${STATUS[e.status].tone}`} /><span className="num">{e.start}</span><span className="truncate mg-name">{clientById(s, e.clientId)?.name.split(' ')[0] || 'Cliente'}</span>
                  </button>
                ))}
                {list.length > 3 && <button type="button" className="mg-more" onClick={() => onDay(c)}>+{list.length - 3} mais</button>}
                {list.length > 0 && <span className="mg-count num">{list.length}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function YearGrid({ cursor, byDate, onMonth }) {
  const y = fromISODate(cursor).getFullYear()
  const t = today()
  return (
    <div className="yg">
      {Array.from({ length: 12 }, (_, m) => {
        const first = toISODate(new Date(y, m, 1))
        const start = startOfWeek(first)
        const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))
        const total = cells.filter((c) => fromISODate(c).getMonth() === m).reduce((a, c) => a + (byDate[c]?.length || 0), 0)
        return (
          <button key={m} type="button" className="yg-month card" onClick={() => onMonth(first)}>
            <div className="yg-title"><b>{monthName(m).replace(/^./, (c) => c.toUpperCase())}</b>{total > 0 && <span className="pill aqua num">{total}</span>}</div>
            <div className="yg-days">
              {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((w, i) => <span key={i} className="yg-w">{w}</span>)}
              {cells.map((c) => {
                const inM = fromISODate(c).getMonth() === m
                const n = inM ? byDate[c]?.length || 0 : 0
                return <span key={c} className={`yg-d num ${inM ? '' : 'is-out'} ${c === t ? 'today' : ''} ${n ? `h${Math.min(3, n)}` : ''}`}>{inM ? fromISODate(c).getDate() : ''}</span>
              })}
            </div>
          </button>
        )
      })}
    </div>
  )
}
