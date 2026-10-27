import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, useMotionValue, useSpring, useReducedMotion } from 'motion/react'
import { X, CircleCheck, LoaderCircle, ArrowRight, Sun, Moon, Eye, EyeOff } from 'lucide-react'
import { useTheme } from '../lib/theme'
import { STATUS } from '../lib/store'
import { initials, maskMoney, maskDecimal } from '../lib/format'
import { BRAND } from '../config'
import { IS_SSR } from '../lib/ssr'
import { SYMBOL_M, SYMBOL_DROP, WORD } from './brand'

export const spring = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }
export const softSpring = { type: 'spring', stiffness: 220, damping: 26 }

// Reflexo do vidro segue o ponteiro
export function useGlassPointer() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const move = (e) => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - r.left}px`)
      el.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    el.addEventListener('pointermove', move)
    return () => el.removeEventListener('pointermove', move)
  }, [])
  return ref
}

export function Glass({ as: Tag = 'div', className = '', strong, pill, children, ...rest }) {
  const ref = useGlassPointer()
  return (
    <Tag ref={ref} className={`glass ${strong ? 'strong' : ''} ${pill ? 'pill' : ''} ${className}`} {...rest}>
      {children}
    </Tag>
  )
}

// Botão com mola no toque, brilho que passa e (opcional) efeito magnético
export function Button({ variant = '', size = '', block, icon: Icon, arrow, loading, magnetic, className = '', children, href, ...rest }) {
  const reduce = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 250, damping: 18 })
  const sy = useSpring(y, { stiffness: 250, damping: 18 })
  const onMove = (e) => {
    if (!magnetic || reduce || e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    x.set((e.clientX - r.left - r.width / 2) * 0.18)
    y.set((e.clientY - r.top - r.height / 2) * 0.28)
  }
  const onLeave = () => { x.set(0); y.set(0) }
  const cls = `btn ${variant} ${size} ${block ? 'block' : ''} ${!children ? 'icon' : ''} ${className}`
  const content = (
    <>
      <span className="shine" aria-hidden="true" />
      {loading ? <LoaderCircle className="spin" aria-hidden="true" /> : Icon ? <Icon aria-hidden="true" /> : null}
      {children}
      {arrow && <ArrowRight className="btn-arrow" aria-hidden="true" />}
    </>
  )
  const props = {
    className: cls,
    style: magnetic ? { x: sx, y: sy } : undefined,
    whileTap: reduce ? undefined : { scale: 0.955 },
    whileHover: reduce ? undefined : { scale: 1.02 },
    transition: spring,
    onPointerMove: onMove,
    onPointerLeave: onLeave,
    ...rest,
  }
  if (href) return <motion.a href={href} {...props}>{content}</motion.a>
  return <motion.button type="button" disabled={loading || rest.disabled} {...props}>{content}</motion.button>
}

export function IconButton({ icon: Icon, label, ...rest }) {
  return (
    <motion.button type="button" className="icon-btn" aria-label={label} title={label} whileTap={{ scale: 0.9 }} transition={spring} {...rest}>
      <Icon aria-hidden="true" />
    </motion.button>
  )
}

export function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.agendado
  const live = status === 'a_caminho' || status === 'chegou' || status === 'em_lavagem'
  return <span className={`pill ${s.tone} ${live ? 'live' : ''}`}><span className="dot" />{s.label}</span>
}

export function Avatar({ name, lg }) {
  return <span className={`avatar ${lg ? 'lg' : ''}`} aria-hidden="true">{initials(name)}</span>
}

export function Field({ label, hint, error, children, id }) {
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {error ? <span className="error" role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}

export function Input({ label, hint, error, id, ...rest }) {
  const auto = useId()
  const fid = id || auto
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <input id={fid} className="input" aria-invalid={error ? 'true' : undefined} {...rest} />
    </Field>
  )
}
// Campo com prefixo ou sufixo fixo (R$, %, km, min), no mesmo visual do .input
export function AffixInput({ label, hint, error, id, prefix, suffix, lead, trail, className = '', disabled, ...rest }) {
  const auto = useId()
  const fid = id || auto
  const unit = prefix || suffix
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <span className={`input input-affix ${className}`} data-invalid={error ? 'true' : undefined} data-disabled={disabled ? 'true' : undefined}>
        {lead}
        {prefix && <i id={`${fid}-u`} aria-hidden="true">{prefix}</i>}
        <input id={fid} autoComplete="off" disabled={disabled} aria-invalid={error ? 'true' : undefined} aria-describedby={unit ? `${fid}-u` : undefined} {...rest} />
        {suffix && <i id={`${fid}-u`} aria-hidden="true">{suffix}</i>}
        {trail}
      </span>
    </Field>
  )
}
// Valor em reais: "R$" fixo e os números entrando pelos centavos, como na maquininha.
// `value` é o texto mascarado ("53,59") e `onChange` devolve o texto novo. Leia com parseBR().
// Com `allowNegative`, um botão troca entre adicional (+) e desconto (−).
export function MoneyInput({ value, onChange, allowNegative, placeholder = '0,00', ...rest }) {
  const neg = String(value || '').startsWith('-')
  const flip = () => onChange(neg ? String(value).slice(1) : value ? `-${value}` : '')
  return (
    <AffixInput prefix="R$" inputMode="numeric" enterKeyHint="done" placeholder={placeholder} value={value ?? ''}
      className={`money ${neg ? 'neg' : ''}`}
      lead={allowNegative ? <button type="button" className="sign" onClick={flip} disabled={!value} aria-pressed={neg} aria-label={neg ? 'É desconto. Trocar para adicional' : 'É adicional. Trocar para desconto'}>{neg ? '−' : '+'}</button> : null}
      onChange={(e) => onChange(maskMoney(e.target.value, { negative: allowNegative }))} {...rest} />
  )
}
// Senha ou PIN com botão de mostrar/ocultar
export function PasswordInput({ className = '', ...rest }) {
  const [show, setShow] = useState(false)
  return (
    <AffixInput type={show ? 'text' : 'password'} className={`secret ${className}`} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      trail={<button type="button" className="eye" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? 'Ocultar' : 'Mostrar o que foi digitado'}>{show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>}
      {...rest} />
  )
}
// Número com unidade: quantidade, km, %, minutos. `decimals={0}` para inteiros.
export function NumberInput({ value, onChange, decimals = 2, max, intLen, placeholder = '0', ...rest }) {
  return (
    <AffixInput inputMode={decimals ? 'decimal' : 'numeric'} placeholder={placeholder} value={value ?? ''}
      onChange={(e) => onChange(maskDecimal(e.target.value, { decimals, max, intLen }))} {...rest} />
  )
}
export function Select({ label, hint, error, id, children, ...rest }) {
  const auto = useId()
  const fid = id || auto
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <select id={fid} className="input" {...rest}>{children}</select>
    </Field>
  )
}
export function Textarea({ label, hint, id, ...rest }) {
  const auto = useId()
  const fid = id || auto
  return (
    <Field label={label} hint={hint} id={fid}>
      <textarea id={fid} className="input" {...rest} />
    </Field>
  )
}

// Controle segmentado com indicador que "escorre" entre as opções
export function Segmented({ options, value, onChange, label }) {
  const gid = useId()
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value
        const l = typeof o === 'string' ? o : o.label
        const active = v === value
        return (
          <button key={v} type="button" aria-pressed={active} onClick={() => onChange(v)}>
            {active && <motion.span layoutId={`seg-${gid}`} className="seg-thumb" transition={spring} />}
            {l}
          </button>
        )
      })}
    </div>
  )
}

export function Sheet({ open, onClose, title, children, wide, footer }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  // Sempre no <body>: dentro do menu lateral ou da barra do topo (que têm desfoque e posição fixa)
  // o modal ficava preso nelas, cortado ou para fora da tela.
  const node = (
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            className={`sheet ${wide ? 'wide' : ''}`}
            initial={{ y: 60, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0, transition: { duration: 0.16 } }}
            transition={softSpring}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }}
            dragListener={false}
          >
            <div className="sheet-grip" aria-hidden="true" />
            <div className="sheet-head">
              <h2>{title}</h2>
              <IconButton icon={X} label="Fechar" onClick={onClose} />
            </div>
            {children}
            {footer}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return !IS_SSR && typeof document !== 'undefined' ? createPortal(node, document.body) : node
}

const ToastCtx = createContext(() => {})
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((text, opts = {}) => {
    const id = Math.random().toString(36).slice(2)
    setItems((l) => [...l, { id, text, ...opts }])
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), opts.duration || 3600)
  }, [])
  useEffect(() => {
    const on = (e) => push(e.detail)
    window.addEventListener('movacar:toast', on)
    return () => window.removeEventListener('movacar:toast', on)
  }, [push])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} className="toast" layout initial={{ y: 20, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, y: 10, transition: { duration: 0.15 } }} transition={spring}>
              <CircleCheck aria-hidden="true" />
              <span>{t.text}</span>
              {t.action && <button type="button" onClick={() => { t.action.onClick(); setItems((l) => l.filter((x) => x.id !== t.id)) }}>{t.action.label}</button>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      {Icon && <div className="empty-icon"><Icon aria-hidden="true" /></div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  )
}

// Número que conta até o valor
export function CountUp({ value, format = (v) => Math.round(v).toLocaleString('pt-BR'), duration = 0.9 }) {
  const [shown, setShown] = useState(value)
  const from = useRef(0)
  const reduce = useReducedMotion()
  useEffect(() => {
    if (reduce) { setShown(value); return }
    const start = performance.now()
    const a = from.current
    let raf
    const tick = (now) => {
      const p = Math.min(1, (now - start) / (duration * 1000))
      const e = 1 - Math.pow(1 - p, 3)
      setShown(a + (value - a) * e)
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, reduce])
  return <span className="num">{format(shown)}</span>
}

export function Logo({ size = 32, withText = true, className = '', tile = false }) {
  // size = altura do símbolo em px. A cor segue o tema (currentColor); a gota usa o aqua da marca.
  const h = size
  const symbolW = (50.5 / 41.5) * h
  if (tile) {
    return (
      <svg className={`logo ${className}`} width={h} height={h} viewBox="0 0 64 64" role="img" aria-label={BRAND.name}>
        <rect width="64" height="64" rx="15" fill="var(--logo-tile, #0b1b24)" />
        <g transform="translate(8.32 7.21) scale(.74)">
          <path d={SYMBOL_M} fill="none" stroke="#fff" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d={SYMBOL_DROP} fill="#2bd0e3" />
        </g>
      </svg>
    )
  }
  const vbW = withText ? WORD.width : 50.5
  return (
    <svg className={`logo ${className}`} height={h} width={withText ? (WORD.width / 41.5) * h : symbolW} viewBox={`0 12.75 ${vbW} 41.5`} role="img" aria-label={BRAND.name} style={{ display: 'block', overflow: 'visible' }}>
      <g transform="translate(-6.75 0)">
        <path d={SYMBOL_M} fill="none" stroke="currentColor" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
        <path className="logo-drop" d={SYMBOL_DROP} fill="var(--logo-drop, var(--aqua))" />
      </g>
      {withText && <path transform={`translate(${WORD.x} 54.25) scale(${WORD.scale})`} d={WORD.path} fill="currentColor" />}
    </svg>
  )
}

export function LiquidBackground() {
  return (
    <div className="liquid-bg" aria-hidden="true">
      <i /><i /><i /><i />
      <div className="grain" />
    </div>
  )
}

// Botão de tema: sol e lua trocam com giro; a página troca de cor num círculo a partir do botão.
export function ThemeToggle({ className = '', withLabel = false }) {
  const { dark, toggle } = useTheme()
  return (
    <motion.button type="button" className={`theme-toggle ${withLabel ? 'with-label' : ''} ${className}`} onClick={toggle} aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'} title={dark ? 'Tema claro' : 'Tema escuro'} whileTap={{ scale: 0.88 }} transition={spring}>
      <span className="tt-track" aria-hidden="true">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={dark ? 'moon' : 'sun'} className="tt-icon" initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 22 }}>
            {dark ? <Moon /> : <Sun />}
          </motion.span>
        </AnimatePresence>
      </span>
      {withLabel && <span>{dark ? 'Tema escuro' : 'Tema claro'}</span>}
    </motion.button>
  )
}
