import { useEffect, useRef, useState } from 'react'
import { Routes, Route, Navigate, NavLink, useLocation, useNavigate, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  LayoutDashboard, CalendarDays, Users, Wallet, Handshake, Settings, LogOut, Home, CalendarCheck, User, Plus, Repeat, Sun, Moon, Globe, MoreHorizontal, Car, Cloud, CloudOff, RefreshCw, Route as RouteIcon, Receipt, ChartColumn, Boxes, PanelLeftClose, PanelLeftOpen, Store,
} from 'lucide-react'
import { useStore, logout, REMOTE, syncNow, isStandalone } from '../lib/store'
import { Logo, Sheet, spring, Avatar, ThemeToggle } from '../components/ui'
import Onboarding from '../components/Onboarding'
import PushPrompt from '../components/PushPrompt'
import { PushSetting } from '../components/PushOptIn'
import CodeChip from '../components/CodeChip'
import NotifBell from '../components/NotifBell'
import LiveIsland from '../components/LiveIsland'
import { useLive, islandMode, useAppBadge } from '../lib/live'
import PriceCalc, { PriceCalcButton } from '../components/PriceCalc'
import { useTheme } from '../lib/theme'
import { BRAND } from '../config'
import './app.css'
import Login from './Login'
import Booking from './client/Booking'
import ClientHome from './client/ClientHome'
import ClientBookings from './client/ClientBookings'
import ClientProfile from './client/ClientProfile'
import Dashboard from './admin/Dashboard'
import Calendar from './admin/Calendar'
import Clients from './admin/Clients'
import ClientDetail from './admin/ClientDetail'
import Finance from './admin/Finance'
import Team from './admin/Team'
import SettingsPage from './admin/SettingsPage'
import PartnerHome from './partner/PartnerHome'
import StreetMode from './street/StreetMode'
import Expenses from './admin/Expenses'
import Reports from './admin/Reports'
import Stock from './stock/Stock'
import Plan from './client/Plan'
import Plans from './admin/Plans'
import Referrers from './admin/Referrers'
import { siteHref } from '../lib/hosts'
import { useScrollAway } from '../lib/scrollAway'

const NAV = {
  admin: [
    { to: '/app/painel', label: 'Painel', icon: LayoutDashboard },
    { to: '/app/rua', label: 'Modo rua', short: 'Rua', icon: RouteIcon },
    { to: '/app/agenda', label: 'Agenda', icon: CalendarDays },
    { to: '/app/clientes', label: 'Clientes', icon: Users },
    { to: '/app/planos', label: 'Planos mensais', short: 'Planos', icon: Repeat },
    { to: '/app/financeiro', label: 'Financeiro', icon: Wallet },
    { to: '/app/gastos', label: 'Gastos', icon: Receipt },
    { to: '/app/estoque', label: 'Estoque', icon: Boxes },
    { to: '/app/relatorios', label: 'Relatórios', icon: ChartColumn },
    { to: '/app/indicacoes', label: 'Indicações', icon: Store },
    { to: '/app/equipe', label: 'Parceiros', icon: Handshake },
    { to: '/app/config', label: 'Configurações', short: 'Ajustes', icon: Settings },
  ],
  client: [
    { to: '/app/inicio', label: 'Início', icon: Home },
    { to: '/app/agendamentos', label: 'Lavagens', icon: CalendarCheck },
    { to: '/app/agendar', label: 'Agendar', icon: Plus, fab: true },
    { to: '/app/perfil', label: 'Perfil', icon: User },
  ],
  partner: [
    { to: '/app/rua', label: 'Modo rua', icon: RouteIcon },
    { to: '/app/parceiro', label: 'Minhas lavagens', short: 'Lavagens', icon: Car },
    { to: '/app/estoque', label: 'Estoque', icon: Boxes },
  ],
}

// Estado da sincronização com o servidor (modo online)
function SyncBadge() {
  const sync = useStore((s) => s.sync)
  if (!REMOTE) return null
  const st = sync?.state || 'ok'
  const map = {
    ok: { icon: Cloud, text: 'Sincronizado', tone: 'good' },
    saving: { icon: RefreshCw, text: 'Salvando…', tone: 'info' },
    offline: { icon: CloudOff, text: 'Sem internet. Salvo no aparelho', tone: 'warn' },
    error: { icon: CloudOff, text: 'Falha ao sincronizar', tone: 'bad' },
  }[st] || { icon: Cloud, text: 'Sincronizado', tone: 'good' }
  return (
    <button type="button" className={`sync-badge ${map.tone}`} onClick={syncNow} title="Atualizar agora">
      <map.icon aria-hidden="true" className={st === 'saving' ? 'spin' : ''} /><span>{map.text}</span>
    </button>
  )
}

export function Shell({ role, children }) {
  const session = useStore((s) => s.session)
  const me = useStore((s) => (role === 'client' ? s.clients.find((c) => c.id === session?.id) : role === 'partner' ? s.partners.find((p) => p.id === session?.id) : null))
  const items = NAV[role]
  const loc = useLocation()
  const navigate = useNavigate()
  const { dark, toggle } = useTheme()
  const [more, setMore] = useState(false)
  // Barra do celular: no máximo 4 destinos + "Mais". O "+" do cliente é uma ação, não uma aba:
  // fica num botão próprio ao lado da barra, para as abas ficarem iguais e nada se sobrepor.
  const moreTab = { to: '#mais', label: 'Mais', icon: MoreHorizontal, more: true }
  const fab = items.find((it) => it.fab)
  const tabs = role === 'admin' ? [...items.slice(0, 4), moreTab] : role === 'partner' ? [...items, moreTab] : items.filter((it) => !it.fab)
  const doLogout = () => { logout(); navigate('/app/entrar') }
  // Onde a pessoa está: a aba da barra ou, se a tela mora em "Mais", a aba "Mais"
  const here = items.find((it) => !it.fab && (loc.pathname === it.to || loc.pathname.startsWith(it.to + '/')))
  const inMore = Boolean(here) && !tabs.some((t) => t.to === here.to)
  const activeIdx = tabs.findIndex((t) => (t.more ? inMore : here && t.to === here.to))
  // Barra do celular recolhe ao rolar para baixo (fica só a aba atual) e volta ao rolar para cima
  const [away, setAway] = useScrollAway(loc.pathname)
  const mini = away && activeIdx >= 0 && !more
  const tapWasMini = useRef(false)
  // Barra lateral recolhida (só os ícones). A escolha fica guardada neste aparelho.
  const [slim, setSlim] = useState(() => { try { return localStorage.getItem('movacar-sidebar') === 'slim' } catch { return false } })
  const toggleSlim = () => setSlim((v) => { try { localStorage.setItem('movacar-sidebar', v ? 'full' : 'slim') } catch { /* noop */ } return !v })
  const onbKey = `movacar-onboarding-${role}`
  const [onb, setOnb] = useState(false)
  useEffect(() => {
    if ((role !== 'client' && role !== 'partner') || localStorage.getItem(onbKey)) return
    // Chegou pelo link do agendamento: vai direto para a lavagem; a apresentação fica para a próxima visita
    if (new URLSearchParams(loc.search).get('codigo')) return
    // No app instalado a apresentação já foi vista no navegador: vai direto ao convite de avisos
    if (isStandalone()) { try { localStorage.setItem(onbKey, '1') } catch { /* noop */ } return }
    setOnb(true)
  }, []) // eslint-disable-line
  const closeOnb = () => { try { localStorage.setItem(onbKey, '1') } catch { /* noop */ } setOnb(false) }
  // Ilha ao vivo (lavagem em andamento, a caminho, ✓ concluída, placar do dia) e o número no ícone do app
  const live = useLive(role)
  const island = Boolean(islandMode(live, role))
  useAppBadge(role === 'client' ? 0 : live.left)
  return (
    <div className={`shell role-${role} ${slim ? 'sb-slim' : ''} ${island ? 'has-island' : ''}`}>
      <aside className="sidebar glass strong" aria-label="Menu">
        <button type="button" className="sb-toggle" onClick={toggleSlim} aria-expanded={!slim} aria-label={slim ? 'Abrir o menu' : 'Fechar o menu'} title={slim ? 'Abrir o menu' : 'Fechar o menu'}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={slim ? 'open' : 'close'} initial={{ opacity: 0, scale: 0.6, rotate: slim ? -40 : 40 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.6 }} transition={spring}>
              {slim ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
            </motion.span>
          </AnimatePresence>
        </button>
        <a href={siteHref()} className="sb-logo" aria-label="Voltar ao site"><Logo size={22} /></a>
        <span className="sb-role">{role === 'admin' ? 'Painel da equipe' : role === 'partner' ? 'Área do parceiro' : 'Minha conta'}</span>
        <nav className="sb-nav">
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} className="sb-link" title={slim ? it.label : undefined}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="sb-lens" className="sb-lens" transition={spring} />}
                  <it.icon aria-hidden="true" /><span>{it.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sb-foot">
          {role === 'admin' && <PriceCalcButton withLabel />}
          <SyncBadge />
          {/* Equipe: avisos e tema ficam no topo do Painel (computador) e na barra do topo (celular) */}
          {role !== 'admin' && <ThemeToggle withLabel />}
          <button type="button" className="sb-link danger" onClick={doLogout} title={slim ? 'Sair' : undefined}><LogOut aria-hidden="true" /><span>Sair</span></button>
          {me && <div className="sb-me"><Avatar name={me.name} /><div className="grow"><b className="truncate">{me.name}</b><small className="muted">{role === 'partner' ? 'Parceiro' : 'Cliente'}</small></div></div>}
          {role === 'client' && <CodeChip variant="block" />}
        </div>
      </aside>

      {/* Celular: logo à esquerda, ilha ao vivo no centro, avisos (ou o código do cliente) à direita */}
      <header className={`topbar glass strong ${island ? 'tb-island' : ''}`}>
        <a href={siteHref()} className="tb-brand" aria-label={`${BRAND.name}: voltar ao site`}>
          {role === 'client' && !island ? <Logo size={19} /> : <Logo size={22} withText={false} />}
        </a>
        {island ? <LiveIsland role={role} L={live} place="bar" />
          : role === 'client' ? <span className="tb-space" /> : <span className="tb-title">{role === 'admin' ? 'Painel da equipe' : 'Área do parceiro'}</span>}
        <div className="tb-end">
          {role === 'client' && <CodeChip variant="compact" />}
          {role === 'admin' && <NotifBell className="tb-bell" sheet />}
        </div>
      </header>
      {role === 'admin' && <PriceCalc />}
      {island && <LiveIsland role={role} L={live} place="desk" />}

      <main className="main" id="conteudo">
        {/* Tela nova começa do topo (antes ela abria na altura em que a anterior estava rolada) */}
        <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo(0, 0)}>
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className={`dock ${mini ? 'mini' : ''} ${fab ? 'has-fab' : ''}`} aria-label="Navegação" style={{ '--n': tabs.length, '--i': Math.max(0, activeIdx) }}>
        {/* Recolhida, a barra mostra só a aba atual; o toque nela (ou o foco do teclado) abre a barra de novo, sem navegar. */}
        <div className="tabbar glass strong"
          onPointerDownCapture={() => { tapWasMini.current = mini }}
          onClickCapture={(e) => { if (!tapWasMini.current) return; tapWasMini.current = false; e.preventDefault(); e.stopPropagation(); setAway(false) }}
          onFocusCapture={() => { if (mini) setAway(false) }}>
          <div className="tab-track">
            {tabs.map((it, k) => it.more ? (
              <button key="more" type="button" className={`tab tab-more ${inMore ? 'has-alt' : ''} ${k === activeIdx ? 'is-here' : ''} ${more || inMore ? 'active' : ''}`} onClick={() => setMore(true)} aria-haspopup="dialog" inert={mini && k !== activeIdx}
                aria-label={inMore ? `Mais opções. Você está em ${here.label}` : undefined}>
                {inMore && <motion.span layoutId="tab-lens" className="tab-lens" transition={spring} />}
                <span className="tab-face"><it.icon aria-hidden="true" /><span>{it.label}</span></span>
                {/* Tela que mora em "Mais": recolhida, a aba mostra o nome dela */}
                {inMore && <span className="tab-face alt" aria-hidden="true"><here.icon aria-hidden="true" /><span>{here.short || here.label}</span></span>}
              </button>
            ) : (
              <NavLink key={it.to} to={it.to} className={`tab ${k === activeIdx ? 'is-here' : ''}`} inert={mini && k !== activeIdx}>
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="tab-lens" className="tab-lens" transition={spring} />}
                    <it.icon aria-hidden="true" />
                    <span>{it.short || it.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
        {fab && (
          <motion.div className="dock-fab-wrap" whileTap={{ scale: 0.92 }} transition={spring}>
            <Link to={fab.to} className="dock-fab" aria-label="Agendar uma lavagem" title="Agendar uma lavagem"><fab.icon aria-hidden="true" /></Link>
          </motion.div>
        )}
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Mais opções">
        <div className="more-list">
          {role === 'partner' && <PushSetting />}
          {items.slice(4).map((it) => <NavLink key={it.to} to={it.to} className="more-link" onClick={() => setMore(false)}><it.icon aria-hidden="true" />{it.label}</NavLink>)}
          <a href={siteHref()} className="more-link"><Globe aria-hidden="true" />Ver o site</a>
          <button type="button" className="more-link" onClick={(e) => { toggle(e); setMore(false) }}>{dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}{dark ? 'Tema claro' : 'Tema escuro'}</button>
          <button type="button" className="more-link danger" onClick={doLogout}><LogOut aria-hidden="true" />Sair</button>
        </div>
      </Sheet>
      <Onboarding open={onb} role={role === 'admin' ? 'client' : role} onClose={closeOnb} />
      <PushPrompt blocked={onb} />
    </div>
  )
}

function Guard({ role, children }) {
  const session = useStore((s) => s.session)
  const exists = useStore((s) => !session || session.role === 'admin' || (session.role === 'client' ? s.clients.some((c) => c.id === session.id) : s.partners.some((p) => p.id === session.id)))
  if (!session || session.role !== role || !exists) return <Navigate to={`/app/entrar?perfil=${role === 'admin' ? 'equipe' : role === 'partner' ? 'parceiro' : 'cliente'}`} replace />
  return <Shell role={role}>{children}</Shell>
}

// Modo rua: equipe e parceiro
function StreetGuard() {
  const session = useStore((s) => s.session)
  const role = session?.role === 'partner' ? 'partner' : 'admin'
  return <Guard role={role}><StreetMode /></Guard>
}

// Estoque: equipe (da empresa) e parceiro (o dele)
function StockGuard() {
  const session = useStore((s) => s.session)
  const role = session?.role === 'partner' ? 'partner' : 'admin'
  return <Guard role={role}><Stock /></Guard>
}

function Home0() {
  const session = useStore((s) => s.session)
  // Volta do pagamento do plano (Mercado Pago): ?assinatura=ID
  const sub = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('assinatura') : null
  if (sub) return <Navigate to={`/app/plano?assinatura=${encodeURIComponent(sub)}`} replace />
  if (!session) return <Navigate to="/app/entrar" replace />
  return <Navigate to={session.role === 'admin' ? '/app/painel' : session.role === 'partner' ? '/app/parceiro' : '/app/inicio'} replace />
}

export default function AppRoot() {
  useEffect(() => { document.title = `${BRAND.name} · App` }, [])
  return (
    <div className="app">
      <Routes>
        <Route index element={<Home0 />} />
        <Route path="entrar" element={<Login />} />
        <Route path="agendar" element={<Booking />} />
        <Route path="plano" element={<Plan />} />
        <Route path="planos" element={<Guard role="admin"><Plans /></Guard>} />
        <Route path="inicio" element={<Guard role="client"><ClientHome /></Guard>} />
        <Route path="agendamentos" element={<Guard role="client"><ClientBookings /></Guard>} />
        <Route path="perfil" element={<Guard role="client"><ClientProfile /></Guard>} />
        <Route path="painel" element={<Guard role="admin"><Dashboard /></Guard>} />
        <Route path="agenda" element={<Guard role="admin"><Calendar /></Guard>} />
        <Route path="clientes" element={<Guard role="admin"><Clients /></Guard>} />
        <Route path="clientes/:id" element={<Guard role="admin"><ClientDetail /></Guard>} />
        <Route path="financeiro" element={<Guard role="admin"><Finance /></Guard>} />
        <Route path="equipe" element={<Guard role="admin"><Team /></Guard>} />
        <Route path="config" element={<Guard role="admin"><SettingsPage /></Guard>} />
        <Route path="parceiro" element={<Guard role="partner"><PartnerHome /></Guard>} />
        <Route path="rua" element={<StreetGuard />} />
        <Route path="gastos" element={<Guard role="admin"><Expenses /></Guard>} />
        <Route path="estoque" element={<StockGuard />} />
        <Route path="relatorios" element={<Guard role="admin"><Reports /></Guard>} />
        <Route path="indicacoes" element={<Guard role="admin"><Referrers /></Guard>} />
        <Route path="*" element={<Home0 />} />
      </Routes>
    </div>
  )
}
