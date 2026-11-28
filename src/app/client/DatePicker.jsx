import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Sheet, Segmented } from '../../components/ui'
import { availableSlots, firstBookableDay, lastBookableDay, dayIsOpen } from '../../lib/schedule'
import { toISODate, fromISODate, monthName, dateLong, pad } from '../../lib/format'

// "Outra data": calendário para escolher qualquer dia aberto da agenda, com visão do mês e do ano.
// Segue as mesmas regras da tira de dias: só dias em que atendemos, dentro do período liberado e com horário livre.

const WD_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const WD_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const ym = (y, m) => y * 12 + m
const cap = (t) => t.replace(/^./, (c) => c.toUpperCase())

// Semanas do mês, começando no domingo (null = casa vazia)
function monthCells(y, m) {
  const first = new Date(y, m, 1).getDay()
  const total = new Date(y, m + 1, 0).getDate()
  const cells = Array(first).fill(null)
  for (let d = 1; d <= total; d++) cells.push(`${y}-${pad(m + 1)}-${pad(d)}`)
  while (cells.length % 7) cells.push(null)
  return cells
}

export default function DatePicker({ open, onClose, state, minutes, date, time, onPick }) {
  const first = firstBookableDay(state)
  const last = lastBookableDay()
  const f = fromISODate(first)
  const l = fromISODate(last)
  const minYM = ym(f.getFullYear(), f.getMonth())
  const maxYM = ym(l.getFullYear(), l.getMonth())

  const [view, setView] = useState('mes')
  const [cur, setCur] = useState(minYM)
  const [dir, setDir] = useState(1)
  const [day, setDay] = useState('')

  // Ao abrir: parte da data já escolhida ou do primeiro mês com vaga
  useEffect(() => {
    if (!open) return
    const base = date && date >= first && date <= last ? fromISODate(date) : f
    setCur(Math.min(maxYM, Math.max(minYM, ym(base.getFullYear(), base.getMonth()))))
    setDay(date && date >= first && date <= last ? date : '')
    setView('mes')
    setDir(1)
  }, [open]) // eslint-disable-line

  // Quantos horários livres tem cada dia do período (uma conta só, usada pelas duas visões)
  const free = useMemo(() => {
    if (!open) return {}
    const out = {}
    const end = fromISODate(last)
    for (let d = fromISODate(first); d <= end; d.setDate(d.getDate() + 1)) {
      const iso = toISODate(d)
      if (dayIsOpen(state, iso)) out[iso] = availableSlots(state, iso, minutes).length
    }
    return out
  }, [open, state, minutes, first, last])

  const y = Math.floor(cur / 12)
  const m = cur % 12
  const cells = useMemo(() => monthCells(y, m), [y, m])
  const slots = useMemo(() => (day ? availableSlots(state, day, minutes) : []), [state, day, minutes])
  const months = useMemo(() => Array.from({ length: maxYM - minYM + 1 }, (_, k) => minYM + k), [minYM, maxYM])

  const go = (n) => { const next = Math.min(maxYM, Math.max(minYM, n)); if (next === cur) return; setDir(next > cur ? 1 : -1); setCur(next) }
  const openMonth = (n) => { setDir(n >= cur ? 1 : -1); setCur(n); setView('mes') }
  const pick = (h) => { onPick(day, h); onClose() }
  const monthFree = (n) => monthCells(Math.floor(n / 12), n % 12).filter((iso) => iso && free[iso] > 0).length

  return (
    <Sheet open={open} onClose={onClose} title="Escolher outra data">
      <div className="dp">
        <div className="dp-top">
          <Segmented options={[{ value: 'mes', label: 'Mês' }, { value: 'ano', label: 'Ano' }]} value={view} onChange={setView} label="Como ver o calendário" />
          {view === 'mes' && (
            <div className="dp-nav">
              <button type="button" className="dp-arrow" onClick={() => go(cur - 1)} disabled={cur <= minYM} aria-label="Mês anterior"><ChevronLeft aria-hidden="true" /></button>
              <button type="button" className="dp-title" onClick={() => setView('ano')} aria-label={`${cap(monthName(m))} de ${y}. Ver o ano inteiro`}><b>{cap(monthName(m))}</b> <span className="num">{y}</span></button>
              <button type="button" className="dp-arrow" onClick={() => go(cur + 1)} disabled={cur >= maxYM} aria-label="Próximo mês"><ChevronRight aria-hidden="true" /></button>
            </div>
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {view === 'mes' ? (
            <motion.div key="mes" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
              <div className="dp-week" aria-hidden="true">{WD_INITIALS.map((w, k) => <span key={k}>{w}</span>)}</div>
              <div className="dp-stage">
                <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                  <motion.div key={cur} className="dp-grid" custom={dir}
                    initial={{ opacity: 0, x: dir * 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -28 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
                    {cells.map((iso, k) => {
                      if (!iso) return <span key={`e${k}`} className="dp-cell empty" />
                      const n = free[iso]
                      const dt = fromISODate(iso)
                      const off = !(n > 0)
                      const why = n === 0 ? 'lotado' : n == null ? 'sem atendimento' : `${n} ${n === 1 ? 'horário livre' : 'horários livres'}`
                      return (
                        <button key={iso} type="button" className={`dp-cell ${day === iso ? 'sel' : ''} ${n === 0 ? 'full' : ''}`} disabled={off} aria-pressed={day === iso}
                          aria-label={`${WD_NAMES[dt.getDay()]}, ${dt.getDate()} de ${monthName(dt.getMonth())}: ${why}`} onClick={() => setDay(iso)}>
                          <span className="num">{dt.getDate()}</span>
                          {!off && <i aria-hidden="true" />}
                        </button>
                      )
                    })}
                  </motion.div>
                </AnimatePresence>
              </div>
              <p className="dp-legend"><span><i className="ok" />Com horário</span><span><i className="no" />Lotado ou sem atendimento</span></p>

              <div className="dp-slots" aria-live="polite">
                {!day ? <p className="muted">Toque em um dia para ver os horários livres.</p> : (
                  <>
                    <span className="field-label">{cap(dateLong(day))}</span>
                    {slots.length === 0 ? <p className="muted">Sem horários neste dia. Escolha outro.</p> : (
                      <div className="slots" role="group" aria-label="Horários livres">
                        {slots.map((h, k) => (
                          <motion.button key={h} type="button" aria-pressed={day === date && time === h} className={`slot num ${day === date && time === h ? 'sel' : ''}`} onClick={() => pick(h)}
                            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.02 }} whileTap={{ scale: 0.94 }}>{h}</motion.button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div key="ano" className="dp-year" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
              {months.map((n, k) => {
                const yy = Math.floor(n / 12), mm = n % 12
                const count = monthFree(n)
                const showYear = k === 0 || mm === 0
                return (
                  <button key={n} type="button" className={`dp-month ${n === cur ? 'cur' : ''}`} disabled={!count} onClick={() => openMonth(n)}
                    aria-label={`${cap(monthName(mm))} de ${yy}: ${count ? `${count} ${count === 1 ? 'dia com horário' : 'dias com horário'}` : 'sem horários'}`}>
                    <span className="dp-month-head"><b>{cap(monthName(mm))}</b>{showYear && <small className="num">{yy}</small>}</span>
                    <span className="dp-mini" aria-hidden="true">
                      {monthCells(yy, mm).map((iso, j) => <i key={j} className={!iso ? 'e' : free[iso] > 0 ? 'ok' : ''}>{iso ? Number(iso.slice(8)) : ''}</i>)}
                    </span>
                    <em>{count ? `${count} ${count === 1 ? 'dia livre' : 'dias livres'}` : 'Sem horários'}</em>
                  </button>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Sheet>
  )
}
