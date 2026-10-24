// =====================================================================
//  Acompanhamento da lavagem: etapas pelo relógio e fotos de antes e depois.
//  Usado no app do cliente, no Modo rua e no painel da equipe.
// =====================================================================
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Camera, Check, ChevronLeft, ChevronRight, ImageOff, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { savePhoto, PHOTO_KINDS } from '../lib/store'
import { washProgress, useNow, hhmm } from '../lib/wash'
import './wash.css'

const KINDS = ['antes', 'depois']
const shots = (photos) => KINDS.filter((k) => photos?.[k]?.url).map((k) => ({ kind: k, ...photos[k] }))

// ---------------------------------------------------------------- foto em tela cheia
function Lightbox({ items, index, onIndex, onClose }) {
  const closeRef = useRef(null)
  const open = index != null && items[index]
  useEffect(() => {
    if (!open) return undefined
    const prevFocus = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('keydown', onKey, true); prevFocus?.focus?.() }
  }, [open, index, items.length, onClose, onIndex])
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="lightbox" role="dialog" aria-modal="true" aria-label={`Foto de ${open.kind}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={(e) => e.target === e.currentTarget && onClose()}>
          <button ref={closeRef} type="button" className="lb-close" onClick={onClose} aria-label="Fechar foto"><X aria-hidden="true" /></button>
          <AnimatePresence mode="wait" initial={false}>
            <motion.img key={open.url} src={open.url} alt={`Carro ${open.kind === 'antes' ? 'antes' : 'depois'} da lavagem`} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          </AnimatePresence>
          <div className="lb-bar">
            {items.length > 1 && <button type="button" className="lb-nav" onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="Foto anterior"><ChevronLeft aria-hidden="true" /></button>}
            <p><b>{PHOTO_KINDS[open.kind]}</b>{open.at ? <span className="num"> · {hhmm(open.at)}</span> : null}</p>
            {items.length > 1 && <button type="button" className="lb-nav" onClick={() => onIndex(index + 1)} disabled={index === items.length - 1} aria-label="Próxima foto"><ChevronRight aria-hidden="true" /></button>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Shot({ item, onOpen, small }) {
  const [broken, setBroken] = useState(false)
  if (broken) return <div className={`ph empty ${small ? 'sm' : ''}`}><ImageOff aria-hidden="true" /><span>Foto indisponível</span></div>
  return (
    <button type="button" className={`ph ${item.kind} ${small ? 'sm' : ''}`} onClick={onOpen} aria-label={`Ampliar foto de ${item.kind}`}>
      <img src={item.url} alt={`Carro ${item.kind} da lavagem`} loading="lazy" decoding="async" onError={() => setBroken(true)} />
      <span className="ph-tag">{PHOTO_KINDS[item.kind]}</span>
    </button>
  )
}

// Antes e depois lado a lado. `waiting` mostra o espaço da foto que ainda vai chegar.
export function PhotoPair({ photos, waiting }) {
  const items = shots(photos)
  const [open, setOpen] = useState(null)
  if (!items.length && !waiting) return null
  return (
    <>
      <div className={`photo-pair ${items.length + (waiting ? 1 : 0) < 2 ? 'single' : ''}`}>
        {items.map((it, k) => <Shot key={it.kind} item={it} onOpen={() => setOpen(k)} />)}
        {waiting && <div className="ph empty"><Camera aria-hidden="true" /><span>{waiting}</span></div>}
      </div>
      <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
    </>
  )
}

// Miniatura única (cartão "lavando agora")
export function PhotoThumb({ photos, kind = 'antes' }) {
  const items = shots(photos)
  const k = items.findIndex((x) => x.kind === kind)
  const [open, setOpen] = useState(null)
  if (k < 0) return null
  return (
    <>
      <Shot item={items[k]} small onOpen={() => setOpen(k)} />
      <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
    </>
  )
}
export const photoCount = (b) => shots(b?.photos).length

// ---------------------------------------------------------------- barra de etapas (4 trechos proporcionais)
export function StageBar({ progress, label }) {
  const p = progress
  return (
    <div className="wl-bar" role="progressbar" aria-valuemin={0} aria-valuemax={p.plan.length} aria-valuenow={p.done ? p.plan.length : p.index + 1} aria-valuetext={label || `Etapa ${p.index + 1} de ${p.plan.length}: ${p.stage.name}`}>
      {p.plan.map((st, k) => {
        const fill = p.done || k < p.index ? 1 : k === p.index ? p.stagePct : 0
        return (
          <span key={st.id} className={`wl-seg ${fill === 1 ? 'done' : ''} ${!p.done && k === p.index ? 'on' : ''}`} style={{ flexGrow: st.share }}>
            <i style={{ transform: `scaleX(${fill})` }} />
          </span>
        )
      })}
    </div>
  )
}

// Lista das etapas com horário: feito, agora, previsto
export function StageList({ progress }) {
  const p = progress
  return (
    <ol className="wash-steps">
      {p.plan.map((st, k) => {
        const state = p.done || k < p.index ? 'done' : k === p.index ? 'current' : 'todo'
        return (
          <li key={st.id} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="ws-dot" aria-hidden="true">{state === 'done' && <Check />}</span>
            <b>{st.name}</b>
            <span className="ws-time num">{state === 'current' ? 'agora' : `${state === 'todo' ? '~' : ''}${hhmm(p.at(k))}`}</span>
          </li>
        )
      })}
    </ol>
  )
}

// ---------------------------------------------------------------- cliente: lavagem ao vivo
export function WashLive({ booking }) {
  const now = useNow(15000)
  const p = washProgress(booking, now)
  if (!p) return null
  return (
    <div className="wash-live">
      <div className="wl-now">
        <div>
          <span className="wl-tag"><i aria-hidden="true" />Etapa {p.index + 1} de {p.plan.length}</span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={p.stage.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
              <h3 aria-live="polite">{p.stage.name}</h3>
              <p>{p.stage.desc}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <PhotoThumb photos={booking.photos} kind="antes" />
      </div>
      <StageBar progress={p} />
      <dl className="wl-facts">
        <div><dt>Começou</dt><dd className="num">{hhmm(booking.startedAt)}</dd></div>
        {!p.over && <div><dt>Previsão</dt><dd className="num">{hhmm(p.eta)}</dd></div>}
        {!p.over && <div><dt>Faltam</dt><dd className="num">~{p.left} min</dd></div>}
      </dl>
      {p.over && <p className="wl-late">Estamos nos últimos detalhes. Avisamos assim que o carro ficar pronto.</p>}
      <StageList progress={p} />
    </div>
  )
}

// ---------------------------------------------------------------- equipe: tirar e enviar a foto
// ref.open() abre a câmera do celular (usado pelo botão principal do Modo rua)
export function PhotoCapture({ ref, booking, kind, title, hint, onBusy }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const photo = booking.photos?.[kind]
  useImperativeHandle(ref, () => ({ open: () => input.current?.click() }), [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setPreview(URL.createObjectURL(file))
    setBusy(true); onBusy?.(true)
    try { await savePhoto(booking.id, kind, file) } catch (err) { setError(err?.message || 'Não deu para enviar a foto.') } finally { setBusy(false); onBusy?.(false); setPreview(null) }
  }
  const shown = preview || photo?.url
  return (
    <section className={`shot ${photo ? 'has' : ''} ${error ? 'err' : ''}`}>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
      <div className="shot-frame">
        {shown ? <img src={shown} alt={`Foto de ${kind} tirada agora`} /> : <Camera aria-hidden="true" />}
        {busy && <span className="shot-busy"><LoaderCircle aria-hidden="true" /></span>}
        {photo && !busy && <span className="shot-ok" aria-hidden="true"><Check /></span>}
      </div>
      <div className="shot-body">
        <b>{title}</b>
        <p role={error ? 'alert' : undefined}>{busy ? 'Enviando a foto…' : error || (photo ? `Enviada às ${hhmm(photo.at)}. O cliente já vê no app.` : hint)}</p>
        <button type="button" className="link-btn" onClick={() => input.current?.click()} disabled={busy}>
          {photo || error ? <RefreshCw aria-hidden="true" /> : <Camera aria-hidden="true" />}
          {error ? 'Tentar de novo' : photo ? 'Trocar foto' : 'Tirar foto'}
        </button>
      </div>
    </section>
  )
}
