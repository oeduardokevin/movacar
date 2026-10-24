// =====================================================================
//  TELA DE ABERTURA DO APP
//  O desenho e o CSS ficam no index.html, para aparecer antes de o app carregar.
//  Aqui fica só a saída: quando a primeira tela está pronta, o fundo some e a logo
//  "viaja" até o lugar marcado com data-splash-target (o login tem um). Sem alvo, ela só some.
// =====================================================================
import { useEffect, useState } from 'react'

const MIN_VISIBLE = 720 // tempo para a logo terminar de se desenhar; menos que isso vira um piscar
const FONT_WAIT = 500   // espera curta pelas fontes, para o texto não "pular" ao aparecer
const FLY = 440
export const SPLASH_OUT = 'movacar:splash-out'

const root = () => document.documentElement
export const splashPending = () => typeof document !== 'undefined' && root().classList.contains('boot') && Boolean(document.getElementById('splash'))

let leaving = false
export function hideSplash() {
  const el = typeof document !== 'undefined' ? document.getElementById('splash') : null
  if (!el || leaving) return
  leaving = true
  const shownFor = Date.now() - (window.__bootAt || Date.now())
  const fonts = document.fonts?.ready ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, FONT_WAIT))]) : Promise.resolve()
  const hold = new Promise((r) => setTimeout(r, Math.max(0, MIN_VISIBLE - shownFor)))
  Promise.all([fonts, hold]).then(() => requestAnimationFrame(() => leave(el)))
}

function leave(el) {
  const mark = el.querySelector('.splash-mark')
  const target = document.querySelector('[data-splash-target]')
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const finish = () => {
    root().classList.remove('boot')
    el.remove()
  }
  window.dispatchEvent(new Event(SPLASH_OUT)) // a tela de trás pode começar a sua entrada
  const to = target?.getBoundingClientRect()
  if (!mark || !to || !to.width || reduce) {
    el.classList.add('is-out', 'is-fade')
    setTimeout(finish, reduce ? 120 : 300)
    return
  }
  const from = mark.getBoundingClientRect()
  const scale = to.width / from.width
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  el.classList.add('is-out')
  mark.style.transition = `transform ${FLY}ms cubic-bezier(0.22, 1, 0.36, 1)`
  mark.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`
  let done = false
  const end = () => { if (done) return; done = true; finish() }
  mark.addEventListener('transitionend', end, { once: true })
  setTimeout(end, FLY + 80)
}

// true quando não há tela de abertura na frente (ou quando ela começou a sair)
export function useSplashDone() {
  const [done, setDone] = useState(() => !splashPending())
  useEffect(() => {
    if (done) return undefined
    const on = () => setDone(true)
    window.addEventListener(SPLASH_OUT, on)
    if (!splashPending()) on()
    return () => window.removeEventListener(SPLASH_OUT, on)
  }, [done])
  return done
}
