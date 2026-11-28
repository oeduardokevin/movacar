import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'

function useWidth() {
  const ref = useRef(null)
  const [w, setW] = useState(640)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

function niceMax(v) {
  if (v <= 0) return 10
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

// Barras agrupadas (1 ou mais séries). series: [{ key, label, color }]
export function BarChart({ data, series, height = 220, format = (v) => v, labelEvery = 1, ariaLabel, onPick }) {
  const [ref, W] = useWidth()
  const [hover, setHover] = useState(null)
  const pad = { l: 46, r: 8, t: 12, b: 26 }
  const iw = W - pad.l - pad.r
  const ih = height - pad.t - pad.b
  const max = niceMax(Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key] || 0))))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const band = iw / Math.max(1, data.length)
  const groupW = Math.min(band * 0.72, series.length * 22)
  const barW = Math.max(3, (groupW - (series.length - 1) * 2) / series.length)
  const y = (v) => pad.t + ih - (v / max) * ih
  const bar = (x, v, w) => {
    const h = Math.max(0, (v / max) * ih)
    if (h <= 0) return ''
    const r = Math.min(4, w / 2, h)
    const top = pad.t + ih - h
    return `M${x},${pad.t + ih}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${pad.t + ih}Z`
  }
  const hd = hover != null ? data[hover] : null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg className="chart" width={W} height={height} viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">{format(t, true)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const gx = pad.l + i * band + (band - groupW) / 2
          return (
            <g key={i}>
              {hover === i && <rect x={pad.l + i * band + 1} y={pad.t} width={band - 2} height={ih} fill="var(--ink)" opacity=".04" rx="6" />}
              {series.map((s, k) => (
                <motion.path key={s.key} d={bar(gx + k * (barW + 2), d[s.key] || 0, barW)} fill={s.color} initial={{ opacity: 0 }} animate={{ opacity: hover == null || hover === i ? 1 : 0.45 }} transition={{ duration: 0.25, delay: hover == null ? i * 0.012 : 0 }} />
              ))}
              {i % labelEvery === 0 && <text x={pad.l + i * band + band / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--ink-3)">{d.label}</text>}
              <rect x={pad.l + i * band} y={pad.t} width={band} height={ih + pad.b} fill="transparent" style={onPick ? { cursor: 'pointer' } : undefined} onMouseEnter={() => setHover(i)} onClick={() => { setHover(i); onPick?.(d, i) }} />
            </g>
          )
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} stroke="var(--line-2)" />
      </svg>
      {hd && (
        <div className="chart-tip" style={{ left: Math.min(W - 170, Math.max(0, pad.l + hover * band + band / 2 - 80)) }}>
          <b>{hd.full || hd.label}</b>
          {series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}<em className="num">{format(hd[s.key] || 0)}</em></span>)}
        </div>
      )}
    </div>
  )
}

export function HBars({ items, format, color = 'var(--viz-in)', onPick, active }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className="bars-h">
      {items.map((it, k) => {
        const inner = (
          <>
            <span className="truncate">{it.label}</span>
            <div className="track"><motion.i style={{ background: color }} initial={{ scaleX: 0 }} animate={{ scaleX: it.value / max }} transition={{ duration: 0.7, delay: k * 0.05, ease: [0.22, 1, 0.36, 1] }} /></div>
            <b className="num">{format(it.value)}</b>
          </>
        )
        return onPick
          ? <button key={it.label} type="button" className={`bar-h is-link ${active === it.label ? 'is-on' : ''}`} aria-pressed={active === it.label} onClick={() => onPick(it.label)} title={`Filtrar por ${it.label}`}>{inner}</button>
          : <div key={it.label} className="bar-h">{inner}</div>
      })}
    </div>
  )
}
