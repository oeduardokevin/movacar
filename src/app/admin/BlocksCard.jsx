// Folgas e bloqueios: fechar um dia inteiro ou só alguns horários de uma data (Configurações › Horários).
// Salva na hora, sem passar pela barra "alterações não salvas". O site e o app do cliente deixam de oferecer
// o que estiver bloqueado, e o servidor recusa (HORARIO_BLOQUEADO) se alguém tentar marcar mesmo assim.
// A equipe ainda consegue marcar num horário bloqueado pelo painel (com aviso), para encaixes combinados.
import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { CalendarRange, Trash2, Check, TriangleAlert, CalendarDays } from 'lucide-react'
import { useStore, updateSettings } from '../../lib/store'
import { blockOf, daySlotTimes, nextOpenDays } from '../../lib/schedule'
import { today, addDays, weekday, dateShort, dateLong, fromISODate } from '../../lib/format'
import { Button, Input, Segmented, useToast, spring } from '../../components/ui'

const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1)
const ACTIVE = (b) => b.status !== 'cancelado' && b.status !== 'concluido'

export default function BlocksCard() {
  const s = useStore()
  const toast = useToast()
  const st = s.settings
  const t = today()
  const keep = (blocks) => Object.fromEntries(Object.entries(blocks || {}).filter(([d]) => d >= t)) // descarta datas que já passaram

  const quick = useMemo(() => nextOpenDays(s, 7, { team: true }).filter((d) => d >= t), [st, t]) // eslint-disable-line
  const [date, setDate] = useState(() => quick.find((d) => d > t) || addDays(t, 1))
  const saved = blockOf(st, date)
  const [mode, setMode] = useState(saved && !saved.all ? 'times' : 'all')
  const [times, setTimes] = useState(saved?.times || [])
  const [note, setNote] = useState(saved?.note || '')

  const pick = (d) => {
    if (!d) return
    const b = blockOf(st, d)
    setDate(d); setMode(b && !b.all ? 'times' : 'all'); setTimes(b?.times || []); setNote(b?.note || '')
  }
  const isOpenDay = date && st.openDays.includes(fromISODate(date).getDay())
  const base = useMemo(() => (date && isOpenDay ? daySlotTimes(s, date) : []), [s, date, isOpenDay])
  const toggle = (h) => setTimes((x) => (x.includes(h) ? x.filter((y) => y !== h) : [...x, h].sort()))
  // lavagens já marcadas que caem no que vai ser bloqueado (o bloqueio não cancela nada)
  const clashes = s.bookings.filter((b) => b.date === date && ACTIVE(b) && (mode === 'all' || times.includes(b.start)))
  const nameOf = (b) => s.clients.find((c) => c.id === b.clientId)?.name?.split(' ')[0] || b.contactName || 'cliente'

  const upcoming = Object.keys(st.blocks || {}).filter((d) => d >= t && blockOf(st, d)).sort()
  const same = saved && saved.all === (mode === 'all') && (mode === 'all' || saved.times.join() === times.join()) && saved.note === note.trim()

  const apply = () => {
    if (!date || date < t) return toast('Escolha uma data de hoje em diante.')
    if (mode === 'times' && !times.length) return toast('Toque nos horários que você quer bloquear.')
    const entry = mode === 'all' ? { all: true, note: note.trim() } : { times: [...times].sort(), note: note.trim() }
    updateSettings({ blocks: { ...keep(st.blocks), [date]: entry } })
    toast(mode === 'all' ? `${cap(dateLong(date))} bloqueado o dia inteiro.` : `${times.length === 1 ? 'Horário bloqueado' : `${times.length} horários bloqueados`} em ${dateShort(date)}.`)
  }
  const remove = (d) => {
    const next = keep(st.blocks)
    delete next[d]
    updateSettings({ blocks: next })
    if (d === date) { setMode('all'); setTimes([]); setNote('') }
    toast(`${cap(dateLong(d))} liberado de novo para os clientes.`)
  }

  return (
    <div className="panel set-card pad blk">
      <div className="set-card-head">
        <span><CalendarRange aria-hidden="true" /><b>Folgas e bloqueios</b></span>
        {upcoming.length > 0 && <span className="pill sun">{upcoming.length} {upcoming.length === 1 ? 'data bloqueada' : 'datas bloqueadas'}</span>}
      </div>
      <p className="blk-help">Feche um dia inteiro ou só alguns horários de uma data. Os clientes deixam de ver esses horários no site e no app. Salva na hora.</p>

      <div className="blk-days" role="radiogroup" aria-label="Data">
        {quick.map((d) => {
          const b = blockOf(st, d)
          return (
            <button key={d} type="button" role="radio" aria-checked={date === d} className={`blk-day ${date === d ? 'sel' : ''} ${b ? (b.all ? 'off' : 'part') : ''}`} onClick={() => pick(d)}>
              <small>{d === t ? 'hoje' : d === addDays(t, 1) ? 'amanhã' : weekday(d, true)}</small>
              <b className="num">{dateShort(d)}</b>
              {b && <i aria-label={b.all ? 'dia bloqueado' : 'horários bloqueados'} />}
            </button>
          )
        })}
        <label className={`blk-day other ${date && !quick.includes(date) ? 'sel' : ''}`}>
          <CalendarDays aria-hidden="true" />
          <small>{date && !quick.includes(date) ? dateShort(date) : 'outra data'}</small>
          <input type="date" min={t} value={date} onClick={(e) => { try { e.currentTarget.showPicker?.() } catch { /* navegador sem showPicker */ } }} onChange={(e) => pick(e.target.value)} aria-label="Escolher outra data" />
        </label>
      </div>

      <div className="blk-body">
        <p className="blk-date"><b>{cap(dateLong(date))}</b>{saved && <span className={`pill ${saved.all ? 'bad' : 'sun'}`}>{saved.all ? 'Dia bloqueado' : `${saved.times.length} bloqueado${saved.times.length > 1 ? 's' : ''}`}</span>}</p>
        {!isOpenDay ? (
          <p className="blk-note">Esse dia da semana já é fechado para os clientes (Dias de atendimento, logo abaixo).</p>
        ) : (
          <>
            <Segmented label="O que bloquear" value={mode} onChange={setMode} options={[{ value: 'all', label: 'Dia inteiro' }, { value: 'times', label: 'Só alguns horários' }]} />
            <AnimatePresence initial={false}>
              {mode === 'times' && (
                <motion.div key="times" className="blk-times-wrap" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring}>
                  {base.length === 0 ? <p className="blk-note">Não sobrou nenhum horário nesse dia.</p> : (
                    <div className="blk-times" role="group" aria-label="Horários para bloquear">
                      {base.map((h) => (
                        <button key={h} type="button" aria-pressed={times.includes(h)} className={`blk-time num ${times.includes(h) ? 'on' : ''}`} onClick={() => toggle(h)}>
                          {h}{times.includes(h) && <Check aria-hidden="true" />}
                        </button>
                      ))}
                    </div>
                  )}
                  <small className="blk-note">Toque nos horários em que vocês não podem atender.</small>
                </motion.div>
              )}
            </AnimatePresence>
            <Input label="Motivo (só a equipe vê, opcional)" value={note} maxLength={60} placeholder="Ex.: consulta médica, feriado, carro na oficina" onChange={(e) => setNote(e.target.value)} />
            {clashes.length > 0 && (
              <div className="banner sun" role="status">
                <TriangleAlert aria-hidden="true" />
                <span className="grow">Já tem lavagem marcada: {clashes.map((b) => `${b.start} (${nameOf(b)})`).join(', ')}. O bloqueio não cancela nada; remarque ou cancele pela agenda.</span>
              </div>
            )}
            <div className="blk-actions">
              {saved && <Button variant="ghost" size="sm" icon={Trash2} onClick={() => remove(date)}>Desbloquear</Button>}
              <Button size="sm" icon={Check} onClick={apply} disabled={same || (mode === 'times' && !times.length)}>{saved ? 'Salvar bloqueio' : mode === 'all' ? 'Bloquear o dia' : 'Bloquear horários'}</Button>
            </div>
          </>
        )}
      </div>

      {upcoming.length > 0 && (
        <ul className="blk-list" aria-label="Datas bloqueadas">
          {upcoming.map((d) => {
            const b = blockOf(st, d)
            return (
              <li key={d}>
                <button type="button" className="blk-li" onClick={() => pick(d)}>
                  <b>{cap(weekday(d, true))}, {dateShort(d)}</b>
                  <span>{b.all ? 'Dia inteiro' : b.times.join(' · ')}{b.note ? ` · ${b.note}` : ''}</span>
                </button>
                <button type="button" className="blk-x" onClick={() => remove(d)} aria-label={`Desbloquear ${dateLong(d)}`}><Trash2 aria-hidden="true" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
