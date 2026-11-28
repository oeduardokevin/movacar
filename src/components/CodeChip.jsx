import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Copy, Check, KeyRound } from 'lucide-react'
import { useStore } from '../lib/store'
import { useToast } from './ui'

// Copia o texto para a área de transferência (com plano B para navegadores antigos)
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* tenta o jeito antigo */ }
  try {
    const t = document.createElement('textarea')
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy'); t.remove(); return ok
  } catch { return false }
}

// Código da lavagem mais recente do cliente (serve para entrar no app em outro aparelho)
export function useMyCode() {
  return useStore((s) => {
    if (s.session?.role !== 'client') return null
    const mine = s.bookings.filter((b) => b.clientId === s.session.id && b.code)
    const open = mine.filter((b) => b.status !== 'cancelado').sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1))
    return (open[0] || mine[0])?.code || null
  })
}

// Selo com o código: um toque copia
export default function CodeChip({ code: given, variant = '' }) {
  const toast = useToast()
  const mine = useMyCode()
  const code = given || mine
  const [ok, setOk] = useState(false)
  if (!code) return null
  const copy = async () => {
    const done = await copyText(code)
    if (done) { setOk(true); setTimeout(() => setOk(false), 1600); toast(`Código ${code} copiado.`) } else toast(`Seu código é ${code}. Anote para entrar em outro aparelho.`)
  }
  return (
    <button type="button" className={`code-chip ${variant}`} onClick={copy} title="Tocar para copiar o código" aria-label={`Seu código ${code}. Tocar para copiar.`}>
      <KeyRound aria-hidden="true" className="cc-key" />
      <span className="cc-label">Código</span>
      <b className="num">{code}</b>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={ok ? 'ok' : 'copy'} className="cc-ico" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.15 }}>
          {ok ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}
