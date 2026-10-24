// =====================================================================
//  Acompanhamento da lavagem pelo relógio.
//  A equipe só toca em "Iniciar serviço" e "Finalizar serviço"; as etapas
//  do meio avançam sozinhas, pela fatia de tempo de cada uma (config.js).
// =====================================================================
import { useEffect, useState } from 'react'
import { WASH_STAGES } from '../config'

// Minuto em que cada etapa começa, para uma lavagem de `total` minutos
export function washPlan(total = 60) {
  const t = Math.max(20, Number(total) || 60)
  let acc = 0
  return WASH_STAGES.map((st, k) => {
    const from = Math.round(acc * t)
    acc += st.share
    const to = k === WASH_STAGES.length - 1 ? t : Math.round(acc * t)
    return { ...st, index: k, from, to, minutes: to - from }
  })
}

// Onde a lavagem está agora. `null` se ainda não começou.
export function washProgress(b, now = Date.now()) {
  if (!b?.startedAt) return null
  const plan = washPlan(b.minutes)
  const total = plan[plan.length - 1].to
  const start = new Date(b.startedAt).getTime()
  const done = b.status === 'concluido'
  const end = done && b.finishedAt ? new Date(b.finishedAt).getTime() : now
  const elapsed = Math.max(0, (end - start) / 60000)
  let index = plan.findIndex((st) => elapsed < st.to)
  if (index < 0) index = plan.length - 1 // passou do previsto: segue em "Finalizando" até a equipe encerrar
  const stage = plan[index]
  const last = index === plan.length - 1
  return {
    plan, total, elapsed, index, stage, done,
    over: !done && elapsed > total,
    // fração 0–1 dentro da etapa atual (a última nunca "fecha" sozinha)
    stagePct: done ? 1 : Math.min(last ? 0.92 : 1, (elapsed - stage.from) / Math.max(1, stage.minutes)),
    pct: done ? 1 : Math.min(0.97, elapsed / total),
    left: Math.max(0, Math.ceil(total - elapsed)),
    eta: new Date(start + total * 60000),
    at: (k) => new Date(start + plan[k].from * 60000),
  }
}

// Relógio que só roda enquanto a tela está aberta
export function useNow(ms = 15000, active = true) {
  const [n, setN] = useState(Date.now())
  useEffect(() => {
    if (!active) return undefined
    const tick = () => setN(Date.now())
    const t = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [ms, active])
  return n
}

export const hhmm = (d) => {
  if (!d) return '–'
  const x = d instanceof Date ? d : new Date(d)
  return Number.isNaN(x.getTime()) ? '–' : `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`
}
