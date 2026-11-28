// =====================================================================
//  Sininho de avisos da equipe (painel). Hoje:
//   - Retornos: clientes que lavaram há 5+ dias e não têm nada marcado.
//     Tocar abre o WhatsApp com a mensagem pronta (só o primeiro nome).
//   - Planos aguardando pagamento há mais de 1 dia.
//  Também mostra um aviso do sistema (notificação do celular/computador)
//  quando aparece um retorno novo, se a pessoa já liberou as notificações.
// =====================================================================
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Bell, MessageCircle, Check, X, Repeat, CalendarPlus } from 'lucide-react'
import { useStore, markFollowUp, updateSubscription } from '../lib/store'
import { followUps, followUpMessage, firstName } from '../lib/followups'
import { waLink } from '../app/admin/shared'
import { dateShort, money } from '../lib/format'
import { Sheet, Avatar, Empty, spring } from './ui'
import '../app/client/plan.css'

const SEEN_KEY = 'movacar-retornos-avisados'

// Aberto/fechado compartilhado: os dois sininhos (menu lateral e barra do topo) abrem o MESMO modal.
// Antes cada um tinha o seu e, vindo do aviso do celular (?avisos=1), abriam os dois ao mesmo tempo.
let bellOpen = typeof location !== 'undefined' && /[?&]avisos=1/.test(location.hash)
const listeners = new Set()
const setBellOpen = (v) => { bellOpen = v; listeners.forEach((f) => f()) }
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f) }
const useBellOpen = () => useSyncExternalStore(subscribe, () => bellOpen, () => false)
// Fechar tira o ?avisos=1 do endereço (senão, ao recarregar, o modal abriria de novo)
const closeBell = () => {
  setBellOpen(false)
  if (/[?&]avisos=1/.test(location.hash)) history.replaceState(null, '', location.hash.replace(/([?&])avisos=1&?/, '$1').replace(/[?&]$/, ''))
}

export function useTeamAlerts() {
  const s = useStore()
  return useMemo(() => {
    const returns = followUps(s)
    const dayAgo = Date.now() - 864e5
    // planos sem pagamento: saem da lista quando a equipe chama no WhatsApp, marca como resolvido ou dispensa
    const pending = (s.subscriptions || []).filter((x) => x.status === 'aguardando_pagamento' && new Date(x.createdAt).getTime() < dayAgo && !x.alertDoneAt)
    return { returns, pending, count: returns.length + pending.length }
  }, [s.bookings, s.clients, s.subscriptions]) // eslint-disable-line
}

// Notificação do sistema para os retornos que ainda não foram avisados neste aparelho
function useSystemNotify(returns) {
  useEffect(() => {
    if (!returns.length || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    let seen = []
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') } catch { /* ignora */ }
    const fresh = returns.filter((r) => !seen.includes(r.id))
    if (!fresh.length) return
    const title = fresh.length === 1 ? `Hora de chamar ${firstName(fresh[0].client.name)}` : `${fresh.length} clientes para chamar de volta`
    const body = fresh.length === 1
      ? `Lavou ${fresh[0].car?.model ? `o ${fresh[0].car.model}` : 'o carro'} há ${fresh[0].since} dias. Toque para mandar a mensagem pronta.`
      : `${fresh.slice(0, 3).map((r) => firstName(r.client.name)).join(', ')}${fresh.length > 3 ? '…' : ''} lavaram há 5 dias ou mais. A mensagem já está pronta no painel.`
    navigator.serviceWorker?.getRegistration().then((reg) => {
      const opts = { body, tag: 'movacar-retornos', icon: './icon-192.png', data: { url: './#/app/painel?avisos=1' } }
      if (reg) reg.showNotification(title, opts)
      else new Notification(title, opts) // eslint-disable-line no-new
    }).catch(() => {})
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...fresh.map((r) => r.id)].slice(-300))) } catch { /* ignora */ }
  }, [returns.map((r) => r.id).join(',')]) // eslint-disable-line
}

// `sheet`: só um dos sininhos desenha o modal (ele vai para o <body>, então aparece mesmo com o menu escondido)
export default function NotifBell({ withLabel = false, className = '', sheet = false }) {
  const { returns, pending, count } = useTeamAlerts()
  const open = useBellOpen()
  const setOpen = setBellOpen
  // Tocar no aviso do celular com o app já aberto: o endereço muda para ?avisos=1 e o modal abre
  useEffect(() => {
    if (!sheet) return
    const onHash = () => { if (/[?&]avisos=1/.test(location.hash)) setBellOpen(true) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [sheet])
  const navigate = useNavigate()
  useSystemNotify(sheet ? returns : [])

  // Plano sem pagamento: some da lista em todos os aparelhos (o plano continua em Planos mensais)
  const doneSub = (x, how) => updateSubscription(x.id, { alertDoneAt: new Date().toISOString(), alertDone: how })
  const send = (r) => {
    window.open(waLink(r.client.phone, followUpMessage(r)), '_blank', 'noopener')
    markFollowUp(r.id, 'enviado')
  }
  return (
    <>
      <button type="button" className={`bell-btn ${withLabel ? 'sb-link' : ''} ${count ? 'has' : ''} ${className}`} onClick={() => setOpen(true)}
        aria-label={count ? `Avisos: ${count} novos` : 'Avisos'} title="Avisos">
        <i className="bell-ico">
          <motion.span key={count} initial={count ? { rotate: -18 } : false} animate={{ rotate: [-18, 14, -8, 4, 0] }} transition={{ duration: 0.7 }} style={{ display: 'inline-flex' }}>
            <Bell aria-hidden="true" />
          </motion.span>
          <AnimatePresence>
            {count > 0 && <motion.b className="bell-badge num" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}>{count > 9 ? '9+' : count}</motion.b>}
          </AnimatePresence>
        </i>
        {withLabel && <span>Avisos</span>}
      </button>

      {sheet && (
      <Sheet open={open} onClose={closeBell} title="Avisos">
        {!count && <Empty icon={Bell} title="Nada por agora" text="Quando um cliente completar 5 dias da lavagem, ele aparece aqui com a mensagem pronta para o WhatsApp." />}

        {returns.length > 0 && (
          <section className="nb-sec" aria-label="Clientes para chamar de volta">
            <h3 className="nb-h"><CalendarPlus aria-hidden="true" />Chamar de volta <small>{returns.length}</small></h3>
            <ul className="nb-list">
              <AnimatePresence initial={false}>
                {returns.map((r) => (
                  <motion.li key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }} transition={spring} className="nb-item">
                    <Avatar name={r.client.name} />
                    <div className="nb-txt">
                      <b>{r.client.name}</b>
                      <small>{r.car?.model || 'Carro'} · lavou em {dateShort(r.booking.date)} · <em>há {r.since} dias</em></small>
                      <p className="nb-preview"><span>“{followUpMessage(r).split('\n')[1]}”</span></p>
                    </div>
                    <div className="nb-actions">
                      <button type="button" className="nb-send" onClick={() => send(r)} aria-label={`Mandar mensagem para ${firstName(r.client.name)} no WhatsApp`}><MessageCircle aria-hidden="true" /><span>WhatsApp</span></button>
                      <button type="button" className="nb-skip" onClick={() => markFollowUp(r.id, 'dispensado')} aria-label="Dispensar este aviso" title="Dispensar"><X aria-hidden="true" /></button>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </section>
        )}

        {pending.length > 0 && (
          <section className="nb-sec" aria-label="Planos aguardando pagamento">
            <h3 className="nb-h"><Repeat aria-hidden="true" />Planos sem pagamento <small>{pending.length}</small><button type="button" className="nb-link" onClick={() => { closeBell(); navigate('/app/planos') }}>Ver planos</button></h3>
            <ul className="nb-list">
              {pending.map((x) => (
                <li key={x.id} className="nb-item">
                  <Avatar name={x.name} />
                  <div className="nb-txt">
                    <b>{x.name}</b>
                    <small>Plano {String(x.freqLabel || '').toLowerCase()} · {money(x.firstCharge ?? x.monthly)} · assinou em {dateShort(String(x.createdAt).slice(0, 10))}</small>
                  </div>
                  <div className="nb-actions">
                    <button type="button" className="nb-send" onClick={() => { window.open(waLink(x.phone, `Oi, ${firstName(x.name)}! Aqui é da Movacar. Vi que você começou a assinar o plano ${String(x.freqLabel || '').toLowerCase()}, mas o pagamento não foi concluído. Posso te ajudar a finalizar?`), '_blank', 'noopener'); doneSub(x, 'chamado') }}><MessageCircle aria-hidden="true" /><span>WhatsApp</span></button>
                    <button type="button" className="nb-skip" onClick={() => doneSub(x, 'resolvido')} aria-label={`Já resolvido: ${firstName(x.name)}`} title="Já resolvido"><Check aria-hidden="true" /></button>
                    <button type="button" className="nb-skip" onClick={() => doneSub(x, 'dispensado')} aria-label="Dispensar este aviso" title="Dispensar"><X aria-hidden="true" /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {count > 0 && <p className="nb-foot muted">Ao tocar em WhatsApp, a mensagem abre pronta e o aviso sai da lista em todos os aparelhos.</p>}
      </Sheet>
      )}
    </>
  )
}
