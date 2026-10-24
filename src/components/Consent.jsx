import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Cookie } from 'lucide-react'
import { useStore } from '../lib/store'
import { pixelAvailable, getConsent, setConsent, onConsentChange, pageView } from '../lib/pixel'
import { syncClarity } from '../lib/clarity'
import { Button, softSpring } from './ui'

// Telas públicas: site, agendamento e entrada. O painel da equipe e a área do parceiro nunca são medidos.
const isPublic = (path) => path === '/' || path.startsWith('/app/agendar') || path.startsWith('/app/entrar') || !path.startsWith('/app')

// Aviso de cookies (LGPD) + contagem de páginas do Meta Pixel + Microsoft Clarity.
// O pixel só é carregado depois do "Aceitar"; quem recusa navega normalmente, sem medição.
export default function Consent() {
  const { pathname } = useLocation()
  const consent = useSyncExternalStore(onConsentChange, getConsent, () => null)
  const role = useStore((s) => s.session?.role)
  const staff = role === 'admin' || role === 'partner'
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), 1600); return () => clearTimeout(t) }, []) // depois da abertura do app

  useEffect(() => { if (isPublic(pathname)) pageView(pathname) }, [pathname, consent, staff])
  useEffect(() => { syncClarity({ publicPage: isPublic(pathname), staff }) }, [pathname, consent, staff])

  const show = ready && pixelAvailable() && consent == null && !staff && isPublic(pathname)
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="consent" role="region" aria-label="Cookies" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16, transition: { duration: 0.16 } }} transition={softSpring}>
          <Cookie aria-hidden="true" />
          <p>Usamos cookies para medir nossos anúncios e entender como o site é usado, para melhorá-lo. Você pode aceitar ou recusar.</p>
          <div className="consent-actions">
            <Button size="sm" variant="ghost" onClick={() => setConsent('denied')}>Recusar</Button>
            <Button size="sm" onClick={() => setConsent('granted')}>Aceitar</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
