import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { BellRing, Check, X } from 'lucide-react'
import { useStore, isStandalone, pushSupport, pushActive, enablePush } from '../lib/store'
import { Button, Logo, useToast, softSpring } from './ui'
import { PUSH_COPY } from './PushOptIn'
import { BRAND } from '../config'

const KEY = 'movacar-push-ask'
const SAMPLE = {
  client: { t: 'Etapa 2 de 4: lavagem e secagem', b: 'Rodas e pneus prontos. Agora é shampoo, enxágue e secagem do seu carro.' },
  admin: { t: 'Nova lavagem: R$ 80,00 · qui 03/10 às 09:30', b: 'Letícia Santos · Strada · Venda Nova · paga com Pix' },
  partner: { t: 'Lavagem para você: amanhã às 09:30', b: 'Letícia · Strada · Venda Nova · cobrar R$ 80,00' },
}

// Convite para ligar os avisos. É o único lugar em que ele aparece, e só no app instalado
// (tela inicial do celular ou área de trabalho): é ali que os avisos funcionam.
// Mesma cara da apresentação inicial. Reaparece depois de 5 dias se a pessoa tocar em "Agora não".
export default function PushPrompt({ blocked = false }) {
  const toast = useToast()
  const role = useStore((s) => s.session?.role) || 'client'
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const mainBtn = useRef(null)
  useEffect(() => {
    if (blocked || !isStandalone()) return undefined
    const sup = pushSupport()
    if (!sup.ok || sup.permission === 'denied') return undefined
    let last = 0
    try { last = Number(localStorage.getItem(KEY) || 0) } catch { /* ignora */ }
    if (Date.now() - last < 5 * 864e5) return undefined
    let alive = true
    pushActive().then((on) => { if (alive && !on) setTimeout(() => alive && setOpen(true), 900) })
    return () => { alive = false }
  }, [blocked, role])
  const close = () => { setOpen(false); setDone(false) }
  const later = () => { try { localStorage.setItem(KEY, String(Date.now())) } catch { /* ignora */ } close() }
  const turnOn = async () => {
    setBusy(true)
    try { await enablePush(); setDone(true) } catch (e) { toast(e.message); later() } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!open) return undefined
    const t = setTimeout(() => mainBtn.current?.querySelector('button:last-of-type')?.focus(), 350)
    const onKey = (e) => { if (e.key === 'Escape') (done ? close() : later()) }
    document.addEventListener('keydown', onKey)
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey) }
  }, [open, done]) // eslint-disable-line
  const copy = PUSH_COPY[role] || PUSH_COPY.client
  const sample = SAMPLE[role] || SAMPLE.client
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="onb-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <motion.div className="onb-card glass strong" role="dialog" aria-modal="true" aria-labelledby="push-ask-title" initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.98 }} transition={softSpring}>
            <button type="button" className="onb-skip" onClick={done ? close : later} aria-label={done ? 'Fechar' : 'Agora não'}><X aria-hidden="true" /></button>
            <div className="onb-brand"><Logo tile size={30} /><span>{BRAND.name}</span></div>

            <div className="onb-body">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={done ? 'ok' : 'ask'} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24, transition: { duration: 0.15 } }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                  {done ? (
                    <div className="onb-slide">
                      <motion.div className="onb-ico ok" initial={{ scale: 0.6, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.05 }}><Check aria-hidden="true" /></motion.div>
                      <h2 id="push-ask-title">Avisos ligados</h2>
                      <p>Enviamos um aviso de teste para este aparelho. Ele deve chegar em alguns segundos.</p>
                    </div>
                  ) : (
                    <div className="onb-slide">
                      <div className="onb-ico"><BellRing aria-hidden="true" /></div>
                      <h2 id="push-ask-title">{copy.title}</h2>
                      <p>{copy.text}</p>
                      <div className="pa-sample" aria-label="Exemplo de aviso">
                        <img src="./icons/icon-192.png" alt="" />
                        <div><small>{BRAND.name} · agora</small><b>{sample.t}</b><span>{sample.b}</span></div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="onb-actions" ref={mainBtn}>
              {done
                ? <Button variant="aqua" block onClick={close}>Começar a usar</Button>
                : <><Button variant="ghost" onClick={later} disabled={busy}>Agora não</Button><Button variant="aqua" icon={BellRing} loading={busy} onClick={turnOn}>Ativar avisos</Button></>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
