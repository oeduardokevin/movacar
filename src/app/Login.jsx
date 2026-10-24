import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { CircleAlert, CalendarPlus, ArrowLeft } from 'lucide-react'
import { useStore, login, upsertClient, REMOTE, adminLogin, clientLogin, partnerLogin, isStandalone } from '../lib/store'
import { Logo, LiquidBackground, Segmented, Input, PasswordInput, Button, useToast, softSpring } from '../components/ui'
import { phoneMask, digits, PHONE_PLACEHOLDER } from '../lib/format'
import { siteHref } from '../lib/hosts'
import { useSplashDone } from '../lib/splash'
import LaunchScreen from '../components/LaunchScreen'

const TABS = [{ value: 'cliente', label: 'Cliente' }, { value: 'equipe', label: 'Equipe' }, { value: 'parceiro', label: 'Parceiro' }]
const COPY = {
  cliente: { title: 'Entre na sua conta', sub: 'Acompanhe suas lavagens e agende a próxima em segundos.' },
  equipe: { title: 'Painel da equipe', sub: 'Agenda, clientes, estoque e financeiro.' },
  parceiro: { title: 'Área do parceiro', sub: 'Veja e atualize as lavagens enviadas para você.' },
}
const EASE = [0.22, 1, 0.36, 1]

export default function Login() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(TABS.some((t) => t.value === params.get('perfil')) ? params.get('perfil') : 'cliente')
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  // Entrada pelo link do agendamento (#/app/entrar?codigo=MV…&tel=31…): entra sozinho e abre a lavagem
  const linkTel = digits(params.get('tel') || '').replace(/^55(?=\d{10,11}$)/, '')
  const linkCode = (params.get('codigo') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  const viaLink = linkTel.length >= 10 && linkCode.length >= 4
  const staff = s.session?.role === 'admin' || s.session?.role === 'partner'
  const [entering, setEntering] = useState(viaLink && !staff)
  const [phone, setPhone] = useState(viaLink ? phoneMask(linkTel) : '')
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErrState] = useState(null) // { field: 'phone' | 'code' | 'name' | 'pin' | 'form', msg }
  const [askName, setAskName] = useState(false)
  const [code, setCode] = useState(params.get('codigo') || '')
  const [busy, setBusy] = useState(false)
  const next = params.get('next')
  const ready = useSplashDone() // a entrada da tela espera a abertura do app sair da frente
  const refs = { phone: useRef(null), code: useRef(null), name: useRef(null), pin: useRef(null) }
  // Erro sempre junto do campo que precisa de correção, e o cursor já vai para ele
  const setErr = (msg, field = 'form') => {
    setErrState(msg ? { field, msg } : null)
    if (msg && refs[field]) requestAnimationFrame(() => refs[field].current?.focus())
  }
  const errOf = (field) => (err?.field === field ? err.msg : '')

  useEffect(() => {
    if (!viaLink || staff) return undefined // com a equipe logada o link só preenche os campos: não troca a sessão sozinho
    let alive = true
    const started = Date.now()
    ;(async () => {
      try {
        if (REMOTE) await clientLogin(linkTel, linkCode)
        else {
          const found = s.clients.find((c) => c.phone === linkTel && s.bookings.some((b) => b.clientId === c.id && String(b.code).toUpperCase() === linkCode))
          if (!found) { const e = new Error('x'); e.code = 'NAO_ENCONTRADO'; throw e }
          login({ role: 'client', id: found.id })
        }
        // a animação de abertura fica na tela por pelo menos 1 segundo, igual à de depois de agendar
        setTimeout(() => { if (alive) navigate(`/app/agendamentos?codigo=${linkCode}`, { replace: true }) }, Math.max(0, 1050 - (Date.now() - started)))
      } catch (e2) {
        if (!alive) return
        setEntering(false)
        setErr(e2.code === 'NAO_ENCONTRADO' ? 'Não achamos esse agendamento. Confira o WhatsApp e o código, ou peça um link novo à equipe.' : e2.message, REMOTE ? 'code' : 'form')
      }
    })()
    return () => { alive = false }
  }, []) // eslint-disable-line
  const clearErr = (field) => { if (err && (err.field === field || err.field === 'form')) setErrState(null) }

  // Modo online: cada login é conferido pelo servidor
  const submitRemote = async () => {
    const d = digits(phone)
    if (tab !== 'equipe' && d.length < 10) return setErr('Informe o WhatsApp com DDD.', 'phone')
    if (tab === 'cliente' && code.trim().length < 4) return setErr('Informe o código de um agendamento seu.', 'code')
    if (tab === 'equipe' && pin.length < 4) return setErr('Informe a senha da equipe.', 'pin')
    if (tab === 'parceiro' && pin.length < 4) return setErr('Informe seu PIN.', 'pin')
    setBusy(true)
    try {
      if (tab === 'cliente') { await clientLogin(d, code.trim()); toast('Bem-vindo de volta!'); navigate(next || '/app/inicio') }
      else if (tab === 'equipe') { await adminLogin(pin); navigate(next || '/app/painel') }
      else { await partnerLogin(d, pin); navigate('/app/parceiro') }
    } catch (e2) {
      if (e2.code === 'NAO_ENCONTRADO') setErr(tab === 'cliente' ? 'WhatsApp e código não conferem. O código está na confirmação do agendamento (ex.: MV1A2B).' : 'WhatsApp ou PIN não conferem. Fale com a equipe.', tab === 'cliente' ? 'code' : 'pin')
      else setErr(e2.message, tab === 'equipe' ? 'pin' : 'form')
    } finally { setBusy(false) }
  }

  const submit = (e) => {
    e.preventDefault()
    setErrState(null)
    if (busy) return undefined
    if (REMOTE) return submitRemote()
    if (tab === 'cliente') {
      const d = digits(phone)
      if (d.length < 10) return setErr('Informe seu WhatsApp com DDD.', 'phone')
      const found = s.clients.find((c) => c.phone === d)
      if (!found && !askName) { setAskName(true); return undefined }
      if (!found && name.trim().length < 2) return setErr('Como podemos te chamar?', 'name')
      const id = found ? found.id : upsertClient({ name: name.trim(), phone: d })
      login({ role: 'client', id })
      toast(found ? `Olá, ${found.name.split(' ')[0]}!` : 'Conta criada. Bem-vindo!')
      navigate(next || '/app/inicio')
    } else if (tab === 'equipe') {
      if (pin !== String(s.settings.adminPin)) return setErr('PIN incorreto.', 'pin')
      login({ role: 'admin', id: 'admin' })
      navigate(next || '/app/painel')
    } else {
      const p = s.partners.find((x) => x.phone === digits(phone))
      if (!p || String(p.pin) !== pin) return setErr('WhatsApp ou PIN não conferem. Fale com a equipe.', 'pin')
      if (!p.active) return setErr('Seu cadastro está pausado. Fale com a equipe.')
      login({ role: 'partner', id: p.id })
      navigate('/app/parceiro')
    }
    return undefined
  }

  const copy = COPY[tab]
  const changeTab = (v) => { setTab(v); setErrState(null); setAskName(false) }

  return (
    <div className={`login ${ready ? 'is-ready' : ''}`}>
      <LiquidBackground />
      <header className="login-hero">
        {/* a logo da tela de abertura "pousa" aqui */}
        <span className="login-mark" data-splash-target><Logo tile size={64} /></span>
        <motion.div className="login-head" initial={{ opacity: 0, y: 10 }} animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }} transition={{ duration: 0.42, ease: EASE, delay: 0.1 }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
              <h1>{copy.title}</h1>
              <p>{copy.sub}</p>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </header>

      <motion.main className="login-panel" initial={{ opacity: 0, y: 40 }} animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }} transition={softSpring}>
        <Segmented options={TABS} value={tab} onChange={changeTab} label="Tipo de acesso" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.form key={tab} onSubmit={submit} noValidate initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
            {/* ajuda o gerenciador de senhas do aparelho a guardar a senha da equipe */}
            {tab === 'equipe' && <input type="text" name="username" autoComplete="username" value="equipe-movacar" readOnly hidden />}
            {tab !== 'equipe' && (
              <Input ref={refs.phone} label="WhatsApp" name="tel" type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" placeholder={PHONE_PLACEHOLDER} value={phone} error={errOf('phone')}
                onChange={(e) => { setPhone(phoneMask(e.target.value)); setAskName(false); clearErr('phone') }} />
            )}
            {REMOTE && tab === 'cliente' && (
              <Input ref={refs.code} label="Código do agendamento" name="codigo" placeholder="MV1A2B" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={code} error={errOf('code')}
                hint="Está na confirmação do agendamento e na mensagem do WhatsApp."
                onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)); clearErr('code') }} />
            )}
            {!REMOTE && tab === 'cliente' && askName && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                <Input ref={refs.name} label="Primeira vez aqui? Qual o seu nome?" name="name" autoComplete="name" enterKeyHint="go" value={name} error={errOf('name')} onChange={(e) => { setName(e.target.value); clearErr('name') }} autoFocus />
              </motion.div>
            )}
            {tab !== 'cliente' && (
              <PasswordInput ref={refs.pin} label={tab === 'equipe' ? (REMOTE ? 'Senha da equipe' : 'PIN da equipe') : 'Seu PIN'} name="password" inputMode={tab === 'equipe' && REMOTE ? 'text' : 'numeric'} autoComplete="current-password" enterKeyHint="go"
                value={pin} error={errOf('pin')} onChange={(e) => { setPin(e.target.value); clearErr('pin') }} />
            )}
            {errOf('form') && <p className="login-alert" role="alert"><CircleAlert aria-hidden="true" />{errOf('form')}</p>}
            <Button type="submit" block arrow loading={busy} aria-busy={busy || undefined}>{!REMOTE && tab === 'cliente' && askName ? 'Criar minha conta' : 'Entrar'}</Button>
          </motion.form>
        </AnimatePresence>

        <div className="login-more">
          {tab === 'cliente' && (
            <div className="login-cta">
              <span>Ainda não agendou?</span>
              <Button variant="ghost" block icon={CalendarPlus} href="#/app/agendar">Agendar uma lavagem</Button>
            </div>
          )}
          {viaLink && staff && tab === 'cliente' && <p className="login-note">Este é o link de um cliente. Você está com a sessão da equipe aberta: tocar em Entrar troca para a conta dele neste aparelho.</p>}
          {REMOTE && tab === 'cliente' && <p className="login-note">{isStandalone() ? 'Primeira vez no app instalado? Entre com o WhatsApp e o código da lavagem.' : 'No aparelho em que você agendou, a conta já fica aberta.'}</p>}
          {!REMOTE && s.demo && (
            <div className="demo-box">
              Modo demonstração. {tab === 'cliente' && <>Teste com <b>(31) 99123-4501</b> ou crie sua conta.</>}
              {tab === 'equipe' && <>PIN inicial: <b>{s.settings.adminPin}</b>. Troque em Configurações.</>}
              {tab === 'parceiro' && <>Teste com <b>(31) 98111-0001</b> e PIN <b>1111</b>.</>}
            </div>
          )}
          {!isStandalone() && <a className="login-back" href={siteHref()}><ArrowLeft aria-hidden="true" />Voltar ao site</a>}
        </div>
      </motion.main>
      <AnimatePresence>{entering && <LaunchScreen label="Abrindo sua lavagem…" />}</AnimatePresence>
    </div>
  )
}
