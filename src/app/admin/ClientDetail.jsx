import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ChevronLeft, MessageCircle, CalendarPlus, Car, MapPin, Trash2 } from 'lucide-react'
import { useStore, upsertClient, deleteClient, sizeInfo } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, money0, dateShort, weekday, phoneMask, dateFull, plateMask, km as fmtKm } from '../../lib/format'
import { Button, Avatar, StatusPill, Textarea, Empty, useToast } from '../../components/ui'
import { NewBookingSheet, Stat, useBookingActions, waLink, OriginPicker } from './shared'
import { clientStats } from './Clients'
import { BRAND } from '../../config'
import { clientOrigin, clientRef } from '../../lib/origin'

const TAGS = ['Recorrente', 'Condomínio', 'Empresa', 'VIP', 'Indicou alguém']

export default function ClientDetail() {
  const { id } = useParams()
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const c = s.clients.find((x) => x.id === id)
  const [notes, setNotes] = useState(c?.notes || '')
  const bk = useBookingActions()
  const [newOpen, setNewOpen] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  useEffect(() => { setNotes(c?.notes || '') }, [id]) // eslint-disable-line
  if (!c) return <div className="page"><Empty title="Cliente não encontrado" action={<Button onClick={() => navigate('/app/clientes')}>Voltar</Button>} /></div>
  const st = clientStats(s, c)
  const list = s.bookings.filter((b) => b.clientId === c.id).sort(sortByDateTime).reverse()
  const lastB = list.find((b) => b.status === 'concluido')
  const nextB = [...list].reverse().find((b) => b.date === st.next && !['concluido', 'cancelado'].includes(b.status))
  const toggleTag = (t) => upsertClient({ id: c.id, tags: c.tags?.includes(t) ? c.tags.filter((x) => x !== t) : [...(c.tags || []), t] })
  return (
    <div className="page">
      <Link to="/app/clientes" className="link-btn" style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 4 }}><ChevronLeft style={{ width: 16 }} />Clientes</Link>
      <div className="page-head">
        <div className="hstack" style={{ gap: 14 }}>
          <Avatar name={c.name} lg />
          <div><h1>{c.name}</h1><p className="num">{phoneMask(c.phone)} · cliente desde {dateFull(c.createdAt.slice(0, 10))}</p></div>
        </div>
        <div className="page-actions">
          <Button variant="ghost" size="sm" icon={MessageCircle} href={waLink(c.phone, `Olá, ${c.name.split(' ')[0]}! Aqui é da equipe ${BRAND.name}.`)} target="_blank" rel="noopener">WhatsApp</Button>
          <Button size="sm" icon={CalendarPlus} onClick={() => setNewOpen(true)}>Agendar</Button>
        </div>
      </div>
      <div className="stats">
        <Stat hl label="Total gasto" value={money0(st.spent)} sub={`${st.count} ${st.count === 1 ? 'lavagem' : 'lavagens'}`} />
        <Stat label="Ticket médio" value={st.avg ? money0(Math.round(st.avg)) : '–'} />
        <Stat label="Última lavagem" value={st.last ? dateShort(st.last) : '–'} onClick={lastB ? () => bk.open(lastB.id) : undefined} hint="Abrir a última lavagem" />
        <Stat label="Próxima" value={st.next ? dateShort(st.next) : '–'} onClick={nextB ? () => bk.open(nextB.id) : () => setNewOpen(true)} sub={nextB ? `às ${nextB.start}` : 'Toque para agendar'} hint={nextB ? 'Abrir a próxima lavagem' : 'Agendar'} />
      </div>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><h2>Histórico</h2><span className="pill neutral num">{list.length}</span></div>
          {list.length === 0 ? <p className="muted">Nenhuma lavagem ainda.</p> : (
            <div className="list">
              {list.map((b) => (
                <button key={b.id} type="button" className="li" onClick={() => bk.open(b.id)} {...bk.bind(b)}>
                  <span className="time-chip"><b className="num">{dateShort(b.date)}</b><small>{weekday(b.date, true)} {b.start}</small></span>
                  <div className="li-main"><b>{c.cars?.find((x) => x.id === b.carId)?.model || 'Carro'} · {sizeInfo(b.size).name}</b><small>{b.address.district}{b.rating ? ` · ${'★'.repeat(b.rating)}` : ''}</small></div>
                  <div className="li-side"><StatusPill status={b.status} /><small className="num">{money(b.total)}</small></div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <div className="panel">
            <OriginPicker value={clientOrigin(s, c) || ''} onChange={(v) => { upsertClient({ id: c.id, origin: v || null, ...(v !== 'parceiro' ? { ref: null } : {}) }); toast(v ? 'Origem salva.' : 'Origem removida.') }} hint={!c.origin && clientOrigin(s, c) ? 'Marcado pelo próprio cliente no agendamento.' : undefined}
              refCode={clientRef(s, c)} onRef={(v) => { upsertClient({ id: c.id, origin: 'parceiro', ref: v || null }); toast(v ? 'Parceiro salvo. A indicação entra no fechamento do mês.' : 'Parceiro removido.') }} />
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Etiquetas</h2></div>
            <div className="chips">{TAGS.map((t) => <button key={t} type="button" className={`pill ${c.tags?.includes(t) ? 'aqua' : 'neutral'}`} style={{ cursor: 'pointer', border: 0, height: 32 }} aria-pressed={c.tags?.includes(t)} onClick={() => toggleTag(t)}>{t}</button>)}</div>
          </div>
          <div className="panel stack" style={{ gap: 10 }}>
            <div className="panel-head" style={{ margin: 0 }}><h2>Observações</h2></div>
            <Textarea label="Preferências, portaria, cuidados" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== c.notes) { upsertClient({ id: c.id, notes }); toast('Observação salva.') } }} />
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Carros e endereços</h2></div>
            <div className="list">
              {(c.cars || []).map((car) => <div key={car.id} className="li" style={{ cursor: 'default' }}><Car aria-hidden="true" style={{ width: 20, color: 'var(--aqua-deep)' }} /><div className="li-main"><b>{car.model}</b><small>{sizeInfo(car.size).name}{car.color ? ` · ${car.color}` : ''}{car.plate ? ` · ${plateMask(car.plate)}` : ''}</small></div></div>)}
              {(c.addresses || []).map((a) => <div key={a.id} className="li" style={{ cursor: 'default' }}><MapPin aria-hidden="true" style={{ width: 20, color: 'var(--aqua-deep)' }} /><div className="li-main"><b>{a.street}, {a.number}</b><small>{a.district}{a.km != null ? ` · ${fmtKm(a.km)}` : ''}</small></div></div>)}
            </div>
          </div>
          {!confirmDel ? <Button variant="danger" icon={Trash2} onClick={() => setConfirmDel(true)}>Excluir cliente</Button> : (
            <div className="banner" role="alert"><span className="grow">Excluir {c.name}? O histórico de lavagens continua no financeiro.</span><Button size="sm" variant="danger" onClick={() => { deleteClient(c.id); toast('Cliente excluído.'); navigate('/app/clientes') }}>Excluir</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>Cancelar</Button></div>
          )}
        </div>
      </div>
      {bk.sheets}
      <NewBookingSheet open={newOpen} preset={{ clientId: c.id }} onClose={() => setNewOpen(false)} />
    </div>
  )
}
