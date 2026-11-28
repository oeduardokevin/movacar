import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MessageCircle, CircleDollarSign, XCircle, Undo2, MapPin, Car, Phone, ArrowRight, ArrowUpRight, Pencil, Trash2, Eye, Copy, User, ChevronLeft, TriangleAlert, Save, CalendarClock, Link2, Check } from 'lucide-react'
import { useStore, getState, priceFor, STATUS, STATUS_FLOW, setBookingStatus, registerPayment, undoPayment, updateBooking, editBooking, deleteBooking, restoreBooking, createBooking, upsertClient, addCar, sizeInfo, washMinutes, clientById, round2 } from '../../lib/store'
import { availableSlots, timeWarnings, spanOf } from '../../lib/schedule'
import { travelFee, useAddressDistance } from '../../lib/geo'
import { money, dateLong, today, phoneMask, digits, relDay, parseBR, moneyText, maskInt, km as fmtKm, PHONE_PLACEHOLDER, minutesLabel, pad, cepMask } from '../../lib/format'
import { SIZES, CHARGE_METHODS, SERVICE, BRAND, WATER, ORIGINS, sizeKey } from '../../config'
import { Sheet, Button, StatusPill, Select, Input, MoneyInput, NumberInput, Textarea, Segmented, useToast } from '../../components/ui'
import { StatusTimeline } from '../../components/bookingBits'
import { PhotoPair } from '../../components/WashBits'
import { useMenuBinder } from '../../components/ContextMenu'
import { copyText } from '../../components/CodeChip'
import CepField from '../../components/CepField'
import { bookingLink } from '../../lib/hosts'

export const waLink = (phone, text) => `https://wa.me/55${digits(phone).replace(/^55/, '')}?text=${encodeURIComponent(text)}`

export function monthKey(iso) { return iso.slice(0, 7) }
export function sumBy(list, f) { return list.reduce((a, x) => a + (Number(f(x)) || 0), 0) }

const NEXT_LABEL = { agendado: 'Confirmar', confirmado: 'Saímos para o local', a_caminho: 'Chegamos ao local', chegou: 'Começar lavagem', em_lavagem: 'Concluir lavagem' }

const payMethodOf = (b) => (CHARGE_METHODS.includes(b.payment.method) ? b.payment.method : b.payment.method === 'Cartão' ? 'Crédito' : 'Pix')
// Pedido de avaliação no Google (vai para todo cliente, qualquer que seja a nota)
const REVIEW_ASK = 'Se gostou do resultado, deixa uma avaliação pra gente no Google? Leva 30 segundos e ajuda muito quem está começando:'
export const reviewMsg = (c) => `Obrigado por escolher a ${BRAND.name}${c?.name ? `, ${c.name.split(' ')[0]}` : ''}! ${REVIEW_ASK}\n${BRAND.googleReview}`
const whatsappMsgs = (b, c) => {
  const first = c?.name?.split(' ')[0] || ''
  return {
    agendado: `Olá, ${first}! Recebemos seu agendamento da ${SERVICE.name} para ${relDay(b.date).toLowerCase()} às ${b.start}. Código ${b.code}. ${BRAND.name}`,
    confirmado: `Olá, ${first}! Confirmamos sua ${SERVICE.name} ${relDay(b.date).toLowerCase()} às ${b.start}. Código ${b.code}. ${BRAND.name}`,
    a_caminho: `Olá, ${first}! A equipe da ${BRAND.name} está a caminho. Chegamos em poucos minutos.`,
    chegou: `Olá, ${first}! A equipe da ${BRAND.name} chegou ao local. Pode liberar o carro, por favor?`,
    concluido: `Pronto, ${first}! Seu carro está limpo. Total: ${money(b.total)}. Obrigado por escolher a ${BRAND.name}!${BRAND.googleReview ? `\n\n${REVIEW_ASK}\n${BRAND.googleReview}` : ''}`,
  }
}

// Link que abre o app do cliente já na lavagem (agendamentos feitos sem login não abrem conta: sem link)
export const clientLink = (b, c) => (c?.phone && b?.code && !b.loginBlocked ? bookingLink(b.code, c.phone) : '')
// Mensagem pronta para confirmar a lavagem com o cliente pelo WhatsApp
export function confirmMsg(b, c, car) {
  const first = c?.name?.split(' ')[0] || ''
  const link = clientLink(b, c)
  const place = [`${b.address?.street || ''}${b.address?.number ? `, ${b.address.number}` : ''}`, b.address?.district].filter(Boolean).join(' - ')
  const lines = [
    `Olá${first ? `, ${first}` : ''}! Aqui é a equipe da ${BRAND.name}.`,
    '',
    `Sua *${SERVICE.name}* está agendada:`,
    `*Dia:* ${dateLong(b.date)}, às ${b.start}`,
    place ? `*Local:* ${place}` : null,
    `*Carro:* ${car?.model || 'Carro'} (${sizeInfo(b.size).name})`,
    `*Total:* ${money(b.total)}, pago na entrega (Pix, cartão ou dinheiro)`,
    '',
    ...(link ? ['Acompanhe pelo app, é só tocar no link:', link, ''] : []),
    'Pode confirmar que está tudo certo? Se precisar mudar o dia ou o horário, é só responder por aqui.',
  ]
  return lines.filter((l) => l != null).join('\n')
}
const linkMsg = (b, c) => `Olá${c?.name ? `, ${c.name.split(' ')[0]}` : ''}! Este é o link da sua lavagem na ${BRAND.name}. É só tocar para acompanhar pelo app:\n${clientLink(b, c)}`

// ---------------------------------------------------------------------
//  Card de indicador (KPI). Com `to` vira link; com `onClick`, botão.
// ---------------------------------------------------------------------
// "Como conheceu a Movacar?" no painel. Tocar de novo na opção marcada desmarca.
// Com origem "Parceiro", aparece a lista de parceiros de indicação (refCode/onRef) para a comissão cair para quem indicou.
export function OriginPicker({ value, onChange, label = 'Como conheceu a Movacar?', hint, refCode = '', onRef }) {
  const gid = useId()
  const referrers = useStore((st) => st.referrers || [])
  const opts = referrers.filter((r) => (!r.stage || r.stage === 'parceiro') && r.code && (r.active !== false || r.code === refCode))
  return (
    <div className="field">
      <label id={gid}>{label}</label>
      <div className="chip-row" role="radiogroup" aria-labelledby={gid}>
        {ORIGINS.map((o) => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`chip ${value === o.id ? 'on' : ''}`} onClick={() => onChange(value === o.id ? '' : o.id)}>{o.short}</button>)}
      </div>
      {hint && <span className="hint">{hint}</span>}
      {value === 'parceiro' && onRef && (
        <div className="origin-ref">
          <Select label="Qual parceiro indicou?" value={refCode} onChange={(e) => onRef(e.target.value)}>
            <option value="">{opts.length ? 'Escolha o parceiro' : 'Nenhum parceiro cadastrado'}</option>
            {opts.map((r) => <option key={r.id} value={r.code}>{r.name} · {r.code}</option>)}
            {refCode && !opts.some((r) => r.code === refCode) && <option value={refCode}>Código {refCode} (não cadastrado)</option>}
          </Select>
          {!opts.length && <Link className="hint" to="/app/indicacoes">Cadastrar parceiros de indicação</Link>}
        </div>
      )}
    </div>
  )
}

export function Stat({ icon: Icon, iconStyle, label, value, sub, hl, to, onClick, active, hint }) {
  const body = (
    <>
      <span className="k">{Icon && <Icon aria-hidden="true" style={iconStyle} />}{label}</span>
      <span className="v num">{value}</span>
      {sub != null && sub !== false && <span className="s num">{sub}</span>}
      {(to || onClick) && <span className="stat-go" aria-hidden="true"><ArrowUpRight /></span>}
    </>
  )
  const cls = `stat ${hl ? 'hl' : ''} ${to || onClick ? 'is-link' : ''} ${active ? 'is-on' : ''}`
  if (to) return <Link to={to} className={cls} title={hint}>{body}</Link>
  if (onClick) return <button type="button" className={cls} onClick={onClick} title={hint} aria-pressed={active == null ? undefined : active}>{body}</button>
  return <div className={cls}>{body}</div>
}

// ---------------------------------------------------------------------
//  Ações de agendamento em qualquer tela: abrir, editar, excluir e o
//  menu do botão direito.   const bk = useBookingActions()
//  <li onClick={() => bk.open(b.id)} {...bk.bind(b)} />   …   {bk.sheets}
// ---------------------------------------------------------------------
export function useBookingActions() {
  const [st, setSt] = useState(null) // { id, edit }
  const binder = useMenuBinder()
  const toast = useToast()
  const navigate = useNavigate()
  const open = (id) => setSt({ id, edit: false })
  const edit = (id) => setSt({ id, edit: true })
  const close = () => setSt(null)
  const remove = (id) => {
    const removed = deleteBooking(id)
    if (!removed) return
    setSt((cur) => (cur?.id === id ? null : cur))
    toast(`Agendamento ${removed.booking.code} excluído.`, { duration: 8000, action: { label: 'Desfazer', onClick: () => restoreBooking(removed) } })
  }
  const items = (b) => {
    const s = getState()
    const c = clientById(s, b.clientId)
    const idx = STATUS_FLOW.indexOf(b.status)
    const next = b.status !== 'cancelado' && idx > -1 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null
    const active = b.status !== 'cancelado' && b.status !== 'concluido'
    const paid = b.payment.status === 'pago'
    const msg = whatsappMsgs(b, c)[b.status]
    return [
      { title: `${c?.name || 'Cliente removido'} · ${b.code}`, sub: `${relDay(b.date)} às ${b.start} · ${STATUS[b.status].label} · ${money(b.total)}` },
      { label: 'Ver detalhes', icon: Eye, onSelect: () => open(b.id) },
      { label: 'Editar informações', icon: Pencil, onSelect: () => edit(b.id) },
      next && { label: NEXT_LABEL[b.status], icon: ArrowRight, onSelect: () => { setBookingStatus(b.id, next); toast(`Status: ${STATUS[next].label}`) } },
      b.status !== 'cancelado' && (paid
        ? { label: 'Desfazer pagamento', icon: Undo2, onSelect: () => { undoPayment(b.id); toast('Pagamento desfeito.') } }
        : { label: `Registrar pagamento`, hint: `${money(b.total)} · ${payMethodOf(b)}`, icon: CircleDollarSign, onSelect: () => { registerPayment(b.id, payMethodOf(b)); toast(`Recebido ${money(b.total)} via ${payMethodOf(b)}`, { action: { label: 'Desfazer', onClick: () => undoPayment(b.id) } }) } }),
      { divider: true },
      c && msg && { label: 'Avisar no WhatsApp', icon: MessageCircle, onSelect: () => window.open(waLink(c.phone, msg), '_blank', 'noopener') },
      c && { label: 'Abrir ficha do cliente', icon: User, onSelect: () => navigate(`/app/clientes/${c.id}`) },
      { label: 'Copiar código', hint: b.code, icon: Copy, onSelect: async () => { toast((await copyText(b.code)) ? `Código ${b.code} copiado.` : `Código: ${b.code}`) } },
      clientLink(b, c) && { label: 'Copiar link do cliente', icon: Link2, onSelect: async () => { toast((await copyText(clientLink(b, c))) ? 'Link do agendamento copiado.' : 'Não deu para copiar o link.') } },
      { divider: true },
      active && { label: 'Cancelar agendamento', icon: XCircle, onSelect: () => { const prev = b.status; setBookingStatus(b.id, 'cancelado'); toast('Agendamento cancelado.', { action: { label: 'Desfazer', onClick: () => setBookingStatus(b.id, prev) } }) } },
      { label: 'Excluir agendamento', icon: Trash2, danger: true, onSelect: () => remove(b.id) },
    ]
  }
  const bind = (b) => binder(() => items(b))
  const sheets = <BookingSheet id={st?.id || null} startEdit={Boolean(st?.edit)} onClose={close} />
  return { open, edit, remove, close, bind, sheets, openId: st?.id || null }
}

// Linha/cartão que aceita botão direito e toque longo (iPhone)
export function useRowMenu(buildItems) {
  const binder = useMenuBinder()
  return (arg) => binder(() => buildItems(arg))
}

export function BookingSheet({ id, onClose, startEdit = false }) {
  const s = useStore()
  const toast = useToast()
  const b = s.bookings.find((x) => x.id === id)
  const c = b && clientById(s, b.clientId)
  const car = c?.cars?.find((x) => x.id === b?.carId)
  const [method, setMethod] = useState('Pix')
  const [edit, setEdit] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [copied, setCopied] = useState(false)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  useEffect(() => { if (b) { setMethod(payMethodOf(b)); setDate(b.date); setTime(b.start); setEdit(false); setConfirmDel(false); setEditing(startEdit) } }, [id, startEdit]) // eslint-disable-line
  const slots = useMemo(() => (b && date ? availableSlots(s, date, b.minutes, b.id, { team: true }) : []), [s, b, date])
  if (!b) return <Sheet open={false} onClose={onClose} />
  const idx = STATUS_FLOW.indexOf(b.status)
  const next = b.status !== 'cancelado' && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null
  const msgs = whatsappMsgs(b, c)
  const extra = round2(b.total - b.price - (b.fee || 0))
  const link = clientLink(b, c)
  const copyLink = async () => { if (await copyText(link)) { setCopied(true); setTimeout(() => setCopied(false), 2200) } else toast('Não deu para copiar. Toque no link e copie manualmente.') }
  const remove = () => {
    const removed = deleteBooking(b.id)
    onClose()
    if (removed) toast(`Agendamento ${removed.booking.code} excluído.`, { duration: 8000, action: { label: 'Desfazer', onClick: () => restoreBooking(removed) } })
  }
  if (editing) {
    return (
      <Sheet open onClose={onClose} title="Editar agendamento" wide>
        <EditBookingForm booking={b} onDone={() => (startEdit ? onClose() : setEditing(false))} onBack={startEdit ? null : () => setEditing(false)} />
      </Sheet>
    )
  }
  return (
    <Sheet open onClose={onClose} title={`${relDay(b.date)} · ${b.start}`} wide>
      <div className="bs">
        <div className="bs-top">
          <div className="hstack wrap" style={{ gap: 8 }}>
            <StatusPill status={b.status} />
            <span className="pill neutral num">{b.code}</span>
            <span className={`pill ${b.payment.status === 'pago' ? 'good' : 'sun'}`}>{b.payment.status === 'pago' ? `Pago · ${b.payment.method}` : 'A receber'}</span>
            {b.partnerId && <span className="pill aqua">Parceiro: {s.partners.find((p) => p.id === b.partnerId)?.name}</span>}
          </div>
          <div className="hstack" style={{ gap: 6 }}>
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)}>Editar</Button>
            <Button size="sm" variant="ghost" icon={Trash2} className="btn-del" onClick={() => setConfirmDel(true)} aria-label="Excluir agendamento">Excluir</Button>
          </div>
        </div>
        {confirmDel && (
          <div className="banner bad" role="alert">
            <TriangleAlert aria-hidden="true" />
            <span className="grow">Excluir este agendamento{b.payment.status === 'pago' ? ' e o pagamento lançado no financeiro' : ''}? Ele some da agenda, dos relatórios e do app do cliente.</span>
            <Button size="sm" variant="danger" onClick={remove}>Excluir</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>Manter</Button>
          </div>
        )}
        <div className="bs-grid">
          <div className="stack" style={{ gap: 14 }}>
            {c ? (
              <Link to={`/app/clientes/${c.id}`} className="bs-client" onClick={onClose}>
                <b>{c.name}</b><small className="num"><Phone aria-hidden="true" />{phoneMask(c.phone)}</small><ArrowRight aria-hidden="true" />
              </Link>
            ) : (
              <button type="button" className="bs-client is-missing" onClick={() => setEditing(true)}>
                <b>Cliente removido</b><small>Toque para ligar esta lavagem a outro cliente</small><Pencil aria-hidden="true" />
              </button>
            )}
            <dl className="kv">
              <dt><Car aria-hidden="true" style={{ width: 14 }} /> Carro</dt><dd>{car?.model || 'Carro'} · {sizeInfo(b.size).name}</dd>
              <dt><MapPin aria-hidden="true" style={{ width: 14 }} /> Local</dt><dd>{b.address.street}, {b.address.number}<br /><small className="muted">{[b.address.district, b.address.city, b.address.ref].filter(Boolean).join(' · ')}</small></dd>
              {b.address.water && <><dt>Água e energia</dt><dd>{WATER[b.address.water]?.short || '–'}</dd></>}
              <dt>Distância</dt><dd className="num">{b.km != null ? fmtKm(b.km) : '–'}</dd>
              <dt>Lavagem</dt><dd className="num">{money(b.price)}</dd>
              <dt>Deslocamento</dt><dd className="num">{b.fee ? money(b.fee) : 'Grátis'}</dd>
              {extra !== 0 && <><dt>{extra > 0 ? 'Adicional' : 'Desconto'}</dt><dd className="num">{money(extra)}</dd></>}
              <dt>Total</dt><dd className="num" style={{ fontSize: 18 }}>{money(b.total)}</dd>
            </dl>
            {b.notes && <p className="banner aqua"><span className="grow">{b.notes}</span></p>}
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <StatusTimeline booking={b} />
            <PhotoPair photos={b.photos} />
            {next && <Button variant="aqua" block arrow onClick={() => { setBookingStatus(b.id, next); toast(`Status: ${STATUS[next].label}`) }}>{NEXT_LABEL[b.status]}</Button>}
            {msgs[b.status] && c && !['agendado', 'confirmado'].includes(b.status) && <Button variant="ghost" size="sm" icon={MessageCircle} href={waLink(c.phone, msgs[b.status])} target="_blank" rel="noopener">Avisar o cliente no WhatsApp</Button>}
          </div>
        </div>

        {c && (
          <div className="bs-section">
            <h3>Enviar ao cliente</h3>
            {link ? (
              <>
                <p className="muted small">O link abre o app já nesta lavagem, sem o cliente digitar código.</p>
                <div className="link-row">
                  <input readOnly value={link} aria-label="Link do agendamento" onFocus={(e) => e.target.select()} />
                  <Button size="sm" variant="ghost" icon={copied ? Check : Copy} onClick={copyLink}>{copied ? 'Copiado' : 'Copiar link'}</Button>
                </div>
              </>
            ) : <p className="muted small">Este agendamento foi feito sem login num WhatsApp que já tinha conta, então não tem link próprio. O cliente entra com o WhatsApp e o código de uma lavagem anterior.</p>}
            <div className="hstack wrap" style={{ gap: 8 }}>
              {['agendado', 'confirmado'].includes(b.status) && (
                <Button variant="good" icon={MessageCircle} href={waLink(c.phone, confirmMsg(b, c, car))} target="_blank" rel="noopener"
                  onClick={() => { if (b.status === 'agendado') toast('WhatsApp aberto com a confirmação.', { duration: 9000, action: { label: 'Marcar como confirmado', onClick: () => setBookingStatus(b.id, 'confirmado') } }) }}>
                  Confirmar no WhatsApp
                </Button>
              )}
              {link && <Button variant="ghost" icon={Link2} href={waLink(c.phone, linkMsg(b, c))} target="_blank" rel="noopener">Enviar só o link</Button>}
            </div>
            {['agendado', 'confirmado'].includes(b.status) && (
              <details className="msg-preview">
                <summary>Ver a mensagem que será enviada para {phoneMask(c.phone)}</summary>
                <pre>{confirmMsg(b, c, car)}</pre>
              </details>
            )}
          </div>
        )}

        <div className="bs-section">
          <h3>Pagamento</h3>
          {b.payment.status === 'pago' ? (
            <div className="hstack wrap" style={{ gap: 10 }}><span className="muted">Recebido via {b.payment.method}.</span><Button size="sm" variant="ghost" icon={Undo2} onClick={() => { undoPayment(b.id); toast('Pagamento desfeito.') }}>Desfazer</Button></div>
          ) : (
            <div className="hstack wrap" style={{ gap: 10 }}>
              <Segmented options={CHARGE_METHODS} value={method} onChange={setMethod} label="Forma de pagamento" />
              <Button size="sm" variant="good" icon={CircleDollarSign} onClick={() => { registerPayment(b.id, method); toast(`Recebido ${money(b.total)} via ${method}`) }}>Registrar {money(b.total)}</Button>
            </div>
          )}
        </div>

        <div className="bs-section">
          <h3>Quem vai lavar</h3>
          <Select label="Responsável" value={b.partnerId || ''} onChange={(e) => { editBooking(b.id, { partnerId: e.target.value || null }); toast('Responsável atualizado.') }}>
            <option value="">Equipe própria</option>
            {s.partners.filter((p) => p.active || p.id === b.partnerId).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.area}</option>)}
          </Select>
        </div>

        {b.status !== 'cancelado' && b.status !== 'concluido' && (
          <div className="bs-section">
            <div className="hstack" style={{ justifyContent: 'space-between' }}><h3>Remarcar</h3>{!edit && <Button size="sm" variant="ghost" icon={CalendarClock} onClick={() => setEdit(true)}>Mudar dia ou horário</Button>}</div>
            {edit && (
              <div className="stack" style={{ gap: 12 }}>
                <Input label="Dia" type="date" value={date} min={today()} onChange={(e) => { setDate(e.target.value); setTime('') }} />
                <div className="slots">{slots.map((h) => <button key={h} type="button" className={`slot num ${time === h ? 'sel' : ''}`} onClick={() => setTime(h)}>{h}</button>)}</div>
                {date && !slots.length && <p className="muted">Sem horário livre na grade neste dia.</p>}
                <Input label="Ou outro horário" type="time" step={300} value={slots.includes(time) ? '' : time} onChange={(e) => setTime(e.target.value)} hint="A equipe pode marcar em qualquer horário, mesmo fora da grade." style={{ maxWidth: 180 }} />
                <Button disabled={!time} onClick={() => { updateBooking(b.id, { date, start: time }); setEdit(false); toast(`Remarcado para ${dateLong(date)} às ${time}`) }}>Salvar novo horário</Button>
              </div>
            )}
          </div>
        )}

        {b.status !== 'cancelado' && b.status !== 'concluido' && (
          <Button variant="danger" icon={XCircle} onClick={() => { setBookingStatus(b.id, 'cancelado'); toast('Agendamento cancelado.') }}>Cancelar agendamento</Button>
        )}
      </div>
    </Sheet>
  )
}

const numBR = parseBR
const strBR = (v) => moneyText(round2(v))

// Formulário de edição completa (dia, horário, cliente, carro, endereço, valores, situação)
function EditBookingForm({ booking: b, onDone, onBack }) {
  const s = useStore()
  const toast = useToast()
  const [f, setF] = useState(() => ({
    clientId: clientById(s, b.clientId) ? b.clientId : '', date: b.date, start: b.start, minutes: String(b.minutes), size: sizeKey(b.size), status: b.status, water: b.address?.water || '',
    price: strBR(b.price), fee: strBR(b.fee || 0), extra: strBR(b.total - b.price - (b.fee || 0)),
    cep: cepMask(b.address?.cep), street: b.address?.street || '', number: b.address?.number || '', district: b.address?.district || '', city: b.address?.city || '', ref: b.address?.ref || '', notes: b.notes || '',
  }))
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const money$ = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const price = numBR(f.price), fee = numBR(f.fee), extra = numBR(f.extra)
  const total = round2(price + fee + extra)
  const addrChanged = f.street !== (b.address?.street || '') || f.number !== (b.address?.number || '') || f.district !== (b.address?.district || '') || f.city !== (b.address?.city || '')
  const geo = useAddressDistance({ street: f.street, number: f.number, district: f.district, city: f.city, cep: f.cep }, s.settings, { enabled: addrChanged })
  const numberRef = useRef(null)
  // CEP achado: troca rua, bairro e cidade; se a rua mudou, o número antigo não vale mais
  const onCep = (d) => {
    setF((x) => {
      if (d.street) return { ...x, street: d.street, district: d.district || '', city: d.city || x.city, number: d.street !== x.street ? '' : x.number }
      if (d.city && d.city !== x.city) return { ...x, street: '', number: '', district: d.district || '', city: d.city } // CEP geral de outra cidade
      return { ...x, district: d.district || x.district, city: d.city || x.city }
    })
    if (d.street) requestAnimationFrame(() => numberRef.current?.focus())
  }
  const newFee = geo.km != null ? travelFee(geo.km, s.settings) : null
  const whenChanged = f.date !== b.date || f.start !== b.start || Number(f.minutes) !== b.minutes
  const busy = whenChanged && f.date && f.start && !['cancelado', 'concluido'].includes(f.status) && !availableSlots(s, f.date, Number(f.minutes) || b.minutes, b.id, { team: true }).includes(f.start)
  const onSize = (e) => {
    const size = e.target.value
    const oldDefault = priceFor(s, f.size)
    setF((x) => ({ ...x, size, minutes: String(washMinutes(s, size, (b.extras || []).includes('sujo'))), price: numBR(x.price) === oldDefault ? strBR(priceFor(s, size)) : x.price }))
  }
  const save = () => {
    if (!f.date || !/^\d{2}:\d{2}$/.test(f.start)) return setErr('Informe o dia e o horário.')
    if (!f.street.trim()) return setErr('Informe a rua.')
    if (total < 0) return setErr('O total não pode ficar negativo.')
    const client = clientById(s, f.clientId)
    const patch = {
      date: f.date, start: f.start, minutes: Math.max(10, Number(f.minutes) || b.minutes), size: f.size, price, fee, total, notes: f.notes.trim(),
      address: { street: f.street.trim(), number: f.number.trim(), district: f.district.trim(), city: f.city.trim(), cep: digits(f.cep), ref: f.ref.trim(), ...(f.water ? { water: f.water } : {}), ...(addrChanged && geo.point ? { lat: geo.point.lat, lng: geo.point.lng, km: geo.km } : {}) },
      ...(addrChanged && geo.km != null ? { km: geo.km } : {}),
    }
    if (f.clientId && f.clientId !== b.clientId) { patch.clientId = f.clientId; patch.carId = client?.cars?.find((x) => x.size === f.size)?.id || client?.cars?.[0]?.id || null }
    editBooking(b.id, patch)
    if (f.status !== b.status) setBookingStatus(b.id, f.status)
    toast('Agendamento atualizado.')
    onDone()
  }
  return (
    <div className="bs">
      {onBack && <button type="button" className="link-btn bs-back" onClick={onBack}><ChevronLeft aria-hidden="true" />Voltar aos detalhes</button>}
      <div className="hstack wrap" style={{ gap: 8 }}><span className="pill neutral num">{b.code}</span>{b.payment.status === 'pago' && <span className="pill good">Pago · {b.payment.method}</span>}</div>

      <fieldset className="ef">
        <legend>Quando</legend>
        <div className="row-fields">
          <Input label="Dia" type="date" value={f.date} onChange={set('date')} />
          <Input label="Horário" type="time" step="300" value={f.start} onChange={set('start')} />
          <NumberInput label="Duração" suffix="min" decimals={0} max={600} value={f.minutes} onChange={(v) => setF((x) => ({ ...x, minutes: v }))} />
        </div>
        {busy && <p className="ef-warn"><TriangleAlert aria-hidden="true" />Esse horário não está entre os livres da agenda. Confira se não bate com outra lavagem.</p>}
        <Select label="Situação" value={f.status} onChange={set('status')}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </fieldset>

      <fieldset className="ef">
        <legend>Cliente e carro</legend>
        <div className="row-fields">
          <Select label="Cliente" value={f.clientId} onChange={set('clientId')}>
            {!f.clientId && <option value="">Cliente removido — escolha outro</option>}
            {[...s.clients].sort((a, c2) => a.name.localeCompare(c2.name)).map((c) => <option key={c.id} value={c.id}>{c.name} · {phoneMask(c.phone)}</option>)}
          </Select>
          <Select label="Porte" value={f.size} onChange={onSize}>{SIZES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </div>
      </fieldset>

      <fieldset className="ef">
        <legend>Endereço</legend>
        <CepField value={f.cep} onChange={(v) => setF((x) => ({ ...x, cep: v }))} onFound={onCep} />
        <div className="row-fields ef-addr">
          <Input label="Rua" value={f.street} onChange={set('street')} />
          <Input label="Número" ref={numberRef} value={f.number} onChange={set('number')} />
        </div>
        <div className="row-fields">
          <Input label="Bairro" value={f.district} onChange={set('district')} />
          <Input label="Cidade" value={f.city} onChange={set('city')} placeholder="Belo Horizonte" />
        </div>
        <div className="row-fields">
          <Input label="Complemento ou referência" value={f.ref} onChange={set('ref')} />
          <Select label="Água" value={f.water} onChange={set('water')}>
            {!f.water && <option value="">Não informado</option>}
            <option value="cliente">Tem torneira e tomada</option>
            <option value="nossa">Falta torneira ou tomada</option>
          </Select>
        </div>
        {addrChanged && (geo.loading ? <p className="muted" style={{ fontSize: 13.5 }}>Calculando a nova distância…</p>
          : newFee ? (
            <div className="banner aqua"><MapPin aria-hidden="true" /><span className="grow num">Novo endereço fica a <b>{fmtKm(geo.km)}</b>. Deslocamento: <b>{newFee.fee ? money(newFee.fee) : 'grátis'}</b>.</span>
              {numBR(f.fee) !== newFee.fee && <Button size="sm" variant="ghost" onClick={() => setF((x) => ({ ...x, fee: strBR(newFee.fee) }))}>Usar este valor</Button>}</div>
          ) : geo.error ? <p className="muted" style={{ fontSize: 13.5 }}>{geo.error}</p> : null)}
      </fieldset>

      <fieldset className="ef">
        <legend>Valores</legend>
        <div className="row-fields">
          <MoneyInput label="Lavagem" value={f.price} onChange={money$('price')} />
          <MoneyInput label="Deslocamento" value={f.fee} onChange={money$('fee')} />
          <MoneyInput label="Adicional ou desconto" allowNegative value={f.extra} onChange={money$('extra')} hint="Toque no sinal para trocar entre adicional e desconto." />
        </div>
        <div className="ef-total"><span>Total{b.payment.status === 'pago' && total !== b.total ? ' (o pagamento lançado será ajustado)' : ''}</span><b className="num">{money(total)}</b></div>
      </fieldset>

      <Textarea label="Observações" value={f.notes} onChange={set('notes')} />
      {err && <p className="field-error" role="alert">{err}</p>}
      <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <Button variant="ghost" onClick={onDone}>Cancelar</Button>
        <Button icon={Save} onClick={save}>Salvar alterações</Button>
      </div>
    </div>
  )
}

// Agendamento feito pela equipe (cliente ligou ou mandou WhatsApp)
export function NewBookingSheet({ open, onClose, preset }) {
  const s = useStore()
  const toast = useToast()
  const [clientId, setClientId] = useState('')
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [origin, setOrigin] = useState('')
  const [refCode, setRefCode] = useState('')
  const [size, setSize] = useState('M')
  const [model, setModel] = useState('')
  const [district, setDistrict] = useState('')
  const [city, setCity] = useState('Belo Horizonte')
  const [water, setWater] = useState('cliente')
  const [street, setStreet] = useState('')
  const [number, setNumber] = useState('')
  const [cep, setCep] = useState('')
  const numberRef = useRef(null)
  const streetRef = useRef(null)
  const [date, setDate] = useState(today())
  const [time, setTime] = useState('')
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState('')
  // Valor da lavagem: começa no preço padrão do porte e pode ser trocado (ex.: parente, cortesia, combinado)
  const [priceTxt, setPriceTxt] = useState('')
  const [priceEdited, setPriceEdited] = useState(false)
  // Horário: a lista mostra os livres da grade, mas a equipe pode digitar qualquer um (ex.: 18:00 para um cliente específico)
  const [freeTime, setFreeTime] = useState(false)
  useEffect(() => {
    if (!open) return
    setDate(preset?.date || today()); setTime(preset?.time || ''); setErr(''); setPriceEdited(false)
    setFreeTime(false); setOrigin(preset?.origin || ''); setRefCode(preset?.ref || '')
    if (preset?.clientId) setClientId(preset.clientId)
    // Vindo da calculadora de valor: porte, valor combinado, endereço e contato já preenchidos
    if (preset?.size) setSize(preset.size)
    if (preset?.price != null) { setPriceTxt(moneyText(preset.price)); setPriceEdited(true) }
    if (preset?.street != null) { setCep(preset.cep || ''); setStreet(preset.street || ''); setNumber(preset.number || ''); setDistrict(preset.district || ''); setCity(preset.city || 'Belo Horizonte') }
    if (preset?.newName) setNewName(preset.newName)
    if (preset?.newPhone) setNewPhone(preset.newPhone)
  }, [open]) // eslint-disable-line
  const client = s.clients.find((c) => c.id === clientId)
  useEffect(() => {
    if (!client) return
    const car = client.cars?.[0]; if (car) { setSize(sizeKey(car.size)); setModel(car.model) }
    const a = client.addresses?.[client.addresses.length - 1]
    if (a) { setStreet(a.street || ''); setNumber(a.number || ''); setDistrict(a.district && a.district !== 'Minha localização' ? a.district.replace(/\s*\((BH|Centro)\)\s*$/, '') : ''); setCity(a.city || 'Belo Horizonte'); setCep(cepMask(a.cep)) }
  }, [clientId]) // eslint-disable-line
  const sz = sizeInfo(size)
  const stdPrice = priceFor(s, size)
  useEffect(() => { if (!priceEdited) setPriceTxt(moneyText(stdPrice)) }, [stdPrice, priceEdited, open])
  const price = priceEdited ? round2(parseBR(priceTxt)) : stdPrice
  const custom = priceEdited && price !== stdPrice
  const geo = useAddressDistance({ street, number, district, city, cep }, s.settings, { enabled: open })
  // CEP achado: troca rua, bairro e cidade; se a rua mudou, o número antigo não vale mais. Depois é só digitar o número.
  const onCep = (d) => {
    if (d.street) { if (d.street !== street) setNumber(''); setStreet(d.street); setDistrict(d.district || '') }
    else if (d.city && d.city !== city) { setStreet(''); setNumber(''); setDistrict(d.district || '') } // CEP geral de outra cidade: a rua que estava não vale
    else if (d.district) setDistrict(d.district)
    if (d.city) setCity(d.city)
    requestAnimationFrame(() => (d.street ? numberRef : streetRef).current?.focus())
  }
  const point = geo.point
  const kmv = geo.km
  const fee = travelFee(kmv, s.settings)
  const mins = washMinutes(s, size)
  const slots = availableSlots(s, date, mins, undefined, { team: true })
  const typing = freeTime || Boolean(time && !slots.includes(time)) // horário fora da lista: vira campo de digitar
  const warn = timeWarnings(s, date, time, mins)
  const save = () => {
    if (time && !/^\d{2}:\d{2}$/.test(time)) return setErr('Informe o horário no formato 18:00.')
    if (!clientId && (newName.trim().length < 2 || digits(newPhone).length < 10)) return setErr('Escolha um cliente ou informe nome e WhatsApp do novo cliente.')
    if (priceEdited && (priceTxt.trim() === '' || !(price >= 0))) return setErr('Informe o valor da lavagem.')
    if (!street.trim() || !time) return setErr('Preencha endereço e horário.')
    if (geo.loading) return setErr('Aguarde: calculando a distância.')
    if (!point) return setErr(geo.error || 'Não achamos esse endereço no mapa. Confira bairro e cidade.')
    if (origin === 'parceiro' && !refCode && (s.referrers || []).length) return setErr('Escolha qual parceiro indicou o cliente.')
    const ref = origin === 'parceiro' && refCode ? { ref: refCode } : {}
    const cid = clientId || upsertClient({ name: newName.trim(), phone: digits(newPhone), ...(origin ? { origin } : {}), ...ref })
    const cl = s.clients.find((c) => c.id === cid)
    // cliente já cadastrado sem origem: a equipe pode marcar agora
    if (clientId && origin && !cl?.origin) upsertClient({ id: cid, origin, ...ref })
    const firstBooking = !s.bookings.some((x) => x.clientId === cid && x.status !== 'cancelado')
    let carId = cl?.cars?.find((c) => c.model === model && c.size === size)?.id
    if (!carId) carId = addCar(cid, { model: model.trim() || `Carro ${sz.name.toLowerCase()}`, size, color: '', plate: '' })
    const address = { label: 'Casa', street: street.trim(), number: number.trim(), district: district.trim(), city: city.trim(), cep: digits(cep), km: kmv, lat: point.lat, lng: point.lng, water }
    if (!cl?.addresses?.some((a) => a.street === address.street && a.number === address.number)) upsertClient({ id: cid, addresses: [...(cl?.addresses || []), { id: 'ad_' + Date.now(), ...address }] })
    const b = createBooking({ clientId: cid, carId, size, price, fee: fee.fee, extras: [], total: price + (fee.fee || 0), date, start: time, minutes: mins, address, km: kmv, notes: notes.trim(), paymentMethod: 'Pix', status: 'confirmado', ...(origin && firstBooking ? { origin, ...ref } : {}), history: [{ status: 'agendado', at: new Date().toISOString() }, { status: 'confirmado', at: new Date().toISOString() }] })
    toast(`Agendado ${b.code} · ${dateLong(date)} ${time}`)
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Novo agendamento" wide>
      <div className="stack" style={{ gap: 14 }}>
        <Select label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">+ Novo cliente</option>
          {[...s.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name} · {phoneMask(c.phone)}</option>)}
        </Select>
        {!clientId && <div className="row-fields"><Input label="Nome" value={newName} onChange={(e) => setNewName(e.target.value)} /><Input label="WhatsApp" type="tel" inputMode="tel" autoComplete="off" placeholder={PHONE_PLACEHOLDER} value={newPhone} onChange={(e) => setNewPhone(phoneMask(e.target.value))} /></div>}
        {(!clientId || (client && !client.origin && !s.bookings.some((x) => x.clientId === client.id && x.status !== 'cancelado'))) && (
          <OriginPicker value={origin} onChange={setOrigin} refCode={refCode} onRef={setRefCode} hint="Quem chamou pelo anúncio do WhatsApp é Anúncio. Se a mensagem veio com “código de indicação”, é Parceiro." />
        )}
        <div className="row-fields">
          <Select label="Porte" value={size} onChange={(e) => setSize(e.target.value)}>{SIZES.map((x) => <option key={x.id} value={x.id}>{x.name} · {money(priceFor(s, x.id))}</option>)}</Select>
          <Input label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Ex.: Onix" />
          <div className="price-field">
            <MoneyInput label="Valor da lavagem" value={priceTxt} onChange={(v) => { setPriceTxt(v); setPriceEdited(true) }}
              hint={custom ? undefined : 'Preço padrão do porte. Mude se combinou outro valor.'} />
            {custom && <p className="field-hint">Padrão: {money(stdPrice)}. <button type="button" className="link-btn" onClick={() => setPriceEdited(false)}>Voltar ao padrão</button></p>}
          </div>
        </div>
        <CepField value={cep} onChange={setCep} onFound={onCep} />
        <div className="row-fields">
          <Input label="Rua" ref={streetRef} value={street} onChange={(e) => setStreet(e.target.value)} />
          <Input label="Número" ref={numberRef} value={number} onChange={(e) => setNumber(e.target.value)} />
        </div>
        <div className="row-fields">
          <Input label="Bairro" value={district} onChange={(e) => setDistrict(e.target.value)} />
          <Input label="Cidade" value={city} onChange={(e) => setCity(e.target.value)} />
          <Select label="Água" value={water} onChange={(e) => setWater(e.target.value)}>
            <option value="cliente">Tem torneira e tomada</option>
            <option value="nossa">Falta torneira ou tomada</option>
          </Select>
        </div>
        <div className="row-fields">
          <Input label="Dia" type="date" value={date} onChange={(e) => { setDate(e.target.value); setTime('') }} />
          {typing ? (
            <div className="price-field">
              <Input label="Horário" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
              <p className="field-hint">Qualquer horário. <button type="button" className="link-btn" onClick={() => { setFreeTime(false); setTime('') }}>Ver os horários livres</button></p>
            </div>
          ) : (
            <Select label="Horário" value={time} onChange={(e) => { if (e.target.value === '__outro') { setFreeTime(true); setTime('') } else setTime(e.target.value) }}>
              <option value="">{slots.length ? 'Escolha' : 'Sem horários livres na grade'}</option>
              {slots.map((h) => <option key={h}>{h}</option>)}
              <option value="__outro">Outro horário…</option>
            </Select>
          )}
        </div>
        {time && (warn.clashes.length > 0 || warn.closedDay || warn.offHours || warn.blocked) && (
          <div className="banner sun" role="status">
            <TriangleAlert aria-hidden="true" />
            <span className="grow">
              {warn.clashes.length > 0 && <>Já tem lavagem às {warn.clashes.map((x) => x.start).join(' e ')} nesse dia, com menos de {minutesLabel(spanOf(mins, s.settings))} de diferença. </>}
              {warn.blocked && <>Esse horário está bloqueado em Configurações › Folgas e bloqueios{warn.blockNote ? ` (${warn.blockNote})` : ''}. </>}
              {warn.closedDay && <>Esse dia da semana não está aberto para os clientes. </>}
              {warn.offHours && <>Fora do horário de atendimento ({pad(warn.open)}h às {pad(warn.close)}h). </>}
              Dá para agendar mesmo assim.
            </span>
          </div>
        )}
        <Textarea label="Observações" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="banner aqua"><span className="grow num">{sz.name} {money(price)}{custom ? ` (padrão ${money(stdPrice)})` : ''} + deslocamento {geo.loading ? 'calculando…' : !point ? '—' : fee.outOfArea ? `fora da área (${fmtKm(kmv)})` : `${fee.fee ? money(fee.fee) : 'grátis'} (${fmtKm(kmv)})`} = <b>{money(price + (fee.fee || 0))}</b></span></div>
        {err && <p className="field-error" role="alert">{err}</p>}
        <Button block onClick={save} arrow>Agendar</Button>
      </div>
    </Sheet>
  )
}
