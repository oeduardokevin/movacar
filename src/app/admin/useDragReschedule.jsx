import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, animate, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from 'motion/react'
import { toHHMM, toMin } from '../../lib/format'

// Arrastar uma lavagem na grade (dia, 3 dias e semana) para remarcar.
// Mouse: segure (ou comece a mover) e arraste. Toque: segure ~0,35 s até o card "levantar" e arraste.
// Soltar sem mover no toque abre o menu da lavagem (como antes). Esc cancela.
const SNAP = 10                  // encaixa de 10 em 10 minutos
const HOLD_MOUSE = 220, HOLD_TOUCH = 350
export const canDrag = (e) => e.status === 'agendado' || e.status === 'confirmado'

export function useDragReschedule({ scroller, openH, closeH, hourH, onDrop }) {
  const reduce = useReducedMotion()
  const [drag, setDrag] = useState(null)          // { e, w, h, target, phase }
  const g = useRef(null)                           // dados do gesto (sem re-render)
  const suppress = useRef(false)
  const x = useMotionValue(0), y = useMotionValue(0)
  const vx = useVelocity(x)
  const tilt = useSpring(useTransform(vx, [-1600, 0, 1600], reduce ? [0, 0, 0] : [-9, 0, 9]), { stiffness: 380, damping: 26 })

  const hit = (px, py) => {
    const s = g.current; const root = scroller.current
    if (!s || !root) return null
    const cols = [...root.querySelectorAll('.tg-col[data-date]')]
    if (!cols.length) return null
    let best = null, bestD = Infinity
    for (const c of cols) {
      const r = c.getBoundingClientRect()
      const d = px < r.left ? r.left - px : px > r.right ? px - r.right : 0
      if (d < bestD) { bestD = d; best = { c, r } }
    }
    if (!best || bestD > 160) return null
    const dur = s.e.minutes || 60
    const raw = openH * 60 + ((py - s.gy - best.r.top) / hourH) * 60
    const min = Math.max(openH * 60, Math.min(closeH * 60 - dur, Math.round(raw / SNAP) * SNAP))
    return { date: best.c.dataset.date, start: toHHMM(min), col: best.r, top: ((min - openH * 60) / 60) * hourH }
  }

  const lift = () => {
    const s = g.current
    if (!s || s.lifted) return
    s.lifted = true
    navigator.vibrate?.(10)
    document.documentElement.classList.add('ev-dragging')
    x.set(s.rect.left); y.set(s.rect.top)
    const t = hit(s.px, s.py)
    s.target = t
    setDrag({ e: s.e, w: s.rect.width, h: s.rect.height, target: t, phase: 'lift' })
    const loop = () => { if (!g.current?.lifted) return; autoScroll(); s.raf = requestAnimationFrame(loop) }
    s.raf = requestAnimationFrame(loop)
  }

  const autoScroll = () => {
    const s = g.current, root = scroller.current
    if (!s || !root || s.dropping) return
    const own = root.scrollHeight > root.clientHeight + 2 && getComputedStyle(root).overflowY !== 'visible'
    const top = own ? root.getBoundingClientRect().top + 60 : 80, bottom = own ? root.getBoundingClientRect().bottom : window.innerHeight
    const edge = 70
    let v = 0
    if (s.py < top + edge) v = -Math.ceil(((top + edge - s.py) / edge) * 14)
    else if (s.py > bottom - edge) v = Math.ceil(((s.py - (bottom - edge)) / edge) * 14)
    if (!v) return
    if (own) root.scrollTop += v; else window.scrollBy(0, v)
    retarget()
  }

  const retarget = () => {
    const s = g.current
    const t = hit(s.px, s.py)
    const k = t ? t.date + t.start : ''
    if (k !== (s.target ? s.target.date + s.target.start : '')) { s.target = t; setDrag((d) => (d ? { ...d, target: t } : d)) }
    else if (t) s.target = t
  }

  const finish = async (commit) => {
    const s = g.current
    if (!s) return
    cancelAnimationFrame(s.raf)
    s.dropping = true
    const t = s.target
    const moved = t && (t.date !== s.e.date || t.start !== s.e.start)
    const spring = reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 38 }
    if (commit && moved) {
      setDrag((d) => (d ? { ...d, phase: 'drop' } : d))
      await Promise.all([animate(x, t.col.left + 3, spring), animate(y, t.col.top + t.top, spring)])
      onDrop(s.e, { date: t.date, start: t.start })
    } else {
      setDrag((d) => (d ? { ...d, phase: 'back' } : d))
      const src = scroller.current?.querySelector(`[data-ev="${s.e.id}"]`)?.getBoundingClientRect() || s.rect
      await Promise.all([animate(x, src.left, spring), animate(y, src.top, spring)])
    }
    end()
  }

  const end = () => {
    const s = g.current
    if (s) { clearTimeout(s.timer); cancelAnimationFrame(s.raf); s.off?.() }
    g.current = null
    document.documentElement.classList.remove('ev-dragging')
    setDrag(null)
  }

  useEffect(() => () => { if (g.current) end() }, []) // eslint-disable-line

  // Props para cada card da grade. `menu` é o abridor do menu de contexto (bind da lavagem).
  const handlers = (e, menu) => {
    if (!canDrag(e)) return menu
    return {
      ...menu,
      'data-ev': e.id,
      onPointerDown: (ev) => {
        if (g.current || (ev.pointerType === 'mouse' && ev.button !== 0)) return
        const touch = ev.pointerType !== 'mouse'
        const el = ev.currentTarget
        const rect = el.getBoundingClientRect()
        const s = { e, el, rect, touch, px: ev.clientX, py: ev.clientY, x0: ev.clientX, y0: ev.clientY, gx: ev.clientX - rect.left, gy: ev.clientY - rect.top, lifted: false, moved: false }
        g.current = s
        s.timer = setTimeout(lift, touch ? HOLD_TOUCH : HOLD_MOUSE)
        const move = (m) => {
          if (m.pointerId !== ev.pointerId) return
          s.px = m.clientX; s.py = m.clientY
          const dist = Math.hypot(m.clientX - s.x0, m.clientY - s.y0)
          if (!s.lifted) {
            if (touch && dist > 8) { end(); return }          // o dedo estava rolando a tela
            if (!touch && dist > 4) { clearTimeout(s.timer); lift() }
            if (!s.lifted) return
          }
          if (dist > 6) s.moved = true
          x.set(m.clientX - s.gx); y.set(m.clientY - s.gy)
          retarget()
        }
        const up = (u) => {
          if (u.pointerId !== ev.pointerId) return
          clearTimeout(s.timer)
          if (!s.lifted) { end(); return }                  // clique normal: abre a lavagem
          suppress.current = true; setTimeout(() => { suppress.current = false }, 450)  // engole o clique que vem depois de soltar
          if (touch && !s.moved) {                           // segurou e soltou: menu, como antes
            finish(false)
            menu?.onContextMenu?.({ clientX: s.x0, clientY: s.y0, currentTarget: el, preventDefault() {}, stopPropagation() {} })
            return
          }
          finish(u.type !== 'pointercancel')
        }
        const key = (k) => { if (k.key === 'Escape' && s.lifted) finish(false) }
        const block = (t) => { if (s.lifted) t.preventDefault() }   // segura a rolagem enquanto arrasta no toque
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        window.addEventListener('keydown', key)
        window.addEventListener('touchmove', block, { passive: false })
        s.off = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
          window.removeEventListener('pointercancel', up); window.removeEventListener('keydown', key)
          window.removeEventListener('touchmove', block)
        }
      },
      onClickCapture: (ev) => { if (suppress.current) { suppress.current = false; ev.preventDefault(); ev.stopPropagation() } },
      onContextMenu: (ev) => { if (g.current?.lifted) { ev.preventDefault(); return } menu?.onContextMenu?.(ev) },
    }
  }

  const ghost = (render, clsOf) => drag && createPortal(
    <motion.div className="ev-ghost-pos" style={{ x, y, width: drag.w, height: drag.h, rotate: tilt }} aria-hidden="true">
      <motion.div className={`ev ev-ghost ${drag.phase} ${clsOf?.(drag.e) || ''}`}
        initial={{ scale: 1, boxShadow: '0 0 0 rgba(11,27,36,0)' }}
        animate={drag.phase === 'lift'
          ? { scale: reduce ? 1.02 : 1.06, rotate: reduce ? 0 : -2.5, boxShadow: '0 22px 48px rgba(11,27,36,.28), 0 6px 14px rgba(11,27,36,.16)' }
          : { scale: 1, rotate: 0, boxShadow: '0 2px 6px rgba(11,27,36,.10)' }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}>
        {render(drag.e, drag.target)}
      </motion.div>
    </motion.div>, document.body)

  return { drag, handlers, ghost, durOf: (e) => e.minutes || 60, endAt: (start, e) => toHHMM(toMin(start) + (e.minutes || 60)) }
}
