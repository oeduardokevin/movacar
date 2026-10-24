import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Home } from 'lucide-react'
import { Logo } from './ui'

// Mapa ilustrado da rota: base da Movacar -> endereço do cliente.
// Não é um mapa de ruas de verdade (não depende de servidor de mapas): as ruas são desenhadas,
// mas a DIREÇÃO entre os dois pontos é real (vem das coordenadas), e a distância aparece no selo.
// Sem as coordenadas do cliente, mostra só a base e a área atendida.

// número pseudoaleatório estável (o mesmo endereço desenha sempre o mesmo mapa)
function rng(seed) {
  let s = seed >>> 0 || 1
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }

export default function RouteMap({ from, to, km, height = 330, bottomSafe = 150 }) {
  const box = useRef(null)
  const [w, setW] = useState(400)
  const [sat, setSat] = useState(0) // altura da barra de status quando o app ocupa a tela toda (iPhone instalado)
  const reduce = useReducedMotion()
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;visibility:hidden;padding-top:max(env(safe-area-inset-top, 0px), var(--sim-sat, 0px))'
    el.appendChild(probe); setSat(parseFloat(getComputedStyle(probe).paddingTop) || 0); probe.remove()
    const set = () => setW(Math.max(260, Math.round(el.getBoundingClientRect().width)))
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const h = height + sat
  const hasTo = to && to.lat != null && to.lng != null

  const g = useMemo(() => {
    const r = rng(hash(`${to?.lat ?? 0},${to?.lng ?? 0}`))
    // posições: a direção base -> cliente é a real; a escala é ajustada para caber
    // área útil: deixa livre a faixa de baixo (onde a folha e o check sobem por cima do mapa)
    // em cima: a barra de status e o botão "Ver no mapa" (12 + 36 px) ficam por cima dos pinos
    const top = sat + 92, bottom = h - bottomSafe
    let B = { x: w / 2, y: (top + bottom) / 2 }, C = null
    if (hasTo) {
      const dx = (to.lng - from.lng) * 111.32 * Math.cos((from.lat * Math.PI) / 180)
      const dy = -(to.lat - from.lat) * 110.57
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len, uy = dy / len
      const spanX = Math.min(w - 160, 300), spanY = bottom - top
      const mx = w / 2, my = (top + bottom) / 2
      // escala única que faz a reta caber na caixa útil, mantendo a direção
      const k = Math.min(spanX / Math.max(Math.abs(ux), 0.01), spanY / Math.max(Math.abs(uy), 0.01), Math.hypot(spanX, spanY))
      B = { x: mx - (ux * k) / 2, y: my - (uy * k) / 2 }
      C = { x: mx + (ux * k) / 2, y: my + (uy * k) / 2 }
      const clamp = (p) => ({ x: Math.min(w - 80, Math.max(80, p.x)), y: Math.min(bottom, Math.max(top, p.y)) })
      B = clamp(B); C = clamp(C)
    }
    // ruas: grade levemente girada + 3 avenidas curvas + 2 praças
    const ang = -14 + r() * 28
    const step = 30 + r() * 10
    const minor = []
    for (let x = -w; x < w * 2; x += step) minor.push(`M${x} ${-h}V${h * 2}`)
    for (let y = -h; y < h * 2; y += step * 0.9) minor.push(`M${-w} ${y}H${w * 2}`)
    const av = []
    for (let k = 0; k < 3; k++) {
      const y0 = h * (0.15 + 0.35 * k) + (r() - 0.5) * 30
      const y1 = y0 + (r() - 0.5) * h * 0.7
      av.push(`M${-20} ${y0} C ${w * 0.3} ${y0 + (r() - 0.5) * 80}, ${w * 0.7} ${y1 + (r() - 0.5) * 80}, ${w + 20} ${y1}`)
    }
    av.push(`M${w * (0.25 + r() * 0.5)} ${-20} C ${w * (0.2 + r() * 0.6)} ${h * 0.4}, ${w * (0.2 + r() * 0.6)} ${h * 0.6}, ${w * (0.25 + r() * 0.5)} ${h + 20}`)
    const parks = [0, 1].map(() => ({ x: r() * (w - 90), y: r() * (h - 70), w: 60 + r() * 50, h: 40 + r() * 34, rot: -20 + r() * 40 }))
    // rota: curva suave entre os pontos, com um "cotovelo" para parecer caminho de rua
    let route = ''
    if (C) {
      const dx = C.x - B.x, dy = C.y - B.y
      const px = -dy * 0.22, py = dx * 0.22
      route = `M${B.x} ${B.y} C ${B.x + dx * 0.32 + px} ${B.y + dy * 0.32 + py}, ${B.x + dx * 0.68 - px} ${B.y + dy * 0.68 - py}, ${C.x} ${C.y}`
    }
    return { B, C, ang, minor: minor.join(''), av, parks, route }
  }, [w, h, sat, from?.lat, from?.lng, to?.lat, to?.lng, hasTo]) // eslint-disable-line

  const draw = reduce ? { initial: false } : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 1.3, ease: [0.22, 1, 0.36, 1], delay: 0.35 } }

  return (
    <div className="rmap" ref={box} style={{ height: h }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <rect width={w} height={h} className="rm-bg" />
        {g.parks.map((p, k) => <rect key={k} x={p.x} y={p.y} width={p.w} height={p.h} rx="22" className="rm-park" transform={`rotate(${p.rot} ${p.x + p.w / 2} ${p.y + p.h / 2})`} />)}
        <g transform={`rotate(${g.ang} ${w / 2} ${h / 2})`}><path d={g.minor} className="rm-street" /></g>
        {g.av.map((d, k) => <g key={k}><path d={d} className="rm-av-edge" /><path d={d} className="rm-av" /></g>)}
        {!g.C && <circle cx={g.B.x} cy={g.B.y} r={Math.min(w, h) * 0.38} className="rm-area" />}
        {g.route && <>
          <path d={g.route} className="rm-route-halo" />
          <motion.path d={g.route} className="rm-route" {...draw} />
        </>}
      </svg>
      {/* base */}
      <div className="rm-pin base" style={{ left: g.B.x, top: g.B.y }}>
        <span className="rm-dot"><Logo size={30} tile /></span>
        <span className="rm-label"><b>{from.label}</b>{from.sub && <small>{from.sub}</small>}</span>
      </div>
      {g.C && (
        <motion.div className="rm-pin you" style={{ left: g.C.x, top: g.C.y }} initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 18, delay: reduce ? 0 : 1.3 }}>
          {!reduce && <span className="rm-pulse" />}
          <span className="rm-dot"><Home aria-hidden="true" /></span>
          <span className="rm-label"><b>{to.label}</b><small>{[to.sub, km != null && `${km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`].filter(Boolean).join(' · ')}</small></span>
        </motion.div>
      )}
    </div>
  )
}
