// Tema claro/escuro com troca animada (círculo que se expande a partir do botão).
import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

const KEY = 'movacar-theme'
const listeners = new Set()

function saved() { try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : null } catch { return null } }
let theme = saved() || 'light' // padrão: claro (não segue o modo escuro do aparelho)

function apply(t) {
  const root = document.documentElement
  root.setAttribute('data-theme', t)
  root.style.colorScheme = t
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', t === 'dark' ? '#061117' : '#eef4f6')
}
apply(theme)

export function toggleTheme(ev) {
  const next = theme === 'dark' ? 'light' : 'dark'
  const commit = () => {
    theme = next
    apply(next)
    try { localStorage.setItem(KEY, next) } catch { /* ignora */ }
    flushSync(() => listeners.forEach((l) => l()))
  }
  const reduce = matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const root = document.documentElement
  if (!document.startViewTransition || reduce) {
    root.classList.add('theme-fade')
    commit()
    setTimeout(() => root.classList.remove('theme-fade'), 700)
    return
  }
  const r = ev?.currentTarget?.getBoundingClientRect?.()
  const x = r ? r.left + r.width / 2 : innerWidth / 2
  const y = r ? r.top + r.height / 2 : 0
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const vt = document.startViewTransition(commit)
  vt.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
    )
  }).catch(() => {})
}

export function useTheme() {
  const t = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => theme, () => theme)
  return { theme: t, dark: t === 'dark', toggle: toggleTheme }
}
