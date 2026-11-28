import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  Download, Upload, RotateCcw, Trash2, Save, KeyRound, QrCode, CreditCard, Tag, MapPin, Clock3, Wallet, PieChart, BellRing, ShieldCheck, Database,
  Minus, Plus, Check, TriangleAlert, Undo2, Car, CalendarCheck, Star, XCircle, Timer,
} from 'lucide-react'
import { useStore, updateSettings, exportBackup, importBackup, clearDemo, resetDemo, REMOTE, changeAdminPassword } from '../../lib/store'
import { travelFee } from '../../lib/geo'
import { clockMin } from '../../lib/schedule'
import { SIZES, BRAND } from '../../config'
import { money, money0, today, WEEKDAYS_SHORT, pad, parseBR, moneyText, numText, maskMoney, maskDecimal, maskInt, pixKeyMask, pct, PHONE_PLACEHOLDER, minutesLabel } from '../../lib/format'
import { Button, Input, Select, Segmented, useToast, spring } from '../../components/ui'
import { pixKeyError, pixPayload } from '../../lib/pix'
import PixQR from '../../components/PixQR'
import PushOptIn from '../../components/PushOptIn'
import BlocksCard from './BlocksCard'
import { plansOf, FREQ_IDS } from '../../lib/plans'
import { appHref } from '../../lib/hosts'
import './settings.css'

const SECTIONS = [
  { id: 'precos', label: 'Preços', icon: Tag, desc: 'Quanto custa a Lavagem Completa: hatch, sedã e picape compacta, SUV e grande porte.' },
  { id: 'area', label: 'Área e deslocamento', icon: MapPin, desc: `Até onde vocês vão e quanto cobram para chegar. O cliente vê apenas "${BRAND.area}".` },
  { id: 'horarios', label: 'Horários', icon: Clock3, desc: 'Dias e horas que aparecem para o cliente agendar.' },
  { id: 'pagamentos', label: 'Pagamentos', icon: Wallet, desc: 'Pix com QR Code no Modo Rua e as taxas da maquininha.' },
  { id: 'divisao', label: 'Divisão e parceiros', icon: PieChart, desc: 'Como o dinheiro de cada lavagem é repartido.' },
  { id: 'avisos', label: 'Avisos', icon: BellRing, desc: 'Notificações que chegam no celular da equipe e dos clientes.' },
  { id: 'seguranca', label: 'Segurança', icon: ShieldCheck, desc: 'Quem pode entrar no painel da equipe.' },
  { id: 'dados', label: 'Dados e backup', icon: Database, desc: 'Cópia de segurança e limpeza dos dados.' },
]
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
// '13:10' a partir de 13, 13.5 ou '13:10'
const hmStr = (v) => {
  if (v == null || v === '') return ''
  if (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim())) { const [h, m] = v.trim().split(':'); return `${h.padStart(2, '0')}:${m}` }
  const n = Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n)) return ''
  const mins = Math.round(n * 60)
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
}
const TIMES10 = Array.from({ length: 24 * 6 }, (_, k) => `${String(Math.floor(k / 6)).padStart(2, '0')}:${String((k % 6) * 10).padStart(2, '0')}`)
const num = parseBR
const br = (v) => numText(v, 2)
const draftOf = (st) => ({
  ...st, prices: Object.fromEntries(SIZES.map((x) => [x.id, moneyText(st.prices?.[x.id] ?? x.price)])),
  durations: Object.fromEntries(SIZES.map((x) => [x.id, String(st.durations?.[x.id] ?? x.minutes)])),
  dirtyMinutes: Object.fromEntries(SIZES.map((x) => [x.id, String(st.dirtyMinutes?.[x.id] ?? x.dirtyMinutes)])),
  safetyMin: String(st.safetyMin ?? 20),
  split: { attendance: br(st.split?.attendance ?? 0), company: br(st.split?.company ?? 0) },
  cardFees: { credito: br(st.cardFees?.credito ?? 0), debito: br(st.cardFees?.debito ?? 0) },
  freeKm: br(st.freeKm), feePerKm: moneyText(st.feePerKm), maxKm: br(st.maxKm), partnerCommission: br(st.partnerCommission),
  openHour: Number(st.openHour), closeHour: Number(st.closeHour), slotStep: Number(st.slotStep) || 30, travelBuffer: String(st.travelBuffer ?? 30), teams: Number(st.teams) || 1,
  openDays: [...(st.openDays || [])], pixKey: pixKeyMask(st.pixKeyType || 'celular', st.pixKey || ''), pixName: st.pixName || '', pixCity: st.pixCity || '', pixKeyType: st.pixKeyType || 'celular',
  feeEnabled: st.feeEnabled !== false, partnerPaysCardFee: st.partnerPaysCardFee !== false, pixAuto: st.pixAuto !== false,
  promo: { active: Boolean(st.promo?.active), prices: Object.fromEntries(SIZES.map((x) => [x.id, moneyText(st.promo?.prices?.[x.id] ?? st.promo?.price ?? 0)])), start: st.promo?.start || '', end: st.promo?.end || '' },
  plans: (() => { const p = plansOf(st); return { active: p.active !== false, maxKm: br(p.maxKm), freqs: Object.fromEntries(FREQ_IDS.map((f) => [f, { ...p.freqs[f], prices: Object.fromEntries(SIZES.map((x) => [x.id, moneyText(p.freqs[f].prices[x.id])])) }])) } })(),
})
// O que realmente vai para o banco (números de verdade, textos limpos)
const clean = (d) => ({
  ...d,
  freeKm: num(d.freeKm), feePerKm: num(d.feePerKm), maxKm: num(d.maxKm), openHour: num(d.openHour), closeHour: num(d.closeHour),
  slotStep: num(d.slotStep) || 30, travelBuffer: num(d.travelBuffer), safetyMin: num(d.safetyMin),
  // XG (porte antigo) segue o grande porte
  durations: { ...Object.fromEntries(Object.entries(d.durations).map(([k, v]) => [k, num(v)])), XG: num(d.durations.G) },
  dirtyMinutes: { ...Object.fromEntries(Object.entries(d.dirtyMinutes).map(([k, v]) => [k, num(v)])), XG: num(d.dirtyMinutes.G) }, teams: Math.max(1, num(d.teams)), partnerCommission: num(d.partnerCommission),
  // XG é o porte antigo "Grande": segue o "Grande porte" (G) para aparelhos com o app desatualizado
  prices: { ...Object.fromEntries(Object.entries(d.prices).map(([k, v]) => [k, num(v)])), XG: num(d.prices.G) },
  split: { attendance: num(d.split.attendance), company: num(d.split.company) },
  cardFees: { credito: num(d.cardFees.credito), debito: num(d.cardFees.debito) },
  openDays: [...d.openDays].sort((a, b) => a - b),
  // `price` é o menor de todos (o "a partir de"); XG segue o "Grande porte", como nos preços normais
  promo: { active: Boolean(d.promo?.active), price: Math.min(...SIZES.map((x) => num(d.promo?.prices?.[x.id]))), prices: { ...Object.fromEntries(SIZES.map((x) => [x.id, num(d.promo?.prices?.[x.id])])), XG: num(d.promo?.prices?.G) }, start: d.promo?.start || '', end: d.promo?.end || '' },
  // Pausa para almoço: null = sem pausa
  lunch: d.lunch ? { start: hmStr(d.lunch.start), end: hmStr(d.lunch.end) } : null,
  plans: { active: Boolean(d.plans?.active), maxKm: num(d.plans?.maxKm) || 15, freqs: Object.fromEntries(FREQ_IDS.map((f) => [f, { ...d.plans.freqs[f], prices: Object.fromEntries(SIZES.map((x) => [x.id, num(d.plans.freqs[f].prices[x.id])])) }])) },
  fixedSlots: String(Array.isArray(d.fixedSlots) ? d.fixedSlots.join(',') : d.fixedSlots || '').split(/[\s,;]+/).map(hmStr).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).sort(),
  // Último horário de início e hora máxima para terminar (null = a lavagem termina até o fechamento)
  lastStart: d.lastStart === '' || d.lastStart == null ? null : Number(d.lastStart),
  latestEnd: d.latestEnd === '' || d.latestEnd == null ? null : Number(d.latestEnd),
  pixKey: String(d.pixKey || '').trim(), pixName: String(d.pixName || '').trim().slice(0, 25), pixCity: String(d.pixCity || '').trim().slice(0, 15),
})
// Em qual seção mora cada campo (para marcar "alterado" no menu)
const FIELD_SECTION = {
  prices: 'precos', promo: 'precos', plans: 'precos', durations: 'horarios', dirtyMinutes: 'horarios', safetyMin: 'horarios', feeEnabled: 'area', freeKm: 'area', feePerKm: 'area', maxKm: 'area',
  openDays: 'horarios', dayHours: 'horarios', lunch: 'horarios', fixedSlots: 'horarios', lastStart: 'horarios', latestEnd: 'horarios', bookingStart: 'horarios', minAdvanceHours: 'horarios', openHour: 'horarios', closeHour: 'horarios', slotStep: 'horarios', travelBuffer: 'horarios', teams: 'horarios',
  pixKey: 'pagamentos', pixKeyType: 'pagamentos', pixName: 'pagamentos', pixCity: 'pagamentos', pixAuto: 'pagamentos', cardFees: 'pagamentos', partnerPaysCardFee: 'pagamentos',
  split: 'divisao', partnerCommission: 'divisao', adminPin: 'seguranca',
}

// Campo numérico com prefixo/sufixo (R$, km, %, min)
function Affix({ label, prefix, suffix, hint, error, width, ...rest }) {
  return (
    <label className={`affix ${error ? 'has-error' : ''}`} style={width ? { maxWidth: width } : undefined}>
      {label && <span className="affix-label">{label}</span>}
      <span className="affix-box">
        {prefix && <i>{prefix}</i>}
        <input inputMode="decimal" autoComplete="off" {...rest} aria-invalid={error ? 'true' : undefined} />
        {suffix && <i>{suffix}</i>}
      </span>
      {error ? <small className="affix-err">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  )
}
function Stepper({ value, onChange, min = 1, max = 9, label }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Diminuir"><Minus aria-hidden="true" /></button>
      <b className="num" aria-live="polite">{value}</b>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Aumentar"><Plus aria-hidden="true" /></button>
    </div>
  )
}
function Toggle({ checked, onChange, label }) {
  return (
    <label className="sw">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span aria-hidden="true" />
    </label>
  )
}
// Linha de ajuste: texto à esquerda, controle à direita
function Row({ title, help, children, stack }) {
  return (
    <div className={`set-row ${stack ? 'stack-row' : ''}`}>
      <div className="set-row-text"><b>{title}</b>{help && <small>{help}</small>}</div>
      <div className="set-row-ctl">{children}</div>
    </div>
  )
}
function Section({ id, children, changed }) {
  const sec = SECTIONS.find((x) => x.id === id)
  return (
    <section id={`cfg-${id}`} className="set-sec" data-sec={id} aria-labelledby={`cfg-h-${id}`}>
      <header className="set-sec-head">
        <span className="set-sec-ico"><sec.icon aria-hidden="true" /></span>
        <div><h2 id={`cfg-h-${id}`}>{sec.label}{changed && <span className="set-changed">alterado</span>}</h2><p>{sec.desc}</p></div>
      </header>
      {children}
    </section>
  )
}

export default function SettingsPage() {
  const s = useStore()
  const toast = useToast()
  const st = s.settings
  const [d, setD] = useState(() => draftOf(st))
  const [pixTest, setPixTest] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [active, setActive] = useState('precos')
  const fileRef = useRef(null)
  const [pw, setPw] = useState({ a: '', b: '' })
  const [pwBusy, setPwBusy] = useState(false)
  const [params, setParams] = useSearchParams()
  const jumping = useRef(false)

  // Se as configurações mudarem em outro aparelho e aqui não houver edição pendente, acompanha
  const prevSt = useRef(st)
  useEffect(() => {
    if (prevSt.current === st) return
    const wasClean = JSON.stringify(clean(draftOf(prevSt.current))) === JSON.stringify(clean(d))
    prevSt.current = st
    if (wasClean) setD(draftOf(st))
  }, [st]) // eslint-disable-line

  const set = (k, v) => setD((x) => ({ ...x, [k]: v }))
  const setIn = (group, k, v) => setD((x) => ({ ...x, [group]: { ...x[group], [k]: v } }))
  const kmIn = (v) => maskDecimal(v, { decimals: 1, max: 999, intLen: 3 })
  const pctIn = (v) => maskDecimal(v, { decimals: 2, max: 100, intLen: 3 })

  // O que mudou em relação ao que está salvo
  const changedKeys = useMemo(() => {
    const a = clean(draftOf(st)), b = clean(d)
    return Object.keys(FIELD_SECTION).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
  }, [d, st])
  const changedSecs = new Set(changedKeys.map((k) => FIELD_SECTION[k]))
  const dirty = changedKeys.length > 0

  // Validações
  const c = clean(d)
  const splitSum = c.split.attendance + c.split.company
  const errors = {
    hours: c.closeHour <= c.openHour ? 'O fechamento precisa ser depois da abertura.' : '',
    sat: c.openDays.includes(6) && c.dayHours?.[6] && Number(c.dayHours[6].close) <= Number(c.dayHours[6].open) ? 'No sábado, o fechamento precisa ser depois da abertura.' : '',
    lunch: c.lunch && (clockMin(c.lunch.end) <= clockMin(c.lunch.start) || clockMin(c.lunch.start) <= c.openHour * 60 || clockMin(c.lunch.end) >= c.closeHour * 60) ? 'A pausa precisa terminar depois de começar e ficar dentro do horário de funcionamento.' : '',
    days: c.openDays.length === 0 ? 'Escolha pelo menos um dia.' : '',
    promo: c.promo.active && (SIZES.some((x) => !(c.promo.prices[x.id] > 0)) || !c.promo.start || (c.promo.end && c.promo.end < c.promo.start)) ? 'Na promoção, informe os três preços e o primeiro dia (o último, se houver, depois do primeiro).' : '',
    split: splitSum > 100 ? 'A soma passa de 100%.' : '',
    maxKm: c.maxKm < c.freeKm ? 'Precisa ser maior que o raio grátis.' : '',
    pix: d.pixKey ? pixKeyError(d.pixKey, d.pixKeyType) : '',
    pin: !REMOTE && String(d.adminPin || '').length < 4 ? 'O PIN precisa ter pelo menos 4 números.' : '',
    prices: SIZES.some((x) => c.prices[x.id] <= 0) ? 'Todas as categorias precisam de um preço.' : '',
    plans: c.plans.active && FREQ_IDS.some((f) => SIZES.some((x) => !(c.plans.freqs[f].prices[x.id] > 0))) ? 'Nos planos mensais, informe o preço de cada categoria nas duas frequências.' : '',
    durations: SIZES.some((x) => !(c.durations[x.id] >= 30)) ? 'Cada categoria precisa de pelo menos 30 minutos de serviço.' : '',
  }
  const firstError = Object.values(errors).find(Boolean)

  const jump = (id, smooth = true) => {
    setActive(id)
    jumping.current = true
    document.getElementById(`cfg-${id}`)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    setTimeout(() => { jumping.current = false }, 700)
  }
  // Destaca no menu a seção que está na tela
  useEffect(() => {
    const els = [...document.querySelectorAll('.set-sec')]
    const io = new IntersectionObserver((entries) => {
      if (jumping.current) return
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (vis) setActive(vis.target.dataset.sec)
    }, { rootMargin: '-110px 0px -60% 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  // Vindo de outra tela: /app/config?secao=divisao
  useEffect(() => {
    const sec = params.get('secao')
    if (sec && SECTIONS.some((x) => x.id === sec)) { setTimeout(() => jump(sec, false), 60); setParams({}, { replace: true }) }
  }, []) // eslint-disable-line
  // Avisa antes de fechar a aba com alterações pendentes
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const save = () => {
    if (firstError) { toast(firstError); const k = Object.keys(errors).find((x) => errors[x]); jump({ hours: 'horarios', lunch: 'horarios', promo: 'precos', sat: 'horarios', days: 'horarios', split: 'divisao', maxKm: 'area', pix: 'pagamentos', pin: 'seguranca', prices: 'precos', plans: 'precos' }[k]); return }
    const { blocks, ...rest } = c // folgas e bloqueios salvam na hora, pelo próprio cartão
    updateSettings(rest)
    setD(draftOf({ ...st, ...rest }))
    toast('Configurações salvas.')
  }
  const discard = () => { setD(draftOf(st)); toast('Alterações descartadas.') }
  const savePw = async () => {
    if (pw.a.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.')
    if (pw.a !== pw.b) return toast('As duas senhas não são iguais.')
    setPwBusy(true)
    try { await changeAdminPassword(pw.a); setPw({ a: '', b: '' }); toast('Senha trocada. Outros aparelhos precisam entrar de novo.') } catch (e) { toast(e.message) } finally { setPwBusy(false) }
  }
  const backup = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }))
    a.download = `backup-movacar-${today()}.json`
    a.click()
  }
  const restore = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    file.text().then((txt) => { try { importBackup(txt); toast('Backup restaurado.') } catch (err) { toast(err.message) } })
    e.target.value = ''
  }

  // Prévias ao vivo
  const feeAt = (km) => travelFee(km, c)
  const samples = [...new Set([Math.max(1, Math.round(c.freeKm / 2)), Math.round(c.freeKm + (c.maxKm - c.freeKm) * 0.3), Math.round(c.freeKm + (c.maxKm - c.freeKm) * 0.65), c.maxKm])].filter((k) => k > 0 && k <= c.maxKm)
  // "Seg a Sex" quando os dias são seguidos; senão lista um por um
  const openIdx = DAY_ORDER.map((i, k) => (c.openDays.includes(i) ? k : -1)).filter((k) => k >= 0)
  const inRow = openIdx.length > 2 && openIdx[openIdx.length - 1] - openIdx[0] === openIdx.length - 1
  const dayNames = inRow ? [`${WEEKDAYS_SHORT[DAY_ORDER[openIdx[0]]]} a ${WEEKDAYS_SHORT[DAY_ORDER[openIdx[openIdx.length - 1]]]}`] : openIdx.map((k) => WEEKDAYS_SHORT[DAY_ORDER[k]])
  // Sábado com horário próprio (se não houver, segue o horário geral)
  const sat = { open: Number(d.dayHours?.[6]?.open ?? d.openHour), close: Number(d.dayHours?.[6]?.close ?? d.closeHour) }
  const setSat = (patch) => set('dayHours', { ...(d.dayHours || {}), 6: { ...sat, ...patch } })
  const satOwn = c.openDays.includes(6) && (sat.open !== c.openHour || sat.close !== c.closeHour)
  const lunchH = c.lunch ? Math.max(0, clockMin(c.lunch.end) - clockMin(c.lunch.start)) / 60 : 0
  const hoursOpen = Math.max(0, c.closeHour - c.openHour - lunchH)
  // estimativa com o hatch (o serviço mais curto) + folga + deslocamento
  const fits = (hrs) => Math.max(0, Math.floor((hrs * 60 + c.travelBuffer + c.safetyMin) / Math.max(c.durations.P + c.safetyMin + c.travelBuffer, c.slotStep || 0))) * c.teams
  const perDay = fits(hoursOpen)
  const perSat = fits(Math.max(0, sat.close - sat.open))
  const washer = Math.max(0, 100 - splitSum)
  const feeCredit = Math.round(80 * c.cardFees.credito) / 100
  const partnerOn80 = Math.round((c.partnerPaysCardFee ? 80 - feeCredit : 80) * c.partnerCommission) / 100
  const pixOk = d.pixKey && !errors.pix

  return (
    <div className="page set-page">
      <div className="page-head">
        <div><h1>Configurações</h1><p>Tudo o que define como o {BRAND.name} funciona, organizado por assunto.</p></div>
        <div className="page-actions">
          {dirty && <Button variant="ghost" icon={Undo2} onClick={discard}>Descartar</Button>}
          <Button icon={dirty ? Save : Check} onClick={save} disabled={!dirty} aria-disabled={!dirty}>{dirty ? 'Salvar alterações' : 'Tudo salvo'}</Button>
        </div>
      </div>

      <div className="set-layout">
        <nav className="set-nav" aria-label="Seções das configurações">
          {SECTIONS.map((sec) => (
            <button key={sec.id} type="button" className={`set-nav-item ${active === sec.id ? 'on' : ''}`} aria-current={active === sec.id ? 'true' : undefined} onClick={() => jump(sec.id)}>
              {active === sec.id && <motion.span layoutId="set-nav-lens" className="set-nav-lens" transition={spring} />}
              <sec.icon aria-hidden="true" /><span>{sec.label}</span>
              {changedSecs.has(sec.id) && <i className="set-dot" title="Tem alteração não salva" />}
            </button>
          ))}
        </nav>

        <div className="set-main">
          {/* ------------------------------------------------ PREÇOS */}
          <Section id="precos" changed={changedSecs.has('precos')}>
            <div className="price-grid">
              {SIZES.map((x) => (
                <label key={x.id} className="price-tile">
                  <span className="pt-top"><Car aria-hidden="true" /><b>{x.name}</b><em className="num"><Timer aria-hidden="true" />{minutesLabel(num(d.durations[x.id]))}</em></span>
                  <small>{x.desc.replace(/^e /, '')} · {x.examples}</small>
                  <span className="pt-input"><i>R$</i><input inputMode="numeric" autoComplete="off" placeholder="0,00" aria-label={`Preço para ${x.name}`} value={d.prices[x.id]} onChange={(e) => setIn('prices', x.id, maskMoney(e.target.value))} /></span>
                </label>
              ))}
            </div>
            <p className="set-note">{errors.prices || 'O novo preço vale para os próximos agendamentos. Os que já estão marcados mantêm o valor combinado.'}</p>
            <div className="panel set-card" style={{ marginTop: 16 }}>
              <Row title="Promoção de primeira lavagem" help={errors.promo || 'Um preço para cada categoria, uma vez por cliente (pelo WhatsApp). Deslocamento e carro muito sujo continuam à parte.'}>
                <Toggle checked={d.promo.active} onChange={(v) => setIn('promo', 'active', v)} label="Promoção de primeira lavagem" />
              </Row>
              {SIZES.map((x) => (
                <Row key={x.id} title={`Primeira lavagem: ${x.name}`} help={`No lugar do preço normal (${money0(num(d.prices[x.id]))}), quando for menor.`}>
                  <Affix prefix="R$" width={132} inputMode="numeric" placeholder="0,00" value={d.promo.prices[x.id]} onChange={(e) => setIn('promo', 'prices', { ...d.promo.prices, [x.id]: maskMoney(e.target.value) })} aria-label={`Preço da primeira lavagem para ${x.name.toLowerCase()}`} disabled={!d.promo.active} />
                </Row>
              ))}
              <Row title="Para lavagens marcadas entre" help="Conta o dia da lavagem, não o dia em que a pessoa agendou. Deixe o último dia vazio para a promoção não ter data para acabar.">
                <div className="hours-pick dates">
                  <Input type="date" aria-label="Promoção: primeiro dia" value={d.promo.start} onChange={(e) => setIn('promo', 'start', e.target.value)} disabled={!d.promo.active} />
                  <span>e</span>
                  <Input type="date" aria-label="Promoção: último dia" value={d.promo.end} onChange={(e) => setIn('promo', 'end', e.target.value)} disabled={!d.promo.active} />
                </div>
              </Row>
            </div>
            <div className="panel set-card" style={{ marginTop: 16 }}>
              <Row title="Planos mensais" help={errors.plans || `Assinatura com cobrança automática todo mês (Mercado Pago). Deslocamento à parte, por visita. Página: ${appHref('/plano')}`}>
                <Toggle checked={d.plans.active} onChange={(v) => setD((x) => ({ ...x, plans: { ...x.plans, active: v } }))} label="Planos mensais abertos" />
              </Row>
              {FREQ_IDS.map((f) => SIZES.map((x) => (
                <Row key={f + x.id} title={`${d.plans.freqs[f].label} (${d.plans.freqs[f].visits}/mês): ${x.name}`} help={`Avulso seria ${money0(num(d.prices[x.id]) * d.plans.freqs[f].visits)} por mês.`}>
                  <Affix prefix="R$" width={132} inputMode="numeric" placeholder="0,00" value={d.plans.freqs[f].prices[x.id]} disabled={!d.plans.active}
                    onChange={(e) => setD((y) => ({ ...y, plans: { ...y.plans, freqs: { ...y.plans.freqs, [f]: { ...y.plans.freqs[f], prices: { ...y.plans.freqs[f].prices, [x.id]: maskMoney(e.target.value) } } } } }))}
                    aria-label={`Plano ${d.plans.freqs[f].label.toLowerCase()} para ${x.name.toLowerCase()}`} />
                </Row>
              )))}
              <Row title="Distância máxima do plano" help="Visita fixa todo mês muito longe come o lucro. Acima disso, a página pede para falar no WhatsApp.">
                <Affix suffix="km" width={110} inputMode="decimal" value={d.plans.maxKm} disabled={!d.plans.active} onChange={(e) => setD((y) => ({ ...y, plans: { ...y.plans, maxKm: kmIn(e.target.value) } }))} aria-label="Distância máxima do plano" />
              </Row>
            </div>
          </Section>

          {/* ------------------------------------------------ ÁREA */}
          <Section id="area" changed={changedSecs.has('area')}>
            <div className="panel set-card">
              <Row title="Cobrar deslocamento" help="Calculado sozinho pela distância de carro até o endereço do cliente.">
                <Toggle checked={d.feeEnabled} onChange={(v) => set('feeEnabled', v)} label="Cobrar deslocamento" />
              </Row>
              <Row title="Raio grátis" help="Até essa distância o cliente não paga nada para vocês irem.">
                <Affix suffix="km" width={132} value={d.freeKm} onChange={(e) => set('freeKm', kmIn(e.target.value))} aria-label="Raio grátis em km" />
              </Row>
              <Row title="Valor por km extra" help="Cobrado por km de distância além do raio grátis. Já cobre ida e volta, gasolina e desgaste do carro.">
                <Affix prefix="R$" width={132} inputMode="numeric" placeholder="0,00" value={d.feePerKm} onChange={(e) => set('feePerKm', maskMoney(e.target.value))} aria-label="Valor por km extra" disabled={!d.feeEnabled} />
              </Row>
              <Row title="Distância máxima" help="Acima disso o app avisa que o endereço está fora da área.">
                <Affix suffix="km" width={132} value={d.maxKm} onChange={(e) => set('maxKm', kmIn(e.target.value))} aria-label="Distância máxima em km" error={errors.maxKm} />
              </Row>
            </div>
            <div className="sim" aria-label="Simulação do deslocamento">
              <div className="sim-head"><b>Como fica para o cliente</b><small>Exemplos com os valores acima</small></div>
              <div className="sim-scale" aria-hidden="true">
                <span className="sim-free" style={{ width: `${Math.min(100, (c.freeKm / Math.max(1, c.maxKm)) * 100)}%` }}><em>grátis</em></span>
              </div>
              <div className="sim-marks">
                {samples.map((k) => {
                  const f = feeAt(k)
                  return <div key={k} className={`sim-mark ${f.fee ? 'fee' : 'free'}`}><small className="num">{k} km</small><b className="num">{f.fee ? `+ ${money(f.fee)}` : 'Grátis'}</b></div>
                })}
                <div className="sim-mark out"><small className="num">+ de {c.maxKm} km</small><b>Fora da área</b></div>
              </div>
            </div>
          </Section>

          {/* ------------------------------------------------ HORÁRIOS */}
          <Section id="horarios" changed={changedSecs.has('horarios')}>
            <BlocksCard />
            <div className="panel set-card">
              <Row stack title="Dias de atendimento" help={errors.days || 'Nos dias desligados o cliente não consegue agendar.'}>
                <div className="day-pick" role="group" aria-label="Dias de atendimento">
                  {DAY_ORDER.map((i) => {
                    const on = d.openDays.includes(i)
                    return <button key={i} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => set('openDays', on ? d.openDays.filter((x) => x !== i) : [...d.openDays, i])}>{WEEKDAYS_SHORT[i]}</button>
                  })}
                </div>
              </Row>
              <Row title="Agenda aberta a partir de" help="Antes desse dia o cliente não consegue agendar pelo site. A equipe continua podendo marcar em qualquer data. Deixe vazio para liberar desde já.">
                <Input type="date" aria-label="Agenda aberta a partir de" value={d.bookingStart || ''} onChange={(e) => set('bookingStart', e.target.value)} style={{ width: 190 }} />
              </Row>
              <Row title="Antecedência mínima" help="Tempo mínimo entre o momento em que o cliente agenda e o horário da lavagem, pelo site e pelo app. A equipe continua podendo marcar em qualquer horário pelo painel.">
                <Select aria-label="Antecedência mínima" value={d.minAdvanceHours ?? 24} onChange={(e) => set('minAdvanceHours', Number(e.target.value))} style={{ width: 190 }}>
                  {[0, 2, 4, 6, 12, 24, 36, 48, 72].map((h) => <option key={h} value={h}>{h === 0 ? 'Sem antecedência' : `${h} horas`}</option>)}
                </Select>
              </Row>
              <Row title="Horário de funcionamento" help={errors.hours || 'Primeiro e último horário do dia. Vale para os dias sem horário próprio.'}>
                <div className="hours-pick">
                  <Select aria-label="Abre às" value={d.openHour} onChange={(e) => set('openHour', Number(e.target.value))}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{pad(h)}:00</option>)}</Select>
                  <span>até</span>
                  <Select aria-label="Fecha às" value={d.closeHour} onChange={(e) => set('closeHour', Number(e.target.value))}>{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{pad(h + 1)}:00</option>)}</Select>
                </div>
              </Row>
              {d.openDays.includes(6) && (
                <Row title="Horário de sábado" help={errors.sat || 'O sábado pode abrir e fechar em horário diferente dos outros dias.'}>
                  <div className="hours-pick">
                    <Select aria-label="Sábado abre às" value={sat.open} onChange={(e) => setSat({ open: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{pad(h)}:00</option>)}</Select>
                    <span>até</span>
                    <Select aria-label="Sábado fecha às" value={sat.close} onChange={(e) => setSat({ close: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{pad(h + 1)}:00</option>)}</Select>
                  </div>
                </Row>
              )}
              <Row title="Pausa para almoço" help={errors.lunch || 'Nenhuma lavagem é marcada atravessando a pausa. Os horários da tarde começam quando ela termina.'}>
                <div className="hours-pick">
                  <Toggle checked={Boolean(d.lunch)} onChange={(v) => set('lunch', v ? { start: '12:00', end: '13:00', ...(d.lunch || {}) } : null)} label="Pausa para almoço" />
                  {d.lunch && <>
                    <Select aria-label="Pausa começa às" value={hmStr(d.lunch.start)} onChange={(e) => set('lunch', { ...d.lunch, start: e.target.value })}>{TIMES10.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
                    <span>até</span>
                    <Select aria-label="Pausa termina às" value={hmStr(d.lunch.end)} onChange={(e) => set('lunch', { ...d.lunch, end: e.target.value })}>{TIMES10.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
                  </>}
                </div>
              </Row>
              <Row title="Horários fixos" help="Os horários de início oferecidos ao cliente, separados por vírgula (ex.: 08:00, 09:50, 11:40, 14:00, 15:50). Deixe vazio para usar o intervalo entre horários.">
                <Input aria-label="Horários fixos" value={Array.isArray(d.fixedSlots) ? d.fixedSlots.join(', ') : d.fixedSlots || ''} onChange={(e) => set('fixedSlots', e.target.value)} placeholder="08:00, 09:50, 11:40" style={{ width: 280 }} />
              </Row>
              <Row title="Último horário de início" help="Até que horas uma lavagem pode começar. Ela pode terminar depois do fechamento, até o limite ao lado. Em 'Até o fechamento', a lavagem precisa terminar até o horário de fechar.">
                <div className="hours-pick">
                  <Select aria-label="Último horário de início" value={d.lastStart ?? ''} onChange={(e) => set('lastStart', e.target.value === '' ? null : Number(e.target.value))}>
                    <option value="">Até o fechamento</option>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{pad(h)}:00</option>)}
                  </Select>
                  {d.lastStart != null && <>
                    <span>terminar até</span>
                    <Select aria-label="Terminar no máximo às" value={d.latestEnd ?? ''} onChange={(e) => set('latestEnd', Number(e.target.value))}>
                      {Array.from({ length: 48 }, (_, k) => k / 2).filter((h) => h >= 12).map((h) => <option key={h} value={h}>{pad(Math.floor(h))}:{h % 1 ? '30' : '00'}</option>)}
                    </Select>
                  </>}
                </div>
              </Row>
              <Row title="Intervalo entre horários" help="De quanto em quanto tempo aparece um horário para escolher. Também é o espaço mínimo entre o começo de uma lavagem e o da próxima.">
                <Segmented options={[{ value: 15, label: '15 min' }, { value: 30, label: '30 min' }, { value: 60, label: '1 hora' }, { value: 90, label: '1h30' }]} value={d.slotStep} onChange={(v) => set('slotStep', v)} label="Intervalo entre horários" />
              </Row>
              <Row title="Folga de segurança" help="Minutos a mais reservados depois de cada lavagem, para imprevistos. Só ocupa a agenda: o cliente não vê.">
                <Affix suffix="min" width={132} inputMode="numeric" value={d.safetyMin} onChange={(e) => set('safetyMin', maskInt(e.target.value, { max: 120, len: 3 }))} aria-label="Minutos de folga depois de cada lavagem" />
              </Row>
              {SIZES.map((x) => (
                <Row key={x.id} title={`Tempo de serviço: ${x.name}`} help={errors.durations || `Ocupa a agenda e faz as etapas do app do cliente avançarem. Carro muito sujo soma o segundo valor.`}>
                  <div className="hours-pick">
                    <Affix suffix="min" width={110} inputMode="numeric" value={d.durations[x.id]} onChange={(e) => setIn('durations', x.id, maskInt(e.target.value, { max: 480, len: 3 }))} aria-label={`Minutos de serviço: ${x.name}`} />
                    <span>+</span>
                    <Affix suffix="min" width={110} inputMode="numeric" value={d.dirtyMinutes[x.id]} onChange={(e) => setIn('dirtyMinutes', x.id, maskInt(e.target.value, { max: 240, len: 3 }))} aria-label={`Minutos a mais se o carro estiver muito sujo: ${x.name}`} />
                  </div>
                </Row>
              ))}
              <Row title="Tempo de deslocamento entre carros" help="Folga reservada depois de cada lavagem para chegar no próximo cliente.">
                <Affix suffix="min" width={132} inputMode="numeric" value={d.travelBuffer} onChange={(e) => set('travelBuffer', maskInt(e.target.value, { max: 240, len: 3 }))} aria-label="Minutos de deslocamento entre carros" />
              </Row>
              <Row title="Equipes atendendo ao mesmo tempo" help="Aumente quando tiver mais de uma equipe ou parceiros na rua.">
                <Stepper value={d.teams} onChange={(v) => set('teams', v)} label="Equipes atendendo ao mesmo tempo" />
              </Row>
            </div>
            <div className="set-summary">
              <CalendarCheck aria-hidden="true" />
              <span>{dayNames.length ? <><b className="cap-first">{dayNames.join(', ')}</b> · das <b className="num">{pad(c.openHour)}h</b> às <b className="num">{pad(c.closeHour)}h</b>{c.lunch && <> (almoço das <b className="num">{hmStr(c.lunch.start)}</b> às <b className="num">{hmStr(c.lunch.end)}</b>)</>}{satOwn && <> (sábado das <b className="num">{pad(sat.open)}h</b> às <b className="num">{pad(sat.close)}h</b>)</>} · cabem cerca de <b className="num">{perDay}</b> {perDay === 1 ? 'lavagem' : 'lavagens'} por dia{satOwn && <> e <b className="num">{perSat}</b> no sábado</>}</> : 'Nenhum dia aberto para agendamento.'}</span>
            </div>
          </Section>

          {/* ------------------------------------------------ PAGAMENTOS */}
          <Section id="pagamentos" changed={changedSecs.has('pagamentos')}>
            <div className="set-two">
              <div className="panel set-card pad">
                <div className="set-card-head"><span><QrCode aria-hidden="true" /><b>Pix da empresa</b></span><span className={`pill ${pixOk ? 'good' : 'sun'}`}>{pixOk ? 'Configurado' : 'Falta a chave'}</span></div>
                <p className="set-help">Gera o QR Code com o valor exato na hora da cobrança.</p>
                <div className="set-inline">
                  <div className="set-row-text"><b>Confirmação automática pelo Mercado Pago</b><small>Ligado: o QR é do Mercado Pago e, quando o cliente paga, a lavagem fica paga sozinha. O dinheiro cai na conta do Mercado Pago, com a taxa do Pix de lá. Desligado: QR da chave abaixo, sem taxa, e a equipe confirma na mão.</small></div>
                  <Toggle checked={d.pixAuto} onChange={(v) => set('pixAuto', v)} label="Confirmação automática do Pix pelo Mercado Pago" />
                </div>
                <div className="row-fields">
                  <Select label="Tipo de chave" value={d.pixKeyType} onChange={(e) => setD((x) => ({ ...x, pixKeyType: e.target.value, pixKey: pixKeyMask(e.target.value, x.pixKey) }))}>
                    <option value="celular">Celular</option><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="aleatoria">Chave aleatória</option>
                  </Select>
                  <Input label="Chave Pix" autoComplete="off" autoCapitalize="none" spellCheck={false} type={d.pixKeyType === 'email' ? 'email' : 'text'} inputMode={d.pixKeyType === 'email' ? 'email' : d.pixKeyType === 'aleatoria' ? 'text' : 'numeric'} value={d.pixKey} onChange={(e) => set('pixKey', pixKeyMask(d.pixKeyType, e.target.value))} error={errors.pix}
                    placeholder={{ celular: PHONE_PLACEHOLDER, cpf: '000.000.000-00', cnpj: '00.000.000/0000-00', email: 'pix@empresa.com', aleatoria: '00000000-0000-0000-0000-000000000000' }[d.pixKeyType]} />
                </div>
                <div className="row-fields">
                  <Input label="Nome do recebedor" value={d.pixName} maxLength={25} onChange={(e) => set('pixName', e.target.value)} hint="Como aparece no banco (até 25 letras)" />
                  <Input label="Cidade" value={d.pixCity} maxLength={15} onChange={(e) => set('pixCity', e.target.value)} hint="Até 15 letras" />
                </div>
                {pixOk && (
                  <div>
                    <Button size="sm" variant="ghost" icon={QrCode} onClick={() => setPixTest(!pixTest)}>{pixTest ? 'Esconder teste' : 'Testar com R$ 0,01'}</Button>
                    <AnimatePresence initial={false}>
                      {pixTest && (
                        <motion.div className="pix-test" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
                          <PixQR size={150} value={pixPayload({ key: d.pixKey, type: d.pixKeyType, name: d.pixName, city: d.pixCity, amount: 0.01, txid: 'TESTE' })} />
                          <p>Leia com o app do seu banco. Deve mostrar o nome do recebedor e R$ 0,01. Salve as alterações antes de usar na rua.</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>
              <div className="panel set-card pad">
                <div className="set-card-head"><span><CreditCard aria-hidden="true" /><b>Maquininha</b></span></div>
                <p className="set-help">Taxas do Tap do Mercado Pago (ou da maquininha que usar). Elas são descontadas sozinhas nos relatórios.</p>
                <div className="row-fields">
                  <Affix label="Crédito à vista" suffix="%" value={d.cardFees.credito} onChange={(e) => setIn('cardFees', 'credito', pctIn(e.target.value))} />
                  <Affix label="Débito" suffix="%" value={d.cardFees.debito} onChange={(e) => setIn('cardFees', 'debito', pctIn(e.target.value))} />
                </div>
                <div className="set-inline">
                  <div className="set-row-text"><b>Parceiro divide a taxa</b><small>Ligado: a comissão é calculada depois de tirar a taxa. Desligado: a empresa paga a taxa sozinha.</small></div>
                  <Toggle checked={d.partnerPaysCardFee} onChange={(v) => set('partnerPaysCardFee', v)} label="Parceiro divide a taxa do cartão" />
                </div>
                <p className="set-example num">R$ 80 no crédito → taxa <b>{money(feeCredit)}</b> · parceiro ({pct(c.partnerCommission)}) recebe <b>{money(partnerOn80)}</b></p>
              </div>
            </div>
          </Section>

          {/* ------------------------------------------------ DIVISÃO */}
          <Section id="divisao" changed={changedSecs.has('divisao')}>
            <div className="panel set-card">
              <div className="split-viz">
                <div className="split-bar" role="img" aria-label={`Atendimento ${pct(c.split.attendance)}, caixa ${pct(c.split.company)}, quem lavou ${pct(washer)}`}>
                  <motion.span className="a" animate={{ flexGrow: Math.max(0.0001, c.split.attendance) }} transition={spring} />
                  <motion.span className="b" animate={{ flexGrow: Math.max(0.0001, c.split.company) }} transition={spring} />
                  <motion.span className="c" animate={{ flexGrow: Math.max(0.0001, washer) }} transition={spring} />
                </div>
                <div className="split-legend">
                  <span><i className="a" />Atendimento e agenda <b className="num">{pct(c.split.attendance)}</b></span>
                  <span><i className="b" />Caixa da empresa <b className="num">{pct(c.split.company)}</b></span>
                  <span><i className="c" />Quem lavou <b className="num">{pct(washer)}</b></span>
                </div>
              </div>
              <Row title="Atendimento e agenda" help="Parte do faturamento para quem atende os clientes e cuida da agenda.">
                <Affix suffix="%" width={132} value={d.split.attendance} onChange={(e) => setIn('split', 'attendance', pctIn(e.target.value))} aria-label="Percentual do atendimento" error={errors.split} />
              </Row>
              <Row title="Caixa da empresa" help="Reserva para produtos, manutenção e crescimento.">
                <Affix suffix="%" width={132} value={d.split.company} onChange={(e) => setIn('split', 'company', pctIn(e.target.value))} aria-label="Percentual do caixa da empresa" />
              </Row>
              <Row title="Comissão padrão do parceiro" help="Quanto o parceiro autônomo recebe por lavagem. Dá para mudar por parceiro em Parceiros.">
                <Affix suffix="%" width={132} value={d.partnerCommission} onChange={(e) => set('partnerCommission', pctIn(e.target.value))} aria-label="Comissão padrão do parceiro" />
              </Row>
            </div>
            <p className="set-note">Em uma lavagem de {money0(100)}: {money(c.split.attendance)} para o atendimento, {money(c.split.company)} para o caixa e {money(washer)} para quem lavou, antes dos gastos.</p>
          </Section>

          {/* ------------------------------------------------ AVISOS */}
          <Section id="avisos">
            <PushOptIn />
            <div className="set-two">
              <div className="panel set-card pad">
                <div className="set-card-head"><span><BellRing aria-hidden="true" /><b>A equipe recebe</b></span></div>
                <ul className="notif-list">
                  <li><CalendarCheck aria-hidden="true" /><span><b>Novo agendamento</b><small>Com valor, dia e horário já no título</small></span></li>
                  <li><XCircle aria-hidden="true" /><span><b>Cancelamento</b><small>Quando o cliente desmarca pelo app</small></span></li>
                  <li><Star aria-hidden="true" /><span><b>Avaliação</b><small>Quando o cliente dá a nota da lavagem</small></span></li>
                </ul>
              </div>
              <div className="panel set-card pad">
                <div className="set-card-head"><span><Car aria-hidden="true" /><b>O cliente recebe</b></span></div>
                <ul className="notif-list">
                  <li><Check aria-hidden="true" /><span><b>Confirmação e mudanças</b><small>Confirmado, remarcado ou cancelado</small></span></li>
                  <li><Clock3 aria-hidden="true" /><span><b>Lembretes</b><small>Na véspera às 19h e 1 hora antes</small></span></li>
                  <li><MapPin aria-hidden="true" /><span><b>Acompanhamento</b><small>A caminho, chegamos, lavando e carro pronto</small></span></li>
                </ul>
              </div>
            </div>
            <p className="set-note">Os avisos são ligados em cada aparelho. Peça para cada pessoa da equipe abrir o painel no próprio celular e tocar em "Ativar avisos".</p>
          </Section>

          {/* ------------------------------------------------ SEGURANÇA */}
          <Section id="seguranca" changed={changedSecs.has('seguranca')}>
            <div className="panel set-card pad">
              {REMOTE ? (
                <>
                  <div className="set-card-head"><span><KeyRound aria-hidden="true" /><b>Senha do painel</b></span></div>
                  <p className="set-help">Use pelo menos 8 caracteres. Ao trocar, os outros aparelhos saem do painel e precisam entrar de novo.</p>
                  <div className="row-fields">
                    <Input label="Nova senha" type="password" autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
                    <Input label="Repita a nova senha" type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} error={pw.b && pw.a !== pw.b ? 'As senhas não são iguais.' : ''} />
                  </div>
                  <div><Button variant="ghost" icon={KeyRound} onClick={savePw} loading={pwBusy} disabled={!pw.a || !pw.b}>Trocar senha</Button></div>
                </>
              ) : (
                <>
                  <div className="set-card-head"><span><KeyRound aria-hidden="true" /><b>PIN da equipe</b></span></div>
                  <p className="set-help">Troque o PIN inicial antes de divulgar o app.</p>
                  <Input label="PIN" type="password" inputMode="numeric" value={d.adminPin || ''} onChange={(e) => set('adminPin', e.target.value.replace(/\D/g, '').slice(0, 8))} error={errors.pin} />
                </>
              )}
            </div>
          </Section>

          {/* ------------------------------------------------ DADOS */}
          <Section id="dados">
            <div className="panel set-card">
              <Row title="Baixar backup" help={REMOTE ? 'Os dados já ficam salvos online. O backup é uma cópia extra, boa para guardar uma vez por mês.' : 'Os dados ficam só neste aparelho. Faça backup toda semana.'}>
                <Button variant="ghost" size="sm" icon={Download} onClick={backup}>Baixar</Button>
              </Row>
              <Row title="Restaurar backup" help="Substitui os dados atuais pelos do arquivo escolhido.">
                <Button variant="ghost" size="sm" icon={Upload} onClick={() => fileRef.current?.click()}>Escolher arquivo</Button>
                <input ref={fileRef} type="file" accept="application/json" hidden onChange={restore} />
              </Row>
              {!REMOTE && !s.demo && s.clients.length === 0 && (
                <Row title="Dados de exemplo" help="Carrega clientes e lavagens fictícios para testar o painel.">
                  <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => { resetDemo(); toast('Dados de exemplo carregados.') }}>Carregar</Button>
                </Row>
              )}
            </div>
            <div className="danger-zone">
              <div className="set-row-text"><b><TriangleAlert aria-hidden="true" />Apagar todos os dados</b><small>Remove clientes, agendamentos e lançamentos. As configurações ficam. Não dá para desfazer — baixe um backup antes.</small></div>
              {confirm === 'clear'
                ? <div className="hstack" style={{ gap: 8 }}><Button size="sm" variant="danger" onClick={() => { clearDemo(); setConfirm(null); toast('Tudo apagado. Pronto para começar.') }}>Sim, apagar tudo</Button><Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancelar</Button></div>
                : <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirm('clear')}>Apagar tudo</Button>}
            </div>
          </Section>
        </div>
      </div>

      <AnimatePresence>
        {dirty && (
          <motion.div className="save-bar" role="status" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0, transition: { duration: 0.15 } }} transition={spring}>
            <span className="save-dot" aria-hidden="true" />
            <span className="grow">{firstError || `${changedKeys.length} ${changedKeys.length === 1 ? 'alteração não salva' : 'alterações não salvas'}`}</span>
            <Button size="sm" variant="ghost" onClick={discard}>Descartar</Button>
            <Button size="sm" variant="aqua" icon={Save} onClick={save}>Salvar</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
