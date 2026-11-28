import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Link } from 'react-router-dom'
import { MapPin, Navigation, MessageCircle, Car, Check, Sparkles, Wallet, Route, ShoppingCart, ChevronRight } from 'lucide-react'
import { useStore, clientById, sizeInfo, setBookingStatus, registerPayment, STATUS, STATUS_FLOW, myProducts, needsBuying } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, money0, today, relDay, dateShort, weekday, pct } from '../../lib/format'
import { SERVICE, CHARGE_METHODS, BRAND } from '../../config'
import { Button, StatusPill, Empty, Segmented, useToast, spring } from '../../components/ui'
import { waLink, monthKey, sumBy } from '../admin/shared'

const NEXT = { agendado: 'Aceitar', confirmado: 'Estou a caminho', a_caminho: 'Cheguei no local', chegou: 'Começar lavagem', em_lavagem: 'Finalizar lavagem' }

function JobCard({ b, s }) {
  const toast = useToast()
  const c = clientById(s, b.clientId)
  const car = c?.cars?.find((x) => x.id === b.carId)
  const [checks, setChecks] = useState([])
  const [method, setMethod] = useState(CHARGE_METHODS.includes(b.payment.method) ? b.payment.method : b.payment.method === 'Cartão' ? 'Crédito' : 'Pix')
  const idx = STATUS_FLOW.indexOf(b.status)
  const next = idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null
  const maps = b.address.lat ? `https://www.google.com/maps/dir/?api=1&destination=${b.address.lat},${b.address.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.address.street} ${b.address.number} ${b.address.district} ${b.address.city || ''} MG`)}`
  const allChecked = checks.length === SERVICE.steps.length
  return (
    <motion.article layout className="job panel" transition={spring}>
      <div className="job-head">
        <div className="time-chip"><b className="num">{b.start}</b><small>{relDay(b.date).slice(0, 8)}</small></div>
        <div className="li-main grow" style={{ display: 'flex', flexDirection: 'column' }}>
          <b>{c?.name?.split(' ')[0]} · {car?.model || 'Carro'} ({sizeInfo(b.size).name})</b>
          <small className="muted">{b.address.street}, {b.address.number} · {b.address.district}{b.address.water === 'nossa' ? ' · sem torneira/tomada' : ''}</small>
        </div>
        <StatusPill status={b.status} />
      </div>
      {b.address.ref && <p className="banner aqua" style={{ padding: '10px 14px' }}><span className="grow">{b.address.ref}</span></p>}
      {b.notes && <p className="muted" style={{ fontSize: 14 }}>Obs.: {b.notes}</p>}
      <div className="page-actions">
        <Button size="sm" variant="ghost" icon={Navigation} href={maps} target="_blank" rel="noopener">Rota</Button>
        {c && <Button size="sm" variant="ghost" icon={MessageCircle} href={waLink(c.phone, `Olá, ${c.name.split(' ')[0]}! Aqui é da ${BRAND.name}.`)} target="_blank" rel="noopener">Cliente</Button>}
        <span className="grow" />
        <b className="num">{money(b.total)}</b>
      </div>
      <AnimatePresence>
        {b.status === 'em_lavagem' && (
          <motion.div className="job-checklist" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <b>Checklist ({checks.length}/{SERVICE.steps.length})</b>
            {SERVICE.steps.map((st, k) => (
              <label key={st} className={`chk ${checks.includes(k) ? 'on' : ''}`}>
                <input type="checkbox" checked={checks.includes(k)} onChange={() => setChecks(checks.includes(k) ? checks.filter((x) => x !== k) : [...checks, k])} />
                <span className="chk-box" aria-hidden="true"><Check /></span>{st}
              </label>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {next && <Button variant={next === 'concluido' ? 'good' : 'aqua'} block arrow disabled={next === 'concluido' && !allChecked} onClick={() => { setBookingStatus(b.id, next); toast(STATUS[next].label) }}>{NEXT[b.status]}</Button>}
      {next === 'concluido' && !allChecked && <small className="muted">Marque todas as etapas do checklist para finalizar.</small>}
      {b.status === 'concluido' && b.payment.status !== 'pago' && (
        <div className="hstack wrap" style={{ gap: 10 }}>
          <Segmented options={CHARGE_METHODS} value={method} onChange={setMethod} label="Pagamento" />
          <Button size="sm" variant="good" onClick={() => { registerPayment(b.id, method); toast('Pagamento registrado.') }}>Cliente pagou</Button>
        </div>
      )}
    </motion.article>
  )
}

export default function PartnerHome() {
  const s = useStore()
  const me = s.partners.find((p) => p.id === s.session.id)
  const t = today()
  const toBuy = myProducts(s).filter(needsBuying)
  const mine = s.bookings.filter((b) => b.partnerId === me.id && b.status !== 'cancelado')
  const open = mine.filter((b) => b.date >= t && (b.status !== 'concluido' || b.date === t)).sort(sortByDateTime)
  const todayJobs = open.filter((b) => b.date === t)
  const later = open.filter((b) => b.date > t)
  const earned = sumBy(s.transactions.filter((x) => x.partnerId === me.id && monthKey(x.date) === monthKey(t)), (x) => x.amount)
  const doneMonth = mine.filter((b) => b.status === 'concluido' && monthKey(b.date) === monthKey(t)).length
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <div className="page-head"><div><h1>Olá, {me.name.split(' ')[0]}</h1><p>{todayJobs.length ? `${todayJobs.length} lavagem(ns) para hoje.` : 'Nenhuma lavagem para hoje.'}</p></div></div>
      {toBuy.length > 0 && (
        <Link to="/app/estoque" className="banner aqua" style={{ textDecoration: 'none' }}>
          <ShoppingCart aria-hidden="true" />
          <span className="grow"><b>{toBuy.length} {toBuy.length === 1 ? 'produto para comprar' : 'produtos para comprar'}:</b> {toBuy.slice(0, 3).map((p) => p.name).join(', ')}{toBuy.length > 3 ? ` e mais ${toBuy.length - 3}` : ''}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      )}
      <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="stat hl"><span className="k"><Wallet aria-hidden="true" />Ganhos no mês</span><span className="v num">{money0(earned)}</span><span className="s">{pct(me.commission)} por lavagem</span></div>
        <div className="stat"><span className="k"><Sparkles aria-hidden="true" />Feitas no mês</span><span className="v num">{doneMonth}</span></div>
        <div className="stat"><span className="k"><Car aria-hidden="true" />Próximas</span><span className="v num">{later.length}</span></div>
      </div>
      {todayJobs.length > 0 && (
        <Link to="/app/rua" className="banner aqua" style={{ textDecoration: 'none' }}><Route aria-hidden="true" /><span className="grow"><b>Abrir o Modo rua</b> · endereço, rota, cronômetro e cobrança com Pix na tela, um cliente de cada vez.</span></Link>
      )}
      <h2 style={{ fontSize: 22 }}>Hoje</h2>
      {todayJobs.length === 0 ? <div className="panel"><Empty icon={MapPin} title="Sem lavagens hoje" text="Quando a equipe enviar um agendamento para você, ele aparece aqui." /></div> : todayJobs.map((b) => <JobCard key={b.id} b={b} s={s} />)}
      {later.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h2>Próximos dias</h2></div>
          <div className="list">
            {later.map((b) => (
              <div key={b.id} className="li" style={{ cursor: 'default' }}>
                <span className="time-chip"><b className="num">{dateShort(b.date)}</b><small>{weekday(b.date, true)} {b.start}</small></span>
                <div className="li-main"><b>{clientById(s, b.clientId)?.name.split(' ')[0]} · {sizeInfo(b.size).name}</b><small>{b.address.district}</small></div>
                <StatusPill status={b.status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
