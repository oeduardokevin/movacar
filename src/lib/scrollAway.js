import { useEffect, useRef, useState } from 'react'
import { useScroll, useMotionValueEvent } from 'motion/react'

// Barra flutuante que recolhe ao rolar: devolve true quando a pessoa está rolando para baixo
// (a barra sai do caminho) e false quando rola para cima, volta ao topo ou troca de tela.
//  - Só reage depois de um trecho de rolagem na mesma direção, para não piscar com toques curtos.
//  - Ignora o "elástico" do iOS no topo e no fim da página e páginas que quase não rolam.
const DOWN_AFTER = 28 // px rolando para baixo até recolher
const UP_AFTER = 14   // px rolando para cima até voltar
const NEAR_TOP = 24   // perto do topo a barra fica sempre aberta
const MIN_SCROLL = 96 // página com menos rolagem que isso não recolhe

export function useScrollAway(resetKey) {
  const [away, setAway] = useState(false)
  const st = useRef({ last: 0, anchor: 0, down: false })
  const { scrollY } = useScroll()

  useMotionValueEvent(scrollY, 'change', (raw) => {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const y = Math.max(0, Math.min(raw, max))
    const s = st.current
    const d = y - s.last
    s.last = y
    if (Math.abs(d) < 0.5) return
    if (max < MIN_SCROLL || y < NEAR_TOP) { s.anchor = y; s.down = false; setAway(false); return }
    const down = d > 0
    if (down !== s.down) { s.down = down; s.anchor = y - d } // mudou de direção: recomeça a contar daqui
    const run = y - s.anchor
    if (down && run > DOWN_AFTER) setAway(true)
    else if (!down && run < -UP_AFTER) setAway(false)
  })

  // Trocou de tela: a página nova começa com a barra inteira
  useEffect(() => {
    st.current = { last: window.scrollY, anchor: window.scrollY, down: false }
    setAway(false)
  }, [resetKey])

  return [away, setAway]
}
