// =====================================================================
//  TECLADO DO CELULAR
//  Marca <html class="kb-open"> e a variável --kb (altura do teclado) enquanto o teclado
//  estiver aberto num campo. As telas usam isso para encolher o que é enfeite e manter
//  o campo e o botão à vista. Ao fechar, devolve a tela ao lugar (o iPhone às vezes a deixa "puxada").
// =====================================================================
const editable = (el) => Boolean(el) && (
  el.tagName === 'TEXTAREA' || el.isContentEditable ||
  (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|file|color|image)$/.test(el.type))
)

let installed = false
export function installKeyboardWatch() {
  if (installed || typeof window === 'undefined' || !window.visualViewport) return
  installed = true
  const vv = window.visualViewport
  const root = document.documentElement
  let base = window.innerHeight // altura da tela sem teclado (alguns Android encolhem o innerHeight junto)
  let width = window.innerWidth
  let open = false
  let raf = 0

  const settle = () => {
    // tela que não rola (login, por exemplo) e ficou deslocada: volta para o topo
    const fixedScreen = document.querySelector('.login') || root.scrollHeight <= window.innerHeight + 2
    if (fixedScreen && (window.scrollY > 0 || vv.offsetTop > 0)) window.scrollTo(0, 0)
  }
  const update = () => {
    raf = 0
    if (window.innerWidth !== width) { width = window.innerWidth; base = window.innerHeight } // girou o aparelho
    base = Math.max(base, window.innerHeight)
    const kb = Math.max(0, Math.round(base - vv.height))
    const isOpen = vv.scale < 1.05 && kb > 120 && editable(document.activeElement)
    root.style.setProperty('--kb', isOpen ? `${kb}px` : '0px')
    if (isOpen === open) return
    open = isOpen
    root.classList.toggle('kb-open', open)
    if (!open) setTimeout(settle, 60)
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(update) }
  vv.addEventListener('resize', queue)
  vv.addEventListener('scroll', queue)
  window.addEventListener('focusin', queue)
  window.addEventListener('focusout', () => setTimeout(queue, 120))
  update()
}
