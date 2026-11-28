import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { BellRing, BellOff, Check, Send, Smartphone } from 'lucide-react'
import { useStore, pushSupport, enablePush, disablePush, pushActive, testPush, isStandalone } from '../lib/store'
import { Button, useToast, softSpring } from './ui'

// O que cada perfil recebe (aparece no convite para ativar)
export const PUSH_COPY = {
  client: {
    title: 'Receba os avisos da lavagem',
    text: 'Confirmação, lembrete 1 hora antes, "estamos a caminho", cada etapa da lavagem e "carro pronto" com foto, mesmo com o app fechado.',
    on: 'Você recebe no celular a confirmação, o lembrete e cada etapa da lavagem.',
  },
  admin: {
    title: 'Avisos da equipe neste aparelho',
    text: 'Cada novo agendamento chega na hora com o valor, o dia e o horário no título. Também chegam cancelamentos e avaliações.',
    on: 'Este aparelho recebe novos agendamentos (valor e dia), cancelamentos e avaliações.',
  },
  partner: {
    title: 'Avisos das suas lavagens',
    text: 'Saiba na hora quando uma lavagem for enviada para você, além de remarcações e lembrete 1 hora antes.',
    on: 'Este aparelho recebe lavagens novas para você, remarcações e lembretes.',
  },
}

// Situação dos avisos neste aparelho.
// Os avisos só são oferecidos com o app instalado (tela inicial ou área de trabalho):
// fora dele o estado é "install" e nenhum convite aparece.
//   checking | unsupported | demo | install | denied | off | on
export function usePush() {
  const toast = useToast()
  const role = useStore((s) => s.session?.role) || 'client'
  const [state, setState] = useState('checking')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    const sup = pushSupport()
    if (!sup.ok) { setState(sup.reason === 'ios-install' ? 'install' : sup.reason); return undefined }
    pushActive().then((on) => { if (alive) setState(on ? 'on' : !isStandalone() ? 'install' : sup.permission === 'denied' ? 'denied' : 'off') })
    return () => { alive = false }
  }, [role])
  const run = async (fn, okMsg, after) => {
    setBusy(true)
    try { await fn(); if (after) setState(after); toast(okMsg) } catch (e) {
      toast(e.message)
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') setState('denied')
    } finally { setBusy(false) }
  }
  return {
    state, busy, role, copy: PUSH_COPY[role] || PUSH_COPY.client,
    turnOn: () => run(enablePush, 'Avisos ativados. Enviamos um aviso de teste para este aparelho.', 'on'),
    turnOff: () => run(disablePush, 'Avisos desligados neste aparelho.', 'off'),
    test: () => run(testPush, 'Aviso de teste enviado. Deve chegar em alguns segundos.'),
  }
}

// Cartão dos avisos nas Configurações da equipe
export default function PushOptIn() {
  const { state, busy, copy, turnOn, test } = usePush()
  if (state === 'checking' || state === 'unsupported' || state === 'demo') return null
  return (
    <AnimatePresence mode="wait">
      <motion.div key={state} className={`push-card ${state}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={softSpring}>
        {state === 'on' ? (
          <><span className="pc-ico"><Check aria-hidden="true" /></span><div className="grow"><b>Avisos ligados</b><small>{copy.on}</small></div><Button size="sm" variant="ghost" icon={Send} loading={busy} onClick={test}>Enviar teste</Button></>
        ) : state === 'off' ? (
          <><span className="pc-ico"><BellRing aria-hidden="true" /></span><div className="grow"><b>{copy.title}</b><small>{copy.text}</small></div><Button size="sm" variant="aqua" loading={busy} onClick={turnOn}>Ativar avisos</Button></>
        ) : state === 'install' ? (
          <><span className="pc-ico"><Smartphone aria-hidden="true" /></span><div className="grow"><b>Instale o app para receber avisos</b><small>Adicione o app à tela inicial do celular ou à área de trabalho do computador e abra por lá. O convite para ligar os avisos aparece na primeira vez.</small></div></>
        ) : (
          <><span className="pc-ico"><BellOff aria-hidden="true" /></span><div className="grow"><b>Avisos bloqueados neste aparelho</b><small>Libere as notificações do app nas configurações do celular ou do computador. Depois volte aqui e ative.</small></div></>
        )}
      </motion.div>
    </AnimatePresence>
  )
}

// Linha de ajuste no Perfil (cliente) e em "Mais" (parceiro). Só existe com o app instalado.
export function PushSetting() {
  const { state, busy, turnOn, turnOff, test } = usePush()
  if (!['on', 'off', 'denied'].includes(state)) return null
  return (
    <div className="account-row">
      <div>
        <b>Avisos no celular</b>
        <small>{state === 'on' ? 'Ligados neste aparelho.' : state === 'off' ? 'Desligados neste aparelho.' : 'Bloqueados. Libere as notificações do app nas configurações do aparelho.'}</small>
      </div>
      {state === 'on' && (
        <div className="account-actions">
          <Button size="sm" variant="ghost" icon={Send} loading={busy} onClick={test}>Enviar teste</Button>
          <button type="button" className="link-btn" disabled={busy} onClick={turnOff}>Desligar</button>
        </div>
      )}
      {state === 'off' && <Button size="sm" variant="aqua" icon={BellRing} loading={busy} onClick={turnOn}>Ativar avisos</Button>}
    </div>
  )
}
