import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { CalendarCheck, MapPin, Wallet, Sparkles, ClipboardList, Bell, TrendingUp, X, Share, SquarePlus, Smartphone, BellRing, Download, Check, MoreVertical } from 'lucide-react'
import { Button, Logo, spring, softSpring, useToast } from './ui'
import { BRAND } from '../config'
import { useStore, isIOS, isStandalone, pushSupport, enablePush } from '../lib/store'
import { canInstall, promptInstall, useInstall } from '../lib/install'

const SLIDES = {
  client: [
    {
      icon: Sparkles,
      title: `Bem-vindo(a) ao ${BRAND.name}`,
      text: 'Lavagem completa do seu carro onde ele estiver, sem sair de casa. É só ter uma torneira e uma tomada perto do carro.',
    },
    {
      icon: CalendarCheck,
      title: 'Agende em poucos toques',
      text: 'Diga o tipo do carro (hatch, sedã, SUV ou grande porte), o endereço e o melhor horário. Você já vê o preço final antes de confirmar, sem surpresas.',
    },
    {
      icon: MapPin,
      title: 'Acompanhe em tempo real',
      text: 'Veja cada etapa da lavagem enquanto ela acontece e receba a foto de antes e depois. Fica tudo guardado no seu histórico.',
    },
    {
      icon: Wallet,
      title: 'Pague só quando o carro estiver pronto',
      text: 'Pix, cartão ou dinheiro, direto com a equipe na entrega. Sem cobrança antecipada.',
    },
  ],
  partner: [
    {
      icon: Sparkles,
      title: 'Bem-vindo(a), parceiro(a)!',
      text: `Aqui você organiza sua rotina de lavagens do ${BRAND.name} e acompanha seus ganhos, tudo em um só lugar.`,
    },
    {
      icon: ClipboardList,
      title: 'Veja sua agenda do dia',
      text: 'Endereços, horários e detalhes de cada carro agendado — tudo organizado por ordem de chegada.',
    },
    {
      icon: Bell,
      title: 'Modo rua: um cliente de cada vez',
      text: 'Rota no mapa, "cheguei", foto de antes e depois, cronômetro e cobrança com Pix na tela. O cliente acompanha cada etapa no celular.',
    },
    {
      icon: TrendingUp,
      title: 'Acompanhe seus repasses',
      text: 'Saiba quanto já ganhou em cada lavagem e o que ainda falta receber, sem precisar perguntar.',
    },
  ],
}

// Último passo: instalar o app na tela inicial. O convite para ligar os avisos só aparece
// com o app instalado (PushPrompt), que é onde eles funcionam.
function InstallStep({ role }) {
  useInstall()
  const toast = useToast()
  const code = useStore((s) => (role === 'client' ? s.bookings.filter((b) => b.clientId === s.session?.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]?.code : null))
  const [busy, setBusy] = useState(false)
  const [pushOn, setPushOn] = useState(false)
  const sup = pushSupport()
  const turnOn = async () => {
    setBusy(true)
    try { await enablePush(); setPushOn(true) } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const ios = isIOS()
  const standalone = isStandalone()
  const pushBtn = sup.ok && sup.permission !== 'denied' && (
    pushOn ? <span className="onb-ok"><Check aria-hidden="true" />Avisos ativados</span>
      : <Button variant="ghost" icon={BellRing} loading={busy} onClick={turnOn}>Ativar avisos agora</Button>
  )
  if (standalone) {
    return (
      <div className="onb-slide">
        <div className="onb-ico"><BellRing aria-hidden="true" /></div>
        <h2>Ative os avisos</h2>
        <p>{role === 'partner' ? 'Saiba na hora quando chegar lavagem nova para você e receba o lembrete 1 hora antes.' : 'Receba a confirmação, o lembrete 1 hora antes, cada etapa da lavagem e o aviso de "carro pronto", mesmo com o app fechado.'}</p>
        {pushBtn}
      </div>
    )
  }
  if (ios) {
    return (
      <div className="onb-slide onb-install">
        <div className="onb-ico"><Smartphone aria-hidden="true" /></div>
        <h2>Coloque o {BRAND.name} na tela inicial</h2>
        <p>No iPhone, os avisos só chegam com o app instalado. Leva 10 segundos:</p>
        <ol className="onb-steps">
          <li><span className="n">1</span><span>No <b>Safari</b>, toque em <span className="kbd"><Share aria-hidden="true" />Compartilhar</span> na barra de baixo.</span></li>
          <li><span className="n">2</span><span>Role e toque em <span className="kbd"><SquarePlus aria-hidden="true" />Adicionar à Tela de Início</span> e depois em <b>Adicionar</b>.</span></li>
          <li><span className="n">3</span><span>Abra o <b>{BRAND.name}</b> pelo ícone novo{role === 'client' ? <> e entre com seu WhatsApp{code ? <> e o código <b className="num">{code}</b></> : ' e o código da lavagem'}</> : ' e entre com seu WhatsApp e PIN'}.</span></li>
          <li><span className="n">4</span><span>Toque em <b>Ativar avisos</b>. Pronto!</span></li>
        </ol>
      </div>
    )
  }
  return (
    <div className="onb-slide onb-install">
      <div className="onb-ico"><Download aria-hidden="true" /></div>
      <h2>Instale o app para receber os avisos</h2>
      <p>Com o {BRAND.name} instalado, ele abre direto pelo ícone, como um app. Na primeira vez que abrir por lá, você liga os avisos com um toque.</p>
      <div className="onb-install-actions">
        {canInstall()
          ? <Button variant="aqua" icon={Download} onClick={() => promptInstall()}>Instalar app</Button>
          : <p className="onb-hint"><MoreVertical aria-hidden="true" /><span>Abra o menu <b>⋮</b> do navegador e toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</span></p>}
      </div>
    </div>
  )
}

export default function Onboarding({ open, role = 'client', onClose }) {
  const base = SLIDES[role] || SLIDES.client
  const slides = [...base, { install: true }]
  const [i, setI] = useState(0)
  const last = i === slides.length - 1
  const S = slides[i]

  if (!open) return null

  const next = () => (last ? onClose() : setI((v) => v + 1))

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="onb-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <motion.div className="onb-card glass strong" initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.98 }} transition={softSpring}>
            <button type="button" className="onb-skip" onClick={onClose} aria-label="Pular apresentação"><X aria-hidden="true" /></button>

            <div className="onb-brand"><Logo tile size={30} /><span>{BRAND.name}</span></div>

            <div className="onb-body">
              <AnimatePresence mode="wait">
                <motion.div key={i} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24, transition: { duration: 0.15 } }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                  {S.install ? <InstallStep role={role} /> : (
                    <div className="onb-slide">
                      <motion.div className="onb-ico" initial={{ scale: 0.6, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.05 }}>
                        <S.icon aria-hidden="true" />
                      </motion.div>
                      <h2>{S.title}</h2>
                      <p>{S.text}</p>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="onb-dots" role="tablist" aria-label="Etapas da apresentação">
              {slides.map((_, k) => (
                <button key={k} type="button" role="tab" aria-selected={k === i} className={`onb-dot ${k === i ? 'on' : ''}`} onClick={() => setI(k)}>
                  {k === i && <motion.span layoutId="onb-dot-lens" className="onb-dot-lens" transition={spring} />}
                </button>
              ))}
            </div>

            <div className="onb-actions">
              {i > 0 && <Button variant="ghost" onClick={() => setI((v) => v - 1)}>Voltar</Button>}
              <Button variant="aqua" block={i === 0} arrow={!last} onClick={next}>{last ? 'Começar a usar' : 'Continuar'}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
