import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { CalendarDays, Star, XCircle, Camera } from 'lucide-react'
import { useStore, sizeInfo, cancelBooking, rateBooking } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, dateShort, relDay, today, toMin, weekday, km as fmtKm } from '../../lib/format'
import { Button, Segmented, StatusPill, Empty, Sheet, Textarea, useToast } from '../../components/ui'
import { StatusTimeline } from '../../components/bookingBits'
import { WashLive, PhotoPair, photoCount } from '../../components/WashBits'
import { SERVICE, BRAND } from '../../config'

export default function ClientBookings() {
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const me = s.clients.find((c) => c.id === s.session.id)
  const [params] = useSearchParams()
  const [tab, setTab] = useState(params.get('aba') === 'historico' ? 'historico' : 'proximas')
  const [open, setOpen] = useState(null)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const mine = s.bookings.filter((b) => b.clientId === me.id)
  const list = (tab === 'proximas'
    ? mine.filter((b) => !['concluido', 'cancelado'].includes(b.status) && b.date >= today()).sort(sortByDateTime)
    : mine.filter((b) => ['concluido', 'cancelado'].includes(b.status) || b.date < today()).sort(sortByDateTime).reverse())
  // Veio pelo link do agendamento (?codigo=MV…): já abre aquela lavagem, na aba certa
  const linked = (params.get('codigo') || '').toUpperCase()
  useEffect(() => {
    if (!linked) return
    const b = mine.find((x) => String(x.code).toUpperCase() === linked)
    if (!b) return
    setTab(['concluido', 'cancelado'].includes(b.status) || b.date < today() ? 'historico' : 'proximas')
    const t = setTimeout(() => { setOpen(b.id); setRating(b.rating || 5); setComment(b.ratingComment || '') }, 450)
    return () => clearTimeout(t)
  }, [linked, mine.length]) // eslint-disable-line
  const sel = mine.find((b) => b.id === open)
  const car = (b) => me.cars?.find((c) => c.id === b.carId)
  const canCancel = (b) => {
    if (!b || !['agendado', 'confirmado'].includes(b.status)) return false
    const start = new Date(`${b.date}T${b.start}:00`)
    return start - Date.now() > 2 * 3600e3
  }
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Minhas lavagens</h1><p>Acompanhe o status e veja o histórico.</p></div>
        <Segmented options={[{ value: 'proximas', label: 'Próximas' }, { value: 'historico', label: 'Histórico' }]} value={tab} onChange={setTab} label="Filtro" />
      </div>
      <div className="panel">
        {list.length === 0 ? (
          <Empty icon={CalendarDays} title={tab === 'proximas' ? 'Nada agendado' : 'Sem histórico ainda'} text={tab === 'proximas' ? 'Quando você agendar, a lavagem aparece aqui com o status em tempo real.' : 'Suas lavagens concluídas vão aparecer aqui.'} action={tab === 'proximas' && <Button onClick={() => navigate('/app/agendar')} arrow>Agendar</Button>} />
        ) : (
          <div className="list">
            <AnimatePresence initial={false}>
              {list.map((b, k) => (
                <motion.button key={b.id} type="button" className="li" onClick={() => { setOpen(b.id); setRating(b.rating || 5); setComment(b.ratingComment || '') }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.03 }}>
                  <span className="time-chip"><b className="num">{dateShort(b.date)}</b><small>{weekday(b.date, true)} {b.start}</small></span>
                  <div className="li-main"><b>{car(b)?.model || 'Carro'} · {sizeInfo(b.size).name}</b><small>{b.address.street}, {b.address.number}{photoCount(b) > 0 && <span className="li-photos"><Camera aria-hidden="true" />{photoCount(b) === 2 ? 'antes e depois' : '1 foto'}</span>}</small></div>
                  <div className="li-side"><StatusPill status={b.status} /><b className="num">{money(b.total)}</b></div>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <Sheet open={Boolean(sel)} onClose={() => setOpen(null)} title={sel ? `${relDay(sel.date)} às ${sel.start}` : ''}>
        {sel && (
          <div className="stack" style={{ gap: 18 }}>
            <div className="hstack" style={{ gap: 8, flexWrap: 'wrap' }}><StatusPill status={sel.status} /><span className="pill neutral num">Código {sel.code}</span>{sel.payment.status === 'pago' && <span className="pill good">Pago</span>}</div>
            {sel.status === 'em_lavagem' && sel.startedAt ? <WashLive booking={sel} /> : (
              <>
                <PhotoPair photos={sel.photos} />
                <StatusTimeline booking={sel} />
              </>
            )}
            <dl className="kv">
              <dt>Serviço</dt><dd>{SERVICE.name}</dd>
              <dt>Carro</dt><dd>{car(sel)?.model || 'Carro'} · {sizeInfo(sel.size).name}</dd>
              <dt>Endereço</dt><dd>{sel.address.street}, {sel.address.number}</dd>
              <dt>Distância</dt><dd className="num">{sel.km != null ? fmtKm(sel.km) : '–'}</dd>
              <dt>Lavagem</dt><dd className="num">{money(sel.price)}</dd>
              <dt>Deslocamento</dt><dd className="num">{sel.fee ? money(sel.fee) : 'Grátis'}</dd>
              {sel.extras?.length > 0 && <><dt>Carro muito sujo</dt><dd className="num">{money(sel.total - sel.price - sel.fee)}</dd></>}
              <dt>Total</dt><dd className="num" style={{ fontSize: 18 }}>{money(sel.total)} · {sel.payment.method}</dd>
            </dl>
            {sel.status === 'concluido' && (
              <div className="panel" style={{ padding: 16 }}>
                <b>Como foi a lavagem?</b>
                <div className="stars" role="radiogroup" aria-label="Nota">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <motion.button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrelas`} onClick={() => setRating(n)} whileTap={{ scale: 0.8 }} className={n <= rating ? 'on' : ''}><Star /></motion.button>
                  ))}
                </div>
                <Textarea label="Comentário (opcional)" value={comment} onChange={(e) => setComment(e.target.value)} />
                <Button size="sm" style={{ marginTop: 10 }} onClick={() => { rateBooking(sel.id, rating, comment); toast('Obrigado pela avaliação!') }}>Enviar avaliação</Button>
                {BRAND.googleReview && (
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 12 }}>
                    Pode avaliar também no Google? Ajuda outras pessoas a encontrar a {BRAND.name}.{' '}
                    <a href={BRAND.googleReview} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>Avaliar no Google</a>
                  </p>
                )}
              </div>
            )}
            <div className="actions-grid">
              {canCancel(sel) && <Button variant="danger" icon={XCircle} onClick={() => { cancelBooking(sel.id); toast('Agendamento cancelado.'); setOpen(null) }}>Cancelar</Button>}
              <Button variant="ghost" onClick={() => navigate(`/app/agendar?porte=${sel.size}`)}>{sel.status === 'concluido' ? 'Agendar de novo' : 'Novo agendamento'}</Button>
            </div>
            {!canCancel(sel) && ['agendado', 'confirmado'].includes(sel.status) && <p className="muted" style={{ fontSize: 13.5 }}>Faltam menos de 2 horas. Para cancelar, fale com a equipe no WhatsApp.</p>}
          </div>
        )}
      </Sheet>
    </div>
  )
}
