// Tela de passagem com a logo se desenhando: a mesma da abertura do app (o CSS .splash fica no index.html).
// Use dentro de <AnimatePresence> enquanto o app troca de área, por exemplo depois de agendar.
import { motion } from 'motion/react'
import { SYMBOL_M, SYMBOL_DROP } from './brand'

export default function LaunchScreen({ label = 'Abrindo…' }) {
  return (
    <motion.div className="splash" role="status" aria-live="polite" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
      <div className="splash-stack">
        <div className="splash-mark">
          <span className="splash-ring" />
          <svg className="splash-logo" viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="15" fill="#0b1b24" />
            <g transform="translate(8.32 7.21) scale(.74)">
              <path className="splash-m" pathLength="1" d={SYMBOL_M} fill="none" stroke="#fff" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
              <path className="splash-drop" d={SYMBOL_DROP} fill="#2bd0e3" />
            </g>
          </svg>
        </div>
        <p className="splash-label">{label}</p>
      </div>
    </motion.div>
  )
}
