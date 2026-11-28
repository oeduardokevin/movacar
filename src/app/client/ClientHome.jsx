import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { CalendarPlus, MapPin, Car, Clock3, Sparkles, Hourglass, RotateCcw, MessageCircle, CircleCheck, Star } from 'lucide-react'
import { useStore, sizeInfo } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, relDay, today, dateShort, minutesLabel } from '../../lib/format'
import { Button, Glass, StatusPill, Empty, softSpring } from '../../components/ui'
import { StatusTimeline } from '../../components/bookingBits'
import { WashLive, PhotoPair } from '../../components/WashBits'
import { hhmm } from '../../lib/wash'
import { BRAND, SERVICE } from '../../config'

export default function ClientHome() {
  const s = useStore()
  const navigate = useNavigate()
  const me = s.clients.find((c) => c.id === s.session.id)
  const mine = s.bookings.filter((b) => b.clientId === me.id)
  const upcoming = mine.filter((b) => b.status !== 'cancelado' && b.status !== 'concluido' && b.date >= today()).sort(sortByDateTime)
  const done = mine.filter((b) => b.status === 'concluido').sort(sortByDateTime).reverse()
  // lavando agora tem prioridade sobre o próximo horário; o que terminou hoje vira o cartão "pronto"
  const live = upcoming.find((b) => b.status === 'em_lavagem')
  const next = live || upcoming[0]
  const ready = !live && done.find((b) => b.date === today())
  const last = done.find((b) => b !== ready)
  const car = (b) => me.cars?.find((c) => c.id === b.carId)
  const hours = Math.round((done.length * 110) / 60)
  const first = me.name.split(' ')[0]
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Olá, {first}</h1>
          <p>{live ? 'Estamos lavando seu carro agora. Acompanhe por aqui.' : ready ? 'Seu carro está pronto.' : next ? 'Sua próxima lavagem já está marcada.' : 'Que tal deixar o carro brilhando esta semana?'}</p>
        </div>
        <Button variant="aqua" icon={CalendarPlus} onClick={() => navigate('/app/agendar')}>Nova lavagem</Button>
      </div>

      {ready && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
          <Glass className="ready-card" strong>
            <div className="nc-head">
              <div>
                <span className="eyebrow"><CircleCheck aria-hidden="true" />Lavagem concluída</span>
                <h2>{car(ready)?.model ? `Seu ${car(ready).model} está limpo` : 'Seu carro está limpo'}</h2>
              </div>
              <StatusPill status={ready.status} />
            </div>
            <PhotoPair photos={ready.photos} />
            <p className="done-facts">
              {ready.workMinutes ? <span>Feita em <b className="num">{minutesLabel(ready.workMinutes)}</b>{ready.startedAt && ready.finishedAt ? <span className="num"> · {hhmm(ready.startedAt)} às {hhmm(ready.finishedAt)}</span> : null}</span> : null}
              <span>Total <b className="num">{money(ready.total)}</b> · {ready.payment.status === 'pago' ? `pago no ${ready.payment.method}` : `a pagar (${ready.payment.method})`}</span>
            </p>
            <div className="page-actions">
              {BRAND.googleReview && <Button size="sm" variant="aqua" icon={Star} href={BRAND.googleReview} target="_blank" rel="noopener">Avaliar no Google</Button>}
              <Button size="sm" variant={ready.rating || BRAND.googleReview ? 'ghost' : 'aqua'} icon={BRAND.googleReview ? undefined : Star} onClick={() => navigate('/app/agendamentos?aba=historico')}>{ready.rating ? 'Ver sua nota' : 'Dar nota no app'}</Button>
              <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => navigate(`/app/agendar?porte=${ready.size}`)}>Agendar a próxima</Button>
            </div>
          </Glass>
        </motion.div>
      )}

      {live ? (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
          <Glass className="next-card" strong>
            <div className="nc-head">
              <p className="nc-sub"><Car aria-hidden="true" />{car(live)?.model || 'Seu carro'} · {live.address.street}, {live.address.number}</p>
              <StatusPill status={live.status} />
            </div>
            {live.startedAt ? <WashLive booking={live} /> : <StatusTimeline booking={live} />}
            <div className="page-actions">
              <Button variant="ghost" size="sm" icon={MessageCircle} href={`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(`Olá! Sobre minha lavagem ${live.code}.`)}`} target="_blank" rel="noopener">Falar com a equipe</Button>
            </div>
          </Glass>
        </motion.div>
      ) : next ? (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
          <Glass className="next-card" strong>
            <div className="nc-head">
              <div>
                <span className="eyebrow">Próxima lavagem</span>
                <h2>{relDay(next.date)} às {next.start}</h2>
              </div>
              <StatusPill status={next.status} />
            </div>
            <div className="nc-grid">
              <div className="nc-info">
                <p><Car aria-hidden="true" />{car(next)?.model || 'Carro'} · {sizeInfo(next.size).name}</p>
                <p><MapPin aria-hidden="true" />{next.address.street}, {next.address.number} · {next.address.district}</p>
                <p><Clock3 aria-hidden="true" />{SERVICE.name} · {next.start}</p>
                <p className="nc-total"><span>Total na entrega ({next.payment.method})</span><b className="num">{money(next.total)}</b></p>
              </div>
              <div className="nc-tl"><StatusTimeline booking={next} /></div>
            </div>
            <div className="page-actions">
              <Button variant="ghost" size="sm" onClick={() => navigate('/app/agendamentos')}>Ver detalhes</Button>
              <Button variant="ghost" size="sm" icon={MessageCircle} href={`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(`Olá! Sobre minha lavagem ${next.code}.`)}`} target="_blank" rel="noopener">Falar com a equipe</Button>
            </div>
          </Glass>
        </motion.div>
      ) : ready ? null : (
        <div className="panel">
          <Empty icon={Sparkles} title="Nenhuma lavagem marcada" text="Escolha o carro, o endereço e o horário. Leva 2 minutos." action={<Button onClick={() => navigate('/app/agendar')} arrow>Agendar agora</Button>} />
        </div>
      )}

      <div className="stats">
        <div className="stat hl"><span className="k"><Sparkles aria-hidden="true" />Lavagens feitas</span><span className="v num">{done.length}</span><span className="s">com a {BRAND.name}</span></div>
        <div className="stat"><span className="k"><Hourglass aria-hidden="true" />Tempo que você ganhou</span><span className="v num">{hours} h</span><span className="s">sem ir ao lava-jato</span></div>
        <div className="stat"><span className="k"><Car aria-hidden="true" />Carros</span><span className="v num">{me.cars?.length || 0}</span><span className="s"><Link to="/app/perfil">gerenciar</Link></span></div>
        <div className="stat"><span className="k"><CalendarPlus aria-hidden="true" />Agendadas</span><span className="v num">{upcoming.length}</span><span className="s">próximas</span></div>
      </div>

      {last && (
        <div className="panel">
          <div className="panel-head"><h2>Última lavagem</h2><Link to="/app/agendamentos">Histórico</Link></div>
          <div className="li" style={{ cursor: 'default' }}>
            <span className="time-chip"><b className="num">{dateShort(last.date)}</b><small>{last.start}</small></span>
            <div className="li-main"><b>{car(last)?.model || 'Carro'} · {SERVICE.name}</b><small>{last.address.street}, {last.address.number}</small></div>
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => navigate(`/app/agendar?porte=${last.size}`)}>Repetir</Button>
          </div>
          {last.photos && <div style={{ padding: '0 16px 16px' }}><PhotoPair photos={last.photos} /></div>}
        </div>
      )}
    </div>
  )
}
