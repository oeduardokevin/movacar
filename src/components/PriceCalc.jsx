// =====================================================================
//  Calculadora de valor (painel da equipe)
//  Para quem chega pelo WhatsApp: escolhe o porte e o valor combinado
//  (normalmente o da 1ª lavagem), digita o CEP e o número, e o app mostra
//  a distância, o deslocamento e o total, com a mensagem pronta para
//  copiar ou mandar no WhatsApp. Dá para seguir direto para o agendamento.
// =====================================================================
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Calculator, Copy, Check, MessageCircle, CalendarPlus, MapPin, Loader2, Sparkles, RotateCcw } from 'lucide-react'
import { useStore, priceFor, round2 } from '../lib/store'
import { travelFee, useAddressDistance } from '../lib/geo'
import { promoInfo } from '../lib/promo'
import { money, money0, km as fmtKm, parseBR, phoneMask, digits, PHONE_PLACEHOLDER } from '../lib/format'
import { SIZES, SERVICE, sizeKey } from '../config'
import { Sheet, Button, Input, MoneyInput, Segmented, useToast, spring } from './ui'
import CepField from './CepField'
import { copyText } from './CodeChip'
import { NewBookingSheet, waLink } from '../app/admin/shared'
import './pricecalc.css'

// Aberto/fechado compartilhado: o botão do menu, o da barra do topo e o do Painel abrem a MESMA calculadora
let isOpen = false
const subs = new Set()
export const openPriceCalc = () => { isOpen = true; subs.forEach((f) => f()) }
const closePriceCalc = () => { isOpen = false; subs.forEach((f) => f()) }
const useOpen = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => isOpen, () => false)

// Botão (menu lateral com texto, barra do topo só o ícone)
export function PriceCalcButton({ withLabel = false, className = '' }) {
  return (
    <button type="button" className={`bell-btn calc-btn ${withLabel ? 'sb-link' : ''} ${className}`} onClick={openPriceCalc} aria-label="Calcular valor com deslocamento" title="Calcular valor">
      <i className="bell-ico"><Calculator aria-hidden="true" /></i>
      {withLabel && <span>Calcular valor</span>}
    </button>
  )
}

const BLANK = { cep: '', street: '', number: '', district: '', city: 'Belo Horizonte' }

export default function PriceCalc() {
  const open = useOpen()
  const s = useStore()
  const toast = useToast()
  const promo = promoInfo(s.settings)
  const [size, setSize] = useState('M')
  const [kind, setKind] = useState(promo ? 'primeira' : 'normal') // primeira | normal | outro
  const [otherTxt, setOtherTxt] = useState('')
  const [addr, setAddr] = useState(BLANK)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [copied, setCopied] = useState(false)
  const [book, setBook] = useState(null) // preset para o agendamento
  const numberRef = useRef(null)
  const streetRef = useRef(null)
  useEffect(() => { if (open && !promo && kind === 'primeira') setKind('normal') }, [open]) // eslint-disable-line

  const list = priceFor(s, size)
  const first = promo ? Math.min(promo.prices[sizeKey(size)] ?? promo.price, list) : list
  const price = kind === 'primeira' ? first : kind === 'outro' ? round2(parseBR(otherTxt) || 0) : list
  const geo = useAddressDistance(addr, s.settings, { enabled: open })
  const fee = travelFee(geo.km, s.settings)
  const total = round2(price + (fee.fee || 0))
  const ready = geo.km != null && !geo.loading && price > 0
  const set = (k) => (e) => setAddr((a) => ({ ...a, [k]: e.target.value }))
  const onCep = (d) => {
    setAddr((a) => ({ ...a, street: d.street || (d.city && d.city !== a.city ? '' : a.street), number: d.street && d.street !== a.street ? '' : a.number, district: d.district || a.district, city: d.city || a.city }))
    requestAnimationFrame(() => (d.street ? numberRef : streetRef).current?.focus())
  }
  const reset = () => { setAddr(BLANK); setName(''); setPhone(''); setOtherTxt(''); setKind(promo ? 'primeira' : 'normal'); setSize('M') }

  const sz = SIZES.find((x) => x.id === size)
  const first1 = name.trim().split(/\s+/)[0]
  const msg = useMemo(() => {
    if (!ready) return ''
    const where = addr.district ? ` até ${addr.district}` : ''
    const travel = fee.outOfArea ? `fora da nossa área (${fmtKm(geo.km)})` : fee.fee ? `${money(fee.fee)} (${fmtKm(geo.km)})` : `grátis (${fmtKm(geo.km)})`
    return [
      `Oi${first1 ? `, ${first1}` : ''}! Segue o valor da ${SERVICE.name.toLowerCase()} do seu carro, por fora e por dentro:`,
      '',
      `🚗 ${sz.name}: ${money(price)}${kind === 'primeira' && first < list ? ` (1ª lavagem, de ${money(list)})` : ''}`,
      `📍 Deslocamento${where}: ${travel}`,
      `💰 Total: ${money(total)}`,
      '',
      'A gente vai até você com todo o equipamento. Você só paga no final, depois de ver o carro pronto (Pix, cartão ou dinheiro).',
      'Qual dia e horário ficam melhor para você?',
    ].join('\n')
  }, [ready, addr.district, fee.outOfArea, fee.fee, geo.km, first1, sz.name, price, kind, first, list, total])

  const copy = async () => {
    if (await copyText(msg)) { setCopied(true); setTimeout(() => setCopied(false), 1800) } else toast('Não deu para copiar. Selecione o texto e copie.')
  }
  const sendWa = () => window.open(digits(phone).length >= 10 ? waLink(phone, msg) : `https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
  const goBook = () => {
    setBook({ size, price, newName: name.trim(), newPhone: phone, cep: addr.cep, street: addr.street, number: addr.number, district: addr.district, city: addr.city })
    closePriceCalc()
  }

  const kinds = [
    ...(promo ? [{ value: 'primeira', label: `1ª lavagem ${money0(first)}` }] : []),
    { value: 'normal', label: `Normal ${money0(list)}` },
    { value: 'outro', label: 'Outro' },
  ]
  return (
    <>
      <Sheet open={open} onClose={closePriceCalc} title="Calcular valor" wide>
        <div className="pc">
          <div className="pc-group">
            <span className="pc-label">Porte do carro</span>
            <Segmented label="Porte do carro" value={size} onChange={setSize} options={SIZES.map((x) => ({ value: x.id, label: x.short || x.name }))} />
          </div>
          <div className="pc-group">
            <span className="pc-label">Valor combinado</span>
            <Segmented label="Valor combinado" value={kind} onChange={setKind} options={kinds} />
            <AnimatePresence initial={false}>
              {kind === 'outro' && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} style={{ overflow: 'hidden' }}>
                  <div className="pc-other"><MoneyInput label="Valor da lavagem" value={otherTxt} onChange={setOtherTxt} autoFocus /></div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="pc-group">
            <span className="pc-label">Onde o carro está</span>
            <CepField value={addr.cep} onChange={(v) => setAddr((a) => ({ ...a, cep: v }))} onFound={onCep} hint="Peça o CEP ao cliente. Completamos rua, bairro e cidade." />
            <div className="row-fields">
              <Input label="Rua" ref={streetRef} value={addr.street} onChange={set('street')} />
              <Input label="Número" ref={numberRef} inputMode="numeric" value={addr.number} onChange={set('number')} />
            </div>
            <div className="row-fields">
              <Input label="Bairro" value={addr.district} onChange={set('district')} />
              <Input label="Cidade" value={addr.city} onChange={set('city')} />
            </div>
          </div>

          {/* Resultado */}
          <div className={`pc-result ${ready ? 'on' : ''} ${fee.outOfArea ? 'bad' : ''}`} aria-live="polite">
            {geo.loading ? (
              <p className="pc-wait"><Loader2 aria-hidden="true" className="spin" /> Calculando a distância…</p>
            ) : geo.error ? (
              <p className="pc-wait bad">{geo.error}</p>
            ) : geo.km == null ? (
              <p className="pc-wait"><MapPin aria-hidden="true" /> Digite o CEP ou a rua e o bairro para calcular o deslocamento.</p>
            ) : (
              <>
                <ul className="pc-lines">
                  <li><span>{sz.name}{kind === 'primeira' && first < list ? <em><Sparkles aria-hidden="true" />1ª lavagem</em> : null}</span><b className="num">{money(price)}</b></li>
                  <li><span>Deslocamento · {fmtKm(geo.km)}{fee.extraKm > 0 && !fee.outOfArea ? <small> {fee.extraKm} km × {money(s.settings.feePerKm)}</small> : null}</span><b className={`num ${fee.fee ? '' : 'free'}`}>{fee.outOfArea ? 'Fora da área' : fee.fee ? money(fee.fee) : 'Grátis'}</b></li>
                </ul>
                <div className="pc-total">
                  <span>Total para o cliente</span>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.b key={total} className="num" initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={spring}>{money(total)}</motion.b>
                  </AnimatePresence>
                </div>
                {fee.outOfArea && <p className="pc-warn">Passa do limite de {s.settings.maxKm} km. Combine com o cliente antes de agendar.</p>}
              </>
            )}
          </div>

          {ready && (
            <div className="pc-group">
              <span className="pc-label">Mensagem para o cliente</span>
              <div className="row-fields">
                <Input label="Nome (opcional)" value={name} onChange={(e) => setName(e.target.value)} />
                <Input label="WhatsApp (opcional)" type="tel" inputMode="tel" autoComplete="off" placeholder={PHONE_PLACEHOLDER} value={phone} onChange={(e) => setPhone(phoneMask(e.target.value))} />
              </div>
              <pre className="pc-msg">{msg}</pre>
              <div className="pc-actions">
                <Button variant="whats" icon={MessageCircle} onClick={sendWa}>{digits(phone).length >= 10 ? 'Mandar no WhatsApp' : 'Abrir no WhatsApp'}</Button>
                <Button variant="ghost" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copiada!' : 'Copiar mensagem'}</Button>
                <Button variant="aqua" icon={CalendarPlus} onClick={goBook}>Agendar com esses dados</Button>
              </div>
            </div>
          )}
          <button type="button" className="link-btn pc-reset" onClick={reset}><RotateCcw aria-hidden="true" /> Limpar e calcular outro</button>
        </div>
      </Sheet>
      <NewBookingSheet open={Boolean(book)} preset={book} onClose={() => setBook(null)} />
    </>
  )
}
