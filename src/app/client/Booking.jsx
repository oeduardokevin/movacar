import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { ChevronLeft, Car, MapPin, CalendarDays, LocateFixed, Check, MessageCircle, CalendarPlus, Home, Building2, Briefcase, Clock3, Sparkles, Copy, Loader2, Navigation, ShieldCheck, Pencil, Plus, Sun, Sunset, ArrowRight, ChevronDown, Handshake } from 'lucide-react'
import { BRAND, BASE, SIZES, SERVICE, PAYMENT_METHODS, EXTRAS, WATER, ORIGINS, sizeKey } from '../../config'
import { copyText } from '../../components/CodeChip'
import { useStore, createBooking, upsertClient, login, addCar, sizeInfo, priceFor, washMinutes, REMOTE, bookOnline, refreshPublic, referrerPublic } from '../../lib/store'
import { availableSlots, nextOpenDays, firstBookableDay, hoursFor, minAdvanceHours } from '../../lib/schedule'
import { travelFee, getPosition, lookupCEP, reverseGeocode, useAddressDistance } from '../../lib/geo'
import { money, money0, km as fmtKm, weekday, fromISODate, dateLong, dateShort, monthName, today, phoneMask, digits, pad, cepMask, PHONE_PLACEHOLDER } from '../../lib/format'
import { Button, Input, Textarea, Logo, StatusPill, spring, softSpring, useToast } from '../../components/ui'
import RouteMap from '../../components/RouteMap'
import LaunchScreen from '../../components/LaunchScreen'
import DatePicker from './DatePicker'
import { promoInfo, promoFor, promoPrice, promoWhen, promoOff, promoOffLabel, promoCovers } from '../../lib/promo'
import { trackBookingStart, trackBookingLead, trackBooked, onConsentChange } from '../../lib/pixel'
import './booking.css'
import { siteHref } from '../../lib/hosts'
import { savedOrigin, savedRef } from '../../lib/origin'

const STEPS = [
  { id: 'carro', label: 'Carro' },
  { id: 'local', label: 'Local' },
  { id: 'horario', label: 'Horário' },
  { id: 'revisao', label: 'Confirmar' },
]
// Confetes da tela de agendado: posições fixas (não mudam a cada render)
const CONFETTI = Array.from({ length: 16 }, (_, k) => {
  const a = (k / 16) * Math.PI * 2 + (k % 2 ? 0.2 : -0.1)
  const d = 70 + (k * 37) % 50
  return { x: Math.cos(a) * d * 1.5, y: Math.sin(a) * d - 30, r: (k * 67) % 360, color: ['var(--aqua)', 'var(--sun)', 'var(--good)', '#7aa7ff'][k % 4] }
})
const PLACE_TYPES = [
  { id: 'casa', label: 'Casa', short: 'Casa', icon: Home },
  { id: 'predio', label: 'Garagem de prédio', short: 'Prédio', icon: Building2 },
  { id: 'empresa', label: 'Empresa', short: 'Empresa', icon: Briefcase },
]

function icsFor(b, clientName) {
  const [y, m, d] = b.date.split('-')
  const [hh, mm] = b.start.split(':').map(Number)
  const endMin = hh * 60 + mm + b.minutes
  const dt = (h, mi) => `${y}${m}${d}T${pad(h)}${pad(mi)}00`
  const body = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Movacar//PT', 'BEGIN:VEVENT',
    `UID:${b.id}@movacar`, `DTSTART:${dt(hh, mm)}`, `DTEND:${dt(Math.floor(endMin / 60), endMin % 60)}`,
    `SUMMARY:${SERVICE.name} · ${BRAND.name}`, `LOCATION:${[b.address.street, b.address.number, b.address.district].filter(Boolean).join(', ')}`,
    `DESCRIPTION:Código ${b.code}. Cliente ${clientName}. Total ${money(b.total)}.`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(body)}`
}

export default function Booking() {
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const me = s.session?.role === 'client' ? s.clients.find((c) => c.id === s.session.id) : null
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [done, setDone] = useState(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const copyCode = async () => {
    if (!done) return
    if (await copyText(done.code)) { setCodeCopied(true); toast(`Código ${done.code} copiado.`); setTimeout(() => setCodeCopied(false), 2500) }
    else toast(`Anote seu código: ${done.code}`)
  }
  const [sending, setSending] = useState(false)
  const [needsLogin, setNeedsLogin] = useState(false)
  const [launching, setLaunching] = useState(false)
  useEffect(() => { refreshPublic() }, [])
  // Meta Pixel: entrou no agendamento. Se a pessoa ainda não respondeu sobre os cookies, conta assim que aceitar.
  useEffect(() => { if (trackBookingStart()) return undefined; const off = onConsentChange(() => { if (trackBookingStart()) off() }); return off }, [])
  const goTrack = () => { setLaunching(true); setTimeout(() => navigate('/app/agendamentos'), 1050) }

  // Carro
  const [carId, setCarId] = useState(me?.cars?.[0]?.id || '')
  const [size, setSize] = useState(SIZES.some((x) => x.id === params.get('porte')) ? params.get('porte') : me?.cars?.[0]?.size || '')
  const [model, setModel] = useState('')
  // Local
  const lastAddr = me?.addresses?.[me.addresses.length - 1]
  const cleanDistrict = (d) => (!d || d === 'Minha localização' ? '' : d.replace(/\s*\((BH|Centro)\)\s*$/, ''))
  const [district, setDistrict] = useState(cleanDistrict(lastAddr?.district))
  const [city, setCity] = useState(lastAddr?.city || 'Belo Horizonte')
  const [gps, setGps] = useState(null)
  const [gpsErr, setGpsErr] = useState('')
  const [locating, setLocating] = useState(false)
  const [street, setStreet] = useState(lastAddr?.street || '')
  const [number, setNumber] = useState(lastAddr?.number || '')
  const [ref, setRef] = useState(lastAddr?.ref || '')
  const [place, setPlace] = useState('casa')
  const [water, setWater] = useState(lastAddr?.water === 'nossa' ? 'nossa' : 'cliente')
  const [waterTouched, setWaterTouched] = useState(Boolean(lastAddr?.water))
  const [cep, setCep] = useState(cepMask(lastAddr?.cep))
  const [cepErr, setCepErr] = useState('')
  const [cepLoading, setCepLoading] = useState(false)
  // Horário
  const days = useMemo(() => nextOpenDays(s, 14), [s])
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [picker, setPicker] = useState(false)
  const [promoBlocked, setPromoBlocked] = useState(false) // o servidor avisou que este WhatsApp já usou a promoção
  const opensOn = firstBookableDay(s) // se a agenda ainda não abriu, é o primeiro dia de atendimento
  const otherDate = date && !days.includes(date) ? date : '' // dia escolhido no calendário, fora da tira
  // Revisão
  const [pay, setPay] = useState('Pix')
  const [dirty, setDirty] = useState(false)
  const [notes, setNotes] = useState('')
  // Como conheceu: só para quem agenda pela primeira vez. Vem marcado quando deu para saber pelo link (anúncio, Google...)
  const [origin, setOrigin] = useState(() => savedOrigin() || '')
  // Veio pelo link/QR Code de um parceiro (oficina, concessionária): o código vai junto para a comissão
  const [refCode] = useState(() => savedRef())
  const [refName, setRefName] = useState('')
  useEffect(() => { if (refCode) referrerPublic(refCode).then((r) => setRefName(r?.name || '')) }, [refCode])
  const refPart = origin === 'parceiro' && refCode ? { ref: refCode } : {}
  const firstTime = !me || !s.bookings.some((b) => b.clientId === me.id && b.status !== 'cancelado')
  const [name, setName] = useState(me?.name || '')
  const [phone, setPhone] = useState(me ? phoneMask(me.phone) : '')
  const [errors, setErrors] = useState({})
  const [addrEdit, setAddrEdit] = useState(false) // mostra bairro e cidade para editar
  const [showNotes, setShowNotes] = useState(false)
  const [nudge, setNudge] = useState(0) // treme o botão quando falta algo
  const clearErr = (k) => setErrors((e) => (e[k] ? { ...e, [k]: '' } : e))

  const selectedCar = me?.cars?.find((c) => c.id === carId)
  const effSize = selectedCar ? sizeKey(selectedCar.size) : size ? sizeKey(size) : ''
  const sz = effSize ? sizeInfo(effSize) : null
  const listPrice = effSize ? priceFor(s, effSize) : 0
  // Promoção de primeira lavagem: vale pela data escolhida e para quem ainda não lavou com a gente
  const promoOn = promoInfo(s.settings)
  const promo = promoFor(s, { date, clientId: me?.id, phone: digits(phone), blocked: promoBlocked })
  const price = promoPrice(promo, listPrice, effSize)
  const geo = useAddressDistance({ street, number, district, city, cep, gps }, s.settings, { enabled: step >= 1 })
  const point = geo.point
  const kmv = geo.km
  const fee = travelFee(kmv, s.settings)
  const extra = dirty ? EXTRAS[0].price : 0
  const total = price + (fee.fee || 0) + extra
  // Tempo do serviço (categoria + extra de carro muito sujo). Não aparece para o cliente: só ocupa a agenda
  // e faz as etapas que ele acompanha no app avançarem no ritmo certo.
  const minutes = effSize ? washMinutes(s, effSize, dirty) : 90
  const dirtyMinutes = effSize ? washMinutes(s, effSize, true) : 0
  const slots = useMemo(() => (date && sz ? availableSlots(s, date, minutes) : []), [s, date, sz, minutes])
  // "Carro muito sujo" pede mais tempo: só dá se o horário escolhido comportar a lavagem pesada
  const dirtyFits = dirty || !date || !time || !sz || availableSlots(s, date, dirtyMinutes).includes(time)
  const dirtyPastClose = !dirtyFits && Boolean(date && time) && (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + dirtyMinutes > hoursFor(s.settings, date).close * 60)

  useEffect(() => { if (time && !slots.includes(time)) setTime('') }, [slots, time])
  useEffect(() => { if (!date && days.length) { const first = days.find((d) => sz && availableSlots(s, d, minutes).length); if (first) setDate(first) } }, [days, sz]) // eslint-disable-line
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }, [step])
  // Meta Pixel: chegou na escolha do horário (carro e endereço já informados). Conta uma vez só.
  const leadSent = useRef(false)
  useEffect(() => { if (step === 2 && !leadSent.current && trackBookingLead(price)) leadSent.current = true }, [step]) // eslint-disable-line

  // O que falta para seguir (o botão fica sempre ativo; ao tocar, mostramos o que falta no próprio campo)
  const problem = (k = step) => {
    if (k === 0) {
      if (!effSize) return { field: 'size', msg: 'Escolha a categoria do carro.' }
      if (!selectedCar && model.trim().length < 2) return { field: 'model', msg: 'Informe o modelo do carro.' }
    }
    if (k === 1) {
      if (street.trim().length < 2) return cep.replace(/\D/g, '').length === 8 || gps ? { field: 'street', msg: 'Informe a rua.' } : { field: 'cep', msg: 'Digite o CEP ou use sua localização.' }
      if (!number.trim()) return { field: 'number', msg: 'Informe o número.' }
      if (geo.loading) return { toast: 'Calculando a distância até você…' }
      if (fee.outOfArea) return { field: 'area', msg: `Por enquanto atendemos até ${s.settings.maxKm} km.` }
      if (!point || kmv == null) return { field: 'street', msg: geo.error || 'Não achamos esse endereço. Confira a rua e o bairro.' }
    }
    if (k === 2 && !(date && time)) return { field: 'time', msg: 'Escolha um horário.' }
    return null
  }
  const canNext = !problem()

  const go = (n) => { setDir(n > step ? 1 : -1); setStep(n); setErrors({}) }
  const next = () => {
    const pb = problem()
    if (pb) {
      setNudge((v) => v + 1)
      if (pb.toast) { toast(pb.toast); return }
      setErrors({ [pb.field]: pb.msg })
      const el = document.getElementById(`bk-${pb.field}`)
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (el.matches('input')) setTimeout(() => el.focus({ preventScroll: true }), 250) }
      return
    }
    if (step < 3) go(step + 1)
    else confirm()
  }

  const locate = async () => {
    setGpsErr(''); setLocating(true)
    try {
      const p = await getPosition()
      setGps(p)
      const a = await reverseGeocode(p)
      if (a) {
        if (a.street) setStreet(a.street)
        if (a.number && !number) setNumber(a.number)
        if (a.district) setDistrict(a.district)
        if (a.city) setCity(a.city)
        if (a.cep.length === 8) setCep(cepMask(a.cep))
      }
      setErrors({})
      if (!a?.number && !number) setTimeout(() => document.getElementById('bk-number')?.focus(), 200)
    } catch (e) { setGpsErr(e.message) } finally { setLocating(false) }
  }

  const buscarCep = async (value = cep) => {
    setCepErr(''); setCepLoading(true)
    try {
      const data = await lookupCEP(value)
      setGps(null)
      if (data.street) setStreet(data.street)
      setDistrict(data.district || '')
      if (data.city) setCity(data.city)
      setErrors({})
      setTimeout(() => document.getElementById(data.street ? 'bk-number' : 'bk-street')?.focus(), 200)
    } catch (e) { setCepErr(e.message) } finally { setCepLoading(false) }
  }
  const onCep = (v) => {
    const m = cepMask(v)
    setCep(m); setCepErr('')
    if (m.replace(/\D/g, '').length === 8 && m !== cep) buscarCep(m)
  }
  // Mudou o endereço na mão: deixa de usar o ponto do GPS
  const editAddr = (setter, k) => (e) => { setter(e.target.value); if (gps) setGps(null); if (k) clearErr(k) }

  function confirm() {
    const er = {}
    if (name.trim().length < 2) er.name = 'Informe seu nome.'
    if (digits(phone).length < 10) er.phone = 'Informe o WhatsApp com DDD.'
    setErrors(er)
    if (Object.keys(er).length) return
    const address = { label: PLACE_TYPES.find((p) => p.id === place)?.label, street: street.trim(), number: number.trim(), district: district.trim(), city: city.trim(), cep: cep.replace(/\D/g, ''), ref: ref.trim(), lat: point?.lat, lng: point?.lng, km: kmv, place, water }
    if (REMOTE) return confirmRemote(address)
    let clientId = me?.id
    if (!clientId) clientId = upsertClient({ name: name.trim(), phone: digits(phone), ...(origin ? { origin, ...refPart } : {}) })
    else upsertClient({ id: clientId, name: name.trim() })
    let cid = carId
    if (!selectedCar) cid = addCar(clientId, { model: model.trim() || `Carro ${sz.name.toLowerCase()}`, color: '', size: effSize, plate: '' })
    upsertClient({ id: clientId, addresses: [...((me?.addresses || []).filter((a) => !(a.street === address.street && a.number === address.number))), { id: 'ad_' + Date.now(), ...address }] })
    const b = createBooking({
      clientId, carId: cid, size: effSize, price, fee: fee.fee, extras: dirty ? ['sujo'] : [], total,
      ...(promo ? { promo: { kind: 'primeira', listPrice } } : {}),
      date, start: time, minutes, address, km: kmv, notes: notes.trim(), paymentMethod: pay,
      ...(origin && firstTime ? { origin, ...refPart } : {}),
    })
    login({ role: 'client', id: clientId })
    trackBooked(b)
    setDone(b)
  }

  async function confirmRemote(address) {
    setSending(true)
    try {
      const res = await bookOnline({
        client: { name: name.trim(), phone: digits(phone) },
        car: selectedCar ? { id: selectedCar.id } : { model: model.trim() || `Carro ${sz.name.toLowerCase()}`, color: '' },
        address,
        booking: { size: effSize, date, start: time, minutes, fee: fee.fee || 0, extras: dirty ? ['sujo'] : [], km: kmv, notes: notes.trim(), paymentMethod: pay, promo: Boolean(promo), ...(origin && firstTime ? { origin, ...refPart } : {}) },
      })
      setNeedsLogin(Boolean(res.needsLogin) && s.session?.role !== 'admin')
      trackBooked(res.booking) // Meta Pixel: agendamento confirmado
      setDone(res.booking)
    } catch (e) {
      toast(e.message)
      if (e.code === 'HORARIO_OCUPADO' || e.code === 'ANTECEDENCIA' || e.code === 'HORARIO_BLOQUEADO') { setTime(''); go(2) }
      if (e.code === 'PROMO_USADA') setPromoBlocked(true) // o total volta ao preço normal; a pessoa confere e confirma de novo
    } finally { setSending(false) }
  }

  const waText = done && `Olá! Acabei de agendar pelo site.\nCódigo: ${done.code}\n${SERVICE.name} · ${sz?.name}\n${dateLong(done.date)} às ${done.start}\nEndereço: ${done.address.street}, ${done.address.number} (${done.address.district})\nÁgua e energia: ${done.address.water === 'nossa' ? 'não tenho torneira ou tomada perto do carro' : 'tenho torneira e tomada'}\nTotal: ${money(done.total)} · ${pay}\nNome: ${name}`

  if (done) {
    const doneSize = sizeInfo(done.size)
    const cap = (t) => t.replace(/^./, (c) => c.toUpperCase())
    const listP = done.promo?.listPrice
    const kmDone = done.km ?? done.address?.km
    const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${BASE.lat},${BASE.lng}&destination=${done.address?.lat != null ? `${done.address.lat},${done.address.lng}` : encodeURIComponent([done.address?.street, done.address?.number, done.address?.district, done.address?.city].filter(Boolean).join(', '))}`
    const primary = s.session?.role === 'admin'
      ? <Button onClick={() => navigate('/app/agenda')} arrow>Ver na agenda</Button>
      : needsLogin ? <Button onClick={() => navigate('/app/entrar?perfil=cliente')} arrow>Entrar</Button>
      : <Button onClick={goTrack} loading={launching} icon={Navigation}>Acompanhar</Button>
    return (
      <div className="bk bk-done">
        <motion.div className="dn" data-clarity-mask="True" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
          <div className="dn-map">
            <RouteMap from={{ lat: BASE.lat, lng: BASE.lng, label: 'Base Movacar', sub: BRAND.neighborhood }}
              to={done.address?.lat != null ? { lat: done.address.lat, lng: done.address.lng, label: 'Você', sub: done.address.district } : null} km={kmDone} />
            <a className="dn-mapbtn" href={mapsUrl} target="_blank" rel="noopener"><MapPin aria-hidden="true" />Ver no mapa</a>
          </div>

          <div className="dn-sheet">
            <div className="dn-check-wrap" aria-hidden="true">
              {CONFETTI.map((c, k) => (
                <motion.i key={k} className="dn-confetti" style={{ background: c.color }}
                  initial={{ x: 0, y: 0, opacity: 0, rotate: 0, scale: 0.6 }} animate={{ x: c.x, y: [0, c.y, c.y + 26], opacity: [0, 1, 0], rotate: c.r, scale: 1 }}
                  transition={{ duration: 1.5, delay: 0.25 + k * 0.015, ease: [0.22, 1, 0.36, 1] }} />
              ))}
              <motion.span className="dn-ring" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }} />
              <motion.span className="dn-check" initial={{ scale: 0.3 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 14, delay: 0.12 }}>
                <svg viewBox="0 0 24 24"><motion.path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
                  initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.3, ease: 'easeOut' }} /></svg>
              </motion.span>
            </div>
            <h1>Agendado!</h1>
            <p className="dn-when"><b>{cap(dateLong(done.date))} · {done.start}</b><span>{SERVICE.name} · {doneSize.name}</span></p>

            <div className="dn-status"><span>Status do pedido</span><StatusPill status={done.status} /></div>

            <section className="dn-team" aria-label="Equipe">
              <div className="dn-team-top">
                <span className="dn-team-logo"><Logo size={46} tile /></span>
                <div className="dn-team-txt">
                  <b>Equipe {BRAND.name}</b>
                  <span><MapPin aria-hidden="true" />Sai de {BRAND.neighborhood}{kmDone != null ? ` · ${fmtKm(kmDone)} até você` : ''}</span>
                </div>
              </div>
              <div className="dn-team-actions">
                {primary}
                <Button variant="whats" icon={MessageCircle} href={`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener">WhatsApp</Button>
              </div>
            </section>

            <dl className="dn-list">
              <div><dt>Data do serviço</dt><dd>{dateShort(done.date)} · {done.start}</dd></div>
              <div><dt>Local</dt><dd>{done.address.street}, {done.address.number}</dd></div>
              <div><dt>Pagamento</dt><dd>{done.payment?.method || pay} <span className="pill good">No final</span></dd></div>
              <div className="dn-total"><dt>Total</dt><dd className="num">{listP && listP > done.price && <s>{money0(listP + (done.total - done.price))}</s>}{money(done.total)}</dd></div>
            </dl>
            <p className="dn-pay-note"><Clock3 aria-hidden="true" />Você só paga depois de ver o carro pronto.</p>

            <div className="dn-code">
              <span>Código da lavagem</span>
              <motion.button type="button" className={`done-code ${codeCopied ? 'copied' : ''}`} onClick={copyCode} aria-label={`Código ${done.code}. Tocar para copiar.`} whileTap={{ scale: 0.96 }}>
                <span className="num">{done.code}</span>
                {codeCopied ? <Check aria-hidden="true" className="dc-ico" /> : <Copy aria-hidden="true" className="dc-ico" />}
              </motion.button>
              <small className="muted">{codeCopied ? 'Copiado! Cole quando o app pedir o código.' : 'Serve para entrar no app em outro aparelho.'}</small>
            </div>
            <Button variant="ghost" icon={CalendarPlus} href={icsFor(done, name)} download={`lavagem-${done.code}.ics`} block>Adicionar à minha agenda</Button>
            {needsLogin && <small className="muted dn-note">Este WhatsApp já tem conta, então a equipe vai confirmar seu pedido pelo WhatsApp. Para acompanhar por aqui, entre com o número e o código de uma lavagem anterior sua.</small>}
          </div>
        </motion.div>

        <AnimatePresence>{launching && <LaunchScreen label="Preparando sua lavagem…" />}</AnimatePresence>
      </div>
    )
  }

  const cap = (t) => t.replace(/^./, (c) => c.toUpperCase())
  const minList = Math.min(...SIZES.map((x) => priceFor(s, x.id)))
  const promoLive = promoOn && !promoBlocked ? promoOn : null
  const fromPrice = promoLive ? Math.min(promoLive.price, minList) : minList
  const promoOffNow = promoOff(promoLive, s.settings.prices)
  const hasPromo = Boolean(promo && price < listPrice)
  const morning = slots.filter((h) => h < '12:00')
  const afternoon = slots.filter((h) => h >= '12:00')
  const ctaLabel = step === 3 ? 'Confirmar agendamento' : 'Continuar'
  const addrKnown = Boolean(street.trim() && (district.trim() || city.trim()))
  const showAddrFields = addrKnown || cep.replace(/\D/g, '').length === 8 || Boolean(gps) || Boolean(street.trim())
  const pickSlot = (h) => { setTime(h); clearErr('time') } // só marca o horário; a pessoa segue pelo botão Continuar

  const lines = [
    { k: 'car', icon: Car, label: 'Carro', value: sz ? `${selectedCar ? selectedCar.model : model.trim() || 'Carro'} · ${sz.name}` : '', to: 0 },
    { k: 'local', icon: MapPin, label: 'Local', value: point ? `${street}${number ? `, ${number}` : ''}${district ? ` · ${district}` : ''}` : '', to: 1 },
    { k: 'when', icon: CalendarDays, label: 'Quando', value: date && time ? `${cap(weekday(date, true))}, ${fromISODate(date).getDate()} de ${monthName(fromISODate(date).getMonth())} · ${time}` : '', to: 2 },
  ]
  const priceRows = (
    <ul className="bk-prices">
      <li><span>{SERVICE.name}</span><b className="num">{sz ? money(hasPromo ? listPrice : price) : "–"}</b></li>
      {hasPromo && <li className="promo"><span><Sparkles aria-hidden="true" />Desconto da 1ª lavagem</span><b className="num">− {money(listPrice - price)}</b></li>}
      <li><span>Deslocamento{point ? ` · ${fmtKm(kmv)}` : ''}</span><b className={`num ${point && !fee.fee ? 'free' : ''}`}>{point ? (fee.fee ? money(fee.fee) : 'Grátis') : '–'}</b></li>
      {dirty && <li><span>Carro muito sujo</span><b className="num">{money(extra)}</b></li>}
    </ul>
  )

  return (
    <div className={`bk step-${step}`}>
      <header className="bkh">
        <div className="bkh-in">
          <button type="button" className="bkh-back" aria-label={step === 0 ? 'Voltar' : 'Etapa anterior'} onClick={() => (step === 0 ? navigate(-1) : go(step - 1))}><ChevronLeft aria-hidden="true" /></button>
          <ol className="bkh-track" aria-label={`Etapa ${step + 1} de ${STEPS.length}`}>
            {STEPS.map((st, k) => (
              <li key={st.id} className={k === step ? 'cur' : k < step ? 'done' : ''}>
                <button type="button" disabled={k >= step} onClick={() => go(k)} aria-current={k === step ? 'step' : undefined} aria-label={k < step ? `${st.label}: concluída, voltar` : st.label}>
                  <span className="bkh-bar"><motion.i initial={false} animate={{ scaleX: k <= step ? 1 : 0 }} transition={{ type: 'spring', stiffness: 260, damping: 30 }} /></span>
                  <span className="bkh-lbl">{k < step && <Check aria-hidden="true" />}{st.label}</span>
                </button>
              </li>
            ))}
          </ol>
          <a href={siteHref()} className="bkh-logo" aria-label={`${BRAND.name}: ir para o site`}><Logo size={22} withText={false} /></a>
        </div>
      </header>

      <div className="bk-layout">
        <main className="bk-main" id="conteudo">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.section key={step} custom={dir} initial={{ opacity: 0, x: 28 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 * dir, transition: { duration: 0.12 } }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="bk-step">

              {step === 0 && (
                <>
                  <div className="bk-head">
                    <h1>Qual é o seu carro?</h1>
                    {promoOffNow && <p className="bk-promo"><Sparkles aria-hidden="true" /><span><b className="num">{promoOffLabel(promoOffNow, money0)}</b> na sua primeira lavagem</span></p>}
                  </div>

                  {me?.cars?.length > 0 && (
                    <div className="bk-group">
                      <span className="bk-label">Seus carros</span>
                      <div className="bk-cards">
                        {me.cars.map((c) => (
                          <button key={c.id} type="button" className={`bk-card mini ${carId === c.id ? 'sel' : ''}`} aria-pressed={carId === c.id} onClick={() => { setCarId(c.id); setSize(c.size); clearErr('size') }}>
                            <CarSilhouette size={sizeKey(c.size)} />
                            <span className="bc-txt"><b>{c.model}</b><small>{sizeInfo(c.size).name}</small></span>
                            <span className="bc-price num">{money0(priceFor(s, c.size))}</span>
                            <span className="bc-radio" aria-hidden="true">{carId === c.id && <Check />}</span>
                          </button>
                        ))}
                        <button type="button" className={`bk-card mini ${!carId ? 'sel' : ''}`} aria-pressed={!carId} onClick={() => { setCarId(''); setSize('') }}>
                          <span className="bc-plus" aria-hidden="true"><Plus /></span>
                          <span className="bc-txt"><b>Outro carro</b><small>Escolher a categoria</small></span>
                          <span className="bc-radio" aria-hidden="true">{!carId && <Check />}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {!selectedCar && (
                    <>
                      <div className="bk-group" id="bk-size" tabIndex={-1}>
                        {me?.cars?.length > 0 && <span className="bk-label">Categoria</span>}
                        <div className="bk-cards" role="radiogroup" aria-label="Categoria do carro">
                          {SIZES.map((x) => {
                            const lp = priceFor(s, x.id)
                            const pp = promoLive ? Math.min(promoLive.prices[x.id] ?? lp, lp) : lp
                            const sel = effSize === x.id
                            return (
                              <motion.button key={x.id} type="button" role="radio" aria-checked={sel} className={`bk-card ${sel ? 'sel' : ''}`} whileTap={{ scale: 0.985 }} transition={spring}
                                onClick={() => { setSize(x.id); clearErr('size'); if (model && !SIZES.find((y) => y.id === x.id).models.includes(model) && SIZES.some((y) => y.models.includes(model))) setModel('') }}>
                                <CarSilhouette size={x.id} />
                                <span className="bc-txt"><b>{x.name}</b><small>{x.models.slice(0, 3).join(', ')}…</small>{pp < lp && <em className="num"><Sparkles aria-hidden="true" />1ª lavagem {money0(pp)}</em>}</span>
                                <span className="bc-price"><b className="num">{money0(lp)}</b></span>
                                <span className="bc-radio" aria-hidden="true">{sel && <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={spring}><Check /></motion.span>}</span>
                              </motion.button>
                            )
                          })}
                        </div>
                        {errors.size && <p className="bk-err" role="alert">{errors.size}</p>}
                      </div>

                      <AnimatePresence initial={false}>
                        {sz && (
                          <motion.div key="model" className="bk-group" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: 'clip', overflowClipMargin: 8 }}>
                            <div className={`field ${errors.model ? 'has-error' : ''}`}>
                              <label htmlFor="bk-model">Modelo do carro</label>
                              <input id="bk-model" className="input" autoComplete="off" autoCapitalize="words" enterKeyHint="next" placeholder={`Ex.: ${sz.models[0]}`} value={model}
                                onChange={(e) => { setModel(e.target.value); clearErr('model') }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next() } }}
                                aria-invalid={errors.model ? 'true' : undefined} aria-describedby="bk-model-hint" required />
                              {errors.model
                                ? <span id="bk-model-hint" className="error" role="alert">{errors.model}</span>
                                : <span id="bk-model-hint" className="hint">Assim a equipe já chega sabendo qual é o carro.</span>}
                            </div>
                            <div className="bk-chips" aria-label="Modelos mais comuns">
                              {sz.models.map((m) => (
                                <button key={m} type="button" className={`bk-chip ${model === m ? 'sel' : ''}`} aria-pressed={model === m} onClick={() => { setModel(m); clearErr('model') }}>{m}</button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  )}

                  <IncludedBox />
                </>
              )}

              {step === 1 && (
                <>
                  <div className="bk-head">
                    <h1>Onde está o carro?</h1>
                    <p className="bk-sub">{s.settings.feeEnabled ? `Até ${s.settings.freeKm} km, o deslocamento é grátis.` : `Atendemos ${BRAND.area}.`}</p>
                  </div>

                  <div className="bk-group">
                    <button type="button" className={`bk-gps ${gps ? 'on' : ''}`} onClick={locate} disabled={locating} aria-busy={locating}>
                      <span className="bg-ico">{locating ? <Loader2 aria-hidden="true" className="spin" /> : gps ? <Check aria-hidden="true" /> : <LocateFixed aria-hidden="true" />}</span>
                      <span className="bg-txt"><b>{locating ? 'Localizando…' : gps ? 'Localização usada' : 'Usar minha localização'}</b><small>{gps ? 'Confira a rua e o número abaixo' : 'Mais rápido, se você está perto do carro'}</small></span>
                    </button>
                    {gpsErr && <p className="bk-err" role="alert">{gpsErr}</p>}
                    <div className="bk-or"><span>ou digite o CEP</span></div>
                    <div className={`field ${cepErr ? 'has-error' : ''}`}>
                      <label htmlFor="bk-cep" className="sr-only">CEP</label>
                      <span className="input input-affix bk-cep" data-invalid={cepErr || errors.cep ? 'true' : undefined}>
                        <input id="bk-cep" inputMode="numeric" autoComplete="postal-code" placeholder="CEP: 00000-000" value={cep} onChange={(e) => { onCep(e.target.value); clearErr('cep') }} aria-invalid={cepErr || errors.cep ? 'true' : undefined} aria-describedby="bk-cep-hint" />
                        {cepLoading ? <Loader2 aria-hidden="true" className="spin bk-cep-ico" /> : addrKnown && !gps ? <Check aria-hidden="true" className="bk-cep-ico ok" /> : null}
                      </span>
                      {(cepErr || errors.cep) && <span id="bk-cep-hint" className="error" role="alert">{cepErr || errors.cep}</span>}
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {showAddrFields && (
                      <motion.div key="addr" className="bk-group" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: 'clip', overflowClipMargin: 8 }}>
                        <div className="bk-addr">
                          <Input id="bk-street" label="Rua" autoComplete="address-line1" value={street} onChange={editAddr(setStreet, 'street')} error={errors.street} />
                          <Input id="bk-number" label="Número" inputMode="numeric" autoComplete="off" maxLength={8} value={number} onChange={(e) => { setNumber(e.target.value); clearErr('number') }} error={errors.number} />
                        </div>
                        {addrKnown && !addrEdit && district ? (
                          <p className="bk-place-line"><MapPin aria-hidden="true" /><span>{[district, city].filter(Boolean).join(', ')}</span><button type="button" onClick={() => setAddrEdit(true)}>Alterar</button></p>
                        ) : (
                          <div className="bk-addr even">
                            <Input label="Bairro" autoComplete="address-level3" value={district} onChange={editAddr(setDistrict)} />
                            <Input label="Cidade" autoComplete="address-level2" value={city} onChange={editAddr(setCity)} />
                          </div>
                        )}
                        <AnimatePresence mode="wait" initial={false}>
                          {geo.loading ? (
                            <motion.p key="calc" className="bk-dist calc" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Loader2 aria-hidden="true" className="spin" /><span>Calculando a distância…</span></motion.p>
                          ) : point ? (
                            <motion.p key={`km-${kmv}-${fee.fee}`} id="bk-area" className={`bk-dist ${fee.outOfArea ? 'bad' : fee.fee ? 'fee' : 'free'}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} aria-live="polite">
                              <MapPin aria-hidden="true" />
                              <span className="grow"><b className="num">{fmtKm(kmv)} da nossa base</b>{geo.precision === 'cidade' ? <small>Estimativa pela cidade: confira o bairro</small> : geo.precision === 'bairro' || geo.precision === 'cep' ? <small>Estimativa pelo bairro</small> : null}</span>
                              <strong className="num">{fee.outOfArea ? 'Fora da área' : fee.fee ? `+ ${money(fee.fee)}` : 'Sem taxa'}</strong>
                            </motion.p>
                          ) : geo.error ? <motion.p key="err" className="bk-err" role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{geo.error}</motion.p> : null}
                        </AnimatePresence>
                        {errors.area && <p className="bk-err" role="alert">{errors.area} Fale com a gente no WhatsApp.</p>}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="bk-group">
                    <span className="bk-label" id="bk-place-label">O carro fica em</span>
                    <div className="bk-seg" role="radiogroup" aria-labelledby="bk-place-label">
                      {PLACE_TYPES.map((p) => (
                        <button key={p.id} type="button" role="radio" aria-checked={place === p.id} className={place === p.id ? 'sel' : ''} onClick={() => { setPlace(p.id); if (!waterTouched) setWater(p.id === 'predio' ? 'nossa' : 'cliente') }}>
                          {place === p.id && <motion.span layoutId="seg-place" className="bk-seg-thumb" transition={spring} />}
                          <p.icon aria-hidden="true" /><span>{p.short}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bk-group">
                    <span className="bk-label" id="bk-water-label">Tem torneira e tomada perto do carro?</span>
                    <div className="bk-seg" role="radiogroup" aria-labelledby="bk-water-label">
                      {[['cliente', 'Sim'], ['nossa', 'Não']].map(([k, l]) => (
                        <button key={k} type="button" role="radio" aria-checked={water === k} className={water === k ? 'sel' : ''} onClick={() => { setWater(k); setWaterTouched(true) }}>
                          {water === k && <motion.span layoutId="seg-water" className="bk-seg-thumb" transition={spring} />}
                          <span>{l}</span>
                        </button>
                      ))}
                    </div>
                    {water === 'nossa' && <p className="bk-hint">Usamos a água e a energia do local. Sem torneira ou tomada perto do carro, combinamos com você pelo WhatsApp antes de confirmar.</p>}
                  </div>
                  <Input label={place === 'predio' ? 'Bloco, vaga e o que falar na portaria (opcional)' : 'Complemento ou referência (opcional)'} value={ref} onChange={(e) => setRef(e.target.value)} hint={place === 'predio' ? 'Confirme com o condomínio se a lavagem na garagem é permitida.' : undefined} />
                </>
              )}

              {step === 2 && (
                <>
                  <div className="bk-head">
                    <h1>Quando fica melhor?</h1>
                    <p className="bk-sub">{s.bookingStart && s.bookingStart > today() ? `Atendimentos a partir de ${fromISODate(opensOn).getDate()} de ${monthName(fromISODate(opensOn).getMonth())}. Você já pode garantir o seu horário.` : minAdvanceHours(s) > 0 ? `Agendamos com pelo menos ${minAdvanceHours(s)} horas de antecedência. Mostramos só os horários livres.` : 'Mostramos só os horários livres.'}</p>
                  </div>
                  <div className="bk-days" role="radiogroup" aria-label="Dia">
                    {days.map((d, k) => {
                      const dt = fromISODate(d)
                      const free = sz ? availableSlots(s, d, minutes).length : 0
                      const newMonth = k === 0 || fromISODate(days[k - 1]).getMonth() !== dt.getMonth()
                      return (
                        <button key={d} type="button" role="radio" aria-checked={date === d} disabled={!free} className={`bk-day ${date === d ? 'sel' : ''}`} onClick={() => { setDate(d); setTime(''); clearErr('time') }}
                          aria-label={`${dateLong(d)}${free ? `, ${free} horários livres` : ', lotado'}`}>
                          {date === d && <motion.span layoutId="day-thumb" className="bk-day-thumb" transition={spring} />}
                          <small>{weekday(d, true)}</small><b className="num">{dt.getDate()}</b><em>{free ? (newMonth ? monthName(dt.getMonth(), true) : <i className="dot" />) : 'lotado'}</em>
                        </button>
                      )
                    })}
                    <button type="button" className={`bk-day other ${otherDate ? 'sel' : ''}`} aria-haspopup="dialog" onClick={() => setPicker(true)}
                      ref={(el) => { if (el && otherDate) el.scrollIntoView({ block: 'nearest', inline: 'end' }) }}>
                      {otherDate && <motion.span layoutId="day-thumb" className="bk-day-thumb" transition={spring} />}
                      {otherDate
                        ? <><small>{weekday(otherDate, true)}</small><b className="num">{fromISODate(otherDate).getDate()}</b><em>{monthName(fromISODate(otherDate).getMonth(), true)}</em></>
                        : <><CalendarDays aria-hidden="true" /><em>Outra data</em></>}
                    </button>
                  </div>
                  <DatePicker open={picker} onClose={() => setPicker(false)} state={s} minutes={minutes} date={date} time={time}
                    onPick={(d, h) => { setDate(d); setTime(h); clearErr('time') }} />
                  {date && (
                    <div className="bk-group" id="bk-time" tabIndex={-1}>
                      <p className="bk-dayline"><b>{cap(dateLong(date))}</b>{promo && price < listPrice && <span className="bk-tag sun"><Sparkles aria-hidden="true" />1ª lavagem {money0(price)}</span>}</p>
                      {dirty && <p className="bk-hint">Carro muito sujo: mostramos só os horários com tempo para a lavagem pesada.</p>}
                      {promoLive && !promo && !promoCovers(promoLive, date) && <p className="bk-hint">Nesta data vale o preço normal. O desconto é para lavagens {promoWhen(promoLive) || `a partir de ${dateShort(promoLive.start)}`}.</p>}
                      {slots.length === 0 ? <p className="bk-hint">Sem horários neste dia. Escolha outro.</p> : (
                        [[Sun, 'Manhã', morning], [Sunset, 'Tarde', afternoon]].filter(([, , list]) => list.length).map(([Ico, label, list]) => (
                          <div key={label} className="bk-period">
                            <span className="bk-period-h"><Ico aria-hidden="true" />{label}</span>
                            <div className="bk-slots" role="radiogroup" aria-label={`Horários da ${label.toLowerCase()}`}>
                              {list.map((h) => (
                                <motion.button key={h} type="button" role="radio" aria-checked={time === h} className={`bk-slot num ${time === h ? 'sel' : ''}`} onClick={() => pickSlot(h)} whileTap={{ scale: 0.95 }} transition={spring}>
                                  {h}{time === h && <Check aria-hidden="true" />}
                                </motion.button>
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                      {errors.time && <p className="bk-err" role="alert">{errors.time}</p>}
                    </div>
                  )}
                </>
              )}

              {step === 3 && (
                <>
                  <div className="bk-head">
                    <h1>Confira e confirme</h1>
                    <p className="bk-sub">Falta pouco. Você só paga no final.</p>
                  </div>

                  <section className="bk-review" aria-label="Resumo do agendamento" data-clarity-mask="True">
                    <ul className="bk-rev-lines">
                      {lines.map((l) => (
                        <li key={l.k}>
                          <span className="br-ico"><l.icon aria-hidden="true" /></span>
                          <span className="br-txt"><small>{l.label}</small><b>{l.value}</b></span>
                          <button type="button" className="br-edit" onClick={() => go(l.to)} aria-label={`Alterar ${l.label.toLowerCase()}`}><Pencil aria-hidden="true" /></button>
                        </li>
                      ))}
                    </ul>
                    {priceRows}
                    <div className="bk-rev-total"><span>Total</span><AnimatePresence mode="popLayout" initial={false}>
                      <motion.b key={total} className="num" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={spring}>{money(total)}</motion.b>
                    </AnimatePresence></div>
                  </section>

                  <div className="bk-group">
                    <span className="bk-label">Seus dados</span>
                    <div className="bk-addr even">
                      <Input id="bk-name" label="Nome" autoComplete="name" autoCapitalize="words" value={name} onChange={(e) => { setName(e.target.value); clearErr('name') }} error={errors.name} />
                      <Input id="bk-phone" label="WhatsApp" type="tel" inputMode="tel" autoComplete="tel" placeholder={PHONE_PLACEHOLDER} value={phone} onChange={(e) => { setPhone(phoneMask(e.target.value)); clearErr('phone') }} error={errors.phone} disabled={Boolean(me)} />
                    </div>
                  </div>

                  <div className="bk-group">
                    <span className="bk-label" id="bk-pay-label">Como prefere pagar no final?</span>
                    <div className="bk-seg" role="radiogroup" aria-labelledby="bk-pay-label">
                      {PAYMENT_METHODS.map((m) => (
                        <button key={m} type="button" role="radio" aria-checked={pay === m} className={pay === m ? 'sel' : ''} onClick={() => setPay(m)}>
                          {pay === m && <motion.span layoutId="seg-pay" className="bk-seg-thumb" transition={spring} />}
                          <span>{m}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bk-group">
                    <label className={`bk-toggle ${dirtyFits ? '' : 'off'}`}>
                      <input type="checkbox" checked={dirty} disabled={!dirtyFits} onChange={(e) => setDirty(e.target.checked)} aria-describedby={dirtyFits ? undefined : 'bk-dirty-why'} />
                      <span className="grow"><b>Carro muito sujo?</b><small>Barro, pelo de animal, areia ou muito tempo sem lavar · + {money0(EXTRAS[0].price)}</small></span>
                      <span className="tgl" aria-hidden="true" />
                    </label>
                    {!dirtyFits && (
                      <div className="bk-dirty-no" id="bk-dirty-why" role="note">
                        <p>{dirtyPastClose ? 'Neste horário não é possível fazer a lavagem pesada: ela passaria do nosso horário de atendimento.' : 'Neste horário não é possível fazer a lavagem pesada: já temos outro agendamento logo depois.'}</p>
                        <button type="button" className="bk-link" onClick={() => { setDirty(true); setTime(''); go(2) }}>Ver horários com lavagem pesada<ArrowRight aria-hidden="true" /></button>
                      </div>
                    )}
                  </div>

                  {showNotes || notes ? (
                    <Textarea label="Observações" placeholder="Ex.: interfone 12, carro na vaga 34" value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus={showNotes && !notes} />
                  ) : (
                    <button type="button" className="bk-link" onClick={() => setShowNotes(true)}><Plus aria-hidden="true" />Adicionar observação</button>
                  )}

                  {firstTime && (
                    <div className="bk-group">
                      <span className="bk-label" id="bk-origin-label">Como conheceu a Movacar? <small className="bk-opt">opcional</small></span>
                      <div className="bk-chips" role="radiogroup" aria-labelledby="bk-origin-label">
                        {ORIGINS.map((o) => (
                          <button key={o.id} type="button" role="radio" aria-checked={origin === o.id} className={`bk-chip ${origin === o.id ? 'sel' : ''}`} onClick={() => setOrigin(origin === o.id ? '' : o.id)}>{o.ask}</button>
                        ))}
                      </div>
                      {origin === 'parceiro' && refCode && <small className="bk-ref"><Handshake aria-hidden="true" />Indicação {refName ? <>de <b>{refName}</b></> : 'de parceiro'} · código {refCode}</small>}
                    </div>
                  )}

                  <p className="bk-trust"><ShieldCheck aria-hidden="true" /><span>Você só paga depois de ver o carro pronto. Se chover, remarcamos sem custo.</span></p>

                  <div className="bk-inline-cta">
                    <Button block size="lg" variant="aqua" onClick={next} loading={sending}>Confirmar agendamento<ArrowRight aria-hidden="true" className="btn-arrow" /></Button>
                  </div>
                </>
              )}
            </motion.section>
          </AnimatePresence>
        </main>

        <aside className="bk-summary" aria-label="Resumo">
          <div className="sum-card">
            <span className="sum-eyebrow">Seu agendamento</span>
            <ul className="sum-lines">
              {lines.map((l) => (
                <li key={l.k} className={l.value ? 'on' : ''}><l.icon aria-hidden="true" /><span>{l.value || <em>{l.label}</em>}</span></li>
              ))}
            </ul>
            {priceRows}
            <div className="sum-total"><span>{effSize ? 'Total' : 'A partir de'}</span><AnimatePresence mode="popLayout" initial={false}>
              <motion.b key={effSize ? total : -fromPrice} className="num" initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={spring}>{effSize ? money(total) : money0(fromPrice)}</motion.b>
            </AnimatePresence></div>
            <motion.div key={`n${nudge}`} animate={nudge ? { x: [0, -6, 6, -4, 4, 0] } : undefined} transition={{ duration: 0.35 }}>
              <Button block size="lg" variant={step === 3 ? 'aqua' : ''} className="bk-cta" onClick={next} loading={sending}>{ctaLabel}<ArrowRight aria-hidden="true" className="btn-arrow" /></Button>
            </motion.div>
            <p className="sum-trust"><ShieldCheck aria-hidden="true" />Pagamento só no final</p>
          </div>
        </aside>
      </div>

      <div className="bk-bar">
        <div className="bk-bar-in">
          <div className="bk-bar-total">
            <small>{effSize ? (hasPromo ? <><s className="num">{money0(listPrice + (fee.fee || 0) + extra)}</s> com desconto</> : 'Total') : 'A partir de'}</small>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.b key={effSize ? total : -fromPrice} className="num" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={spring}>{effSize ? money(total) : money0(fromPrice)}</motion.b>
            </AnimatePresence>
          </div>
          <motion.div key={`m${nudge}`} className="bk-bar-cta" animate={nudge ? { x: [0, -6, 6, -4, 4, 0] } : undefined} transition={{ duration: 0.35 }}>
            <Button variant={step === 3 ? 'aqua' : ''} className="bk-cta" onClick={next} loading={sending}>{step === 3 ? 'Confirmar' : 'Continuar'}<ArrowRight aria-hidden="true" className="btn-arrow" /></Button>
          </motion.div>
        </div>
      </div>
    </div>
  )
}

// "O que está incluso": abre com a altura animada, a seta gira e os itens entram um a um.
function IncludedBox() {
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()
  const box = useRef(null)
  // Abriu perto do fim da tela (atrás da barra de baixo)? Rola só o necessário para mostrar a lista inteira.
  const toggle = () => setOpen((v) => {
    if (!v) setTimeout(() => box.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }), reduce ? 0 : 360)
    return !v
  })
  const ease = [0.22, 1, 0.36, 1]
  const list = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.035, delayChildren: reduce ? 0 : 0.08 } } }
  const item = { hidden: { opacity: 0, y: reduce ? 0 : 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.28, ease } } }
  const groups = [['Por fora', SERVICE.outside], ['Por dentro', SERVICE.inside]]
  return (
    <div className={`bk-incl ${open ? 'open' : ''}`} ref={box}>
      <button type="button" className="bk-incl-btn" aria-expanded={open} aria-controls="bk-incl-body" onClick={toggle}>
        <span>O que está incluso na lavagem</span>
        <motion.span className="bk-incl-ico" animate={{ rotate: open ? 180 : 0 }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 28 }}><ChevronDown aria-hidden="true" /></motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="body" id="bk-incl-body" className="bk-incl-body"
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0, transition: { duration: reduce ? 0 : 0.2, ease } }}
            transition={{ duration: reduce ? 0 : 0.34, ease }}>
            <motion.div className="bk-incl-cols" variants={list} initial="hidden" animate="show">
              {groups.map(([title, items]) => (
                <div key={title}>
                  <motion.b variants={item}>{title}</motion.b>
                  <ul>{items.map((t) => <motion.li key={t} variants={item}><Check aria-hidden="true" />{t}</motion.li>)}</ul>
                </div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// Silhuetas simples de carro por categoria (SVG próprio): hatch, sedã, SUV e picape/van
function CarSilhouette({ size }) {
  const k = sizeKey(size)
  const paths = {
    P: 'M8 34h6a5 5 0 0 1 10 0h16a5 5 0 0 1 10 0h4v-7l-6-2-7-7H22l-8 7-6 1z',
    M: 'M5 34h7a5 5 0 0 1 10 0h19a5 5 0 0 1 10 0h5v-9l-5-2-6-8H16l-6 8-5 2z',
    SUV: 'M5 34h7a5 5 0 0 1 10 0h19a5 5 0 0 1 10 0h6v-11l-4-2-6-8H13l-5 9-3 2z',
    G: 'M3 34h8a5 5 0 0 1 10 0h22a5 5 0 0 1 10 0h5v-8H42V16H22l-7 9-12 2z',
  }
  return (
    <svg className="car-sil" viewBox="0 0 64 42" aria-hidden="true">
      <path d={paths[k]} fill="currentColor" opacity=".9" />
      <circle cx={{ P: 19, M: 17, SUV: 17, G: 16 }[k]} cy="34" r="4" fill="currentColor" />
      <circle cx={{ P: 45, M: 46, SUV: 46, G: 48 }[k]} cy="34" r="4" fill="currentColor" />
    </svg>
  )
}
