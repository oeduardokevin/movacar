// =====================================================================
//  "Ilha ao vivo": o que está acontecendo agora, no topo do app.
//  Equipe e parceiro: a lavagem em andamento (ou a caminho / no local),
//  quantas já foram hoje e a próxima. Cliente: a lavagem dele de hoje.
//  Também mantém o número no ícone do app (lavagens que faltam hoje).
// =====================================================================
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, clientById, LIVE_STATUS } from './store'
import { sortByDateTime } from './schedule'
import { today } from './format'
import { washProgress } from './wash'

const ORDER = ['em_lavagem', 'chegou', 'a_caminho']
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'Cliente'
const placeOf = (b) => (b.address?.district && b.address.district !== 'Minha localização' ? b.address.district : '')

// Lavagens de hoje que esta pessoa acompanha
export function dayJobs(s, role, t = today()) {
  const me = s.session?.id
  return s.bookings
    .filter((b) => b.date === t && b.status !== 'cancelado')
    .filter((b) => (role === 'partner' ? b.partnerId === me : role === 'client' ? b.clientId === me : true))
    .sort(sortByDateTime)
}

// A que aparece na ilha: primeiro a lavagem, depois "no local" e "a caminho".
// Equipe: as da própria equipe vêm antes das dos parceiros.
export function pickLive(jobs, role) {
  const live = jobs.filter((b) => LIVE_STATUS.includes(b.status))
  const rank = (b) => ORDER.indexOf(b.status) * 2 + (role === 'admin' && b.partnerId ? 1 : 0)
  return live.sort((a, b) => rank(a) - rank(b))[0] || null
}

export function describe(s, b) {
  if (!b) return null
  const c = clientById(s, b.clientId)
  const car = c?.cars?.find((x) => x.id === b.carId)
  const partner = b.partnerId ? s.partners.find((p) => p.id === b.partnerId) : null
  return { name: firstName(c?.name), car: car?.model || '', place: placeOf(b), partner: partner ? firstName(partner.name) : '' }
}

// Estado completo da ilha. `doneFlash`: a lavagem que acabou de ser concluída (mostra o ✓ por alguns segundos).
export function useLive(role) {
  const s = useStore()
  const jobs = useMemo(() => dayJobs(s, role), [s, role])
  const live = pickLive(jobs, role)
  const done = jobs.filter((b) => b.status === 'concluido')
  const pending = jobs.filter((b) => b.status !== 'concluido')
  const next = pending.find((b) => !LIVE_STATUS.includes(b.status)) || null
  const sum = jobs.reduce((a, b) => a + (Number(b.total) || 0), 0)
  const doneSum = done.reduce((a, b) => a + (Number(b.total) || 0), 0)

  // ✓ concluída: percebe quando a lavagem que estava na ilha mudou para "concluído"
  const watched = useRef(null)
  const [doneFlash, setDoneFlash] = useState(null)
  useEffect(() => {
    const prev = watched.current
    if (prev && (!live || live.id !== prev)) {
      const b = jobs.find((x) => x.id === prev)
      if (b?.status === 'concluido') setDoneFlash({ id: b.id, at: Date.now() })
    }
    watched.current = live?.id || null
  }, [live?.id, live?.status, jobs]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!doneFlash) return undefined
    const t = setTimeout(() => setDoneFlash(null), 9000)
    return () => clearTimeout(t)
  }, [doneFlash])
  const flash = doneFlash ? jobs.find((b) => b.id === doneFlash.id) : null

  return { s, jobs, live, next, done: done.length, total: jobs.length, left: pending.length, sum, doneSum, flash: !live && flash ? flash : null }
}

// Modo da ilha (o que ela mostra recolhida)
export function islandMode(L, role) {
  if (L.flash) return 'done'
  if (L.live) return L.live.status
  if (!L.total) return null
  if (role === 'client') return L.left ? 'next' : null
  return L.left ? 'next' : 'day-done'
}

// Tempo decorrido "mm:ss" (ou "h:mm:ss")
export function elapsedClock(fromIso, now = Date.now()) {
  if (!fromIso) return '00:00'
  const sec = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const x = sec % 60
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
}

export { washProgress, firstName }

// Número no ícone do app (iPhone com o app instalado, Android e computador).
// Equipe e parceiro: lavagens que faltam hoje. Cliente: sem número.
export function useAppBadge(count) {
  useEffect(() => {
    const nav = typeof navigator !== 'undefined' ? navigator : null
    if (!nav?.setAppBadge) return
    try {
      if (count > 0) nav.setAppBadge(count).catch(() => {})
      else nav.clearAppBadge?.().catch(() => {})
    } catch { /* sem suporte */ }
  }, [count])
}
