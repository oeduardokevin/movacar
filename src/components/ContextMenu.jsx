import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IS_SSR } from '../lib/ssr'
import { motion, AnimatePresence } from 'motion/react'
import './contextmenu.css'

// =====================================================================
//  Menu de botão direito (e toque longo no celular).
//  Uso:  const menu = useContextMenu()
//        <div onContextMenu={(e) => menu(e, [{ label, icon, onSelect }])} />
//  Itens: { label, icon, onSelect, danger, disabled, hint } | { divider: true } | { title: 'Texto' }
// =====================================================================
const Ctx = createContext(() => {})
export const useContextMenu = () => useContext(Ctx)

export function ContextMenuProvider({ children }) {
  const [menu, setMenu] = useState(null) // { x, y, items, from }
  const close = useCallback(() => setMenu(null), [])
  const show = useCallback((e, items) => {
    // tira vazios e divisórias sobrando (no começo, no fim ou em dobro)
    const list = (items || []).filter(Boolean).filter((it, i, arr) => !it.divider || (i > 0 && i < arr.length - 1 && !arr[i - 1].divider && !arr[i - 1].title))
    while (list.length && list[list.length - 1].divider) list.pop()
    if (!list.length) return
    e.preventDefault?.()
    e.stopPropagation?.()
    const r = e.currentTarget?.getBoundingClientRect?.()
    // Teclado (tecla Menu / Shift+F10) não tem posição de mouse: abre junto do item
    const viaKeyboard = !e.clientX && !e.clientY
    setMenu({ x: viaKeyboard && r ? r.left + 24 : e.clientX, y: viaKeyboard && r ? r.top + r.height / 2 : e.clientY, items: list, from: document.activeElement })
  }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      {!IS_SSR && createPortal(<AnimatePresence>{menu && <Menu key={`${menu.x}-${menu.y}`} menu={menu} onClose={close} />}</AnimatePresence>, document.body)}
    </Ctx.Provider>
  )
}

function Menu({ menu, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y, origin: 'top left', ready: false })
  // Mantém o menu dentro da tela
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { offsetWidth: w, offsetHeight: h } = el
    const pad = 8
    const flipX = menu.x + w + pad > window.innerWidth
    const flipY = menu.y + h + pad > window.innerHeight
    setPos({
      left: Math.max(pad, flipX ? menu.x - w : menu.x),
      top: Math.max(pad, flipY ? Math.max(pad, menu.y - h) : menu.y),
      origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`,
      ready: true,
    })
  }, [menu])
  useEffect(() => {
    const first = ref.current?.querySelector('[role="menuitem"]:not([disabled])')
    first?.focus({ preventScroll: true })
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose() }
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); menu.from?.focus?.() }
      if (e.key === 'Tab') { e.preventDefault(); onClose() }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])]
        const i = items.indexOf(document.activeElement)
        const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
        items[n]?.focus()
      }
    }
    document.addEventListener('mousedown', away, true)
    document.addEventListener('touchstart', away, true)
    document.addEventListener('contextmenu', away, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('mousedown', away, true)
      document.removeEventListener('touchstart', away, true)
      document.removeEventListener('contextmenu', away, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose, menu.from])
  return (
    <motion.div ref={ref} className="ctx-menu" role="menu" aria-orientation="vertical"
      style={{ left: pos.left, top: pos.top, transformOrigin: pos.origin, visibility: pos.ready ? 'visible' : 'hidden' }}
      initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.09 } }} transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      onContextMenu={(e) => e.preventDefault()}>
      {menu.items.map((it, k) => {
        if (it.divider) return <div key={k} className="ctx-sep" role="separator" />
        if (it.title) return <div key={k} className="ctx-title"><b className="truncate">{it.title}</b>{it.sub && <small className="truncate">{it.sub}</small>}</div>
        const Icon = it.icon
        return (
          <button key={k} type="button" role="menuitem" disabled={it.disabled} className={`ctx-item ${it.danger ? 'danger' : ''}`}
            onClick={() => { onClose(); it.onSelect?.() }}>
            {Icon ? <Icon aria-hidden="true" /> : <span className="ctx-noicon" />}
            <span className="grow">{it.label}</span>
            {it.hint && <small>{it.hint}</small>}
          </button>
        )
      })}
    </motion.div>
  )
}

// Liga um item ao menu: botão direito no computador e toque longo no celular
// (o iPhone não dispara "contextmenu").   const bind = useMenuBinder()
// <li {...bind(() => itens)} />
export function useMenuBinder() {
  const menu = useContextMenu()
  const t = useRef({ timer: null, fired: false, x: 0, y: 0 })
  const clear = () => clearTimeout(t.current.timer)
  return (getItems) => ({
    'data-ctx': '',
    onContextMenu: (e) => { clear(); menu(e, getItems()) },
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return
      const { clientX, clientY, currentTarget } = e
      Object.assign(t.current, { fired: false, x: clientX, y: clientY })
      clear()
      t.current.timer = setTimeout(() => {
        t.current.fired = true
        navigator.vibrate?.(8)
        menu({ clientX, clientY, currentTarget, preventDefault() {}, stopPropagation() {} }, getItems())
      }, 450)
    },
    onPointerMove: (e) => { if (Math.hypot(e.clientX - t.current.x, e.clientY - t.current.y) > 8) clear() },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onClickCapture: (e) => { if (t.current.fired) { e.preventDefault(); e.stopPropagation(); t.current.fired = false } },
  })
}
