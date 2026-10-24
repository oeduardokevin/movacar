import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import './styles/base.css'
import './styles/components.css'
import { ToastProvider } from './components/ui'
import { ContextMenuProvider } from './components/ContextMenu'
import './lib/install' // guarda o convite de instalação do app antes da tela abrir
import Landing from './site/Landing'
import SeoPage from './site/SeoPage'
import { pageBySlug } from './site/content'
import AppRoot from './app/AppRoot'
import { IS_APP_HOST, IS_SITE_HOST, APP_URL } from './lib/hosts'
import { hideSplash } from './lib/splash'
import { installKeyboardWatch } from './lib/keyboard'
import Consent from './components/Consent'

installKeyboardWatch()

// Páginas de serviço e de cidades (endereços próprios, ex.: /lavagem-de-carro-a-domicilio-bh). Na raiz, a página inicial.
const seoPage = IS_APP_HOST ? null : pageBySlug(location.pathname)
const Home = () => (seoPage ? <SeoPage page={seoPage} /> : <Landing />)

// Último filho da árvore: quando ele monta, a primeira tela já está desenhada e a abertura pode sair
function Boot() {
  useEffect(() => { hideSplash() }, [])
  return null
}

// No domínio do site, links antigos (#/app/...) levam para o domínio do app
function GoToApp() {
  const { pathname, search } = useLocation()
  window.location.replace(`${APP_URL}#${pathname}${search}`)
  return null
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <ContextMenuProvider>
        <HashRouter>
          {IS_APP_HOST ? (
            <Routes>
              <Route path="/app/*" element={<AppRoot />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
          ) : (
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/app/*" element={IS_SITE_HOST ? <GoToApp /> : <AppRoot />} />
              <Route path="*" element={<Home />} />
            </Routes>
          )}
          <Consent />
        </HashRouter>
        <Boot />
        </ContextMenuProvider>
      </ToastProvider>
    </MotionConfig>
  </StrictMode>
)

// App instalável (PWA): registra o service worker quando o site está publicado
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !location.hostname.includes('claude')) {
  window.addEventListener('load', () => navigator.serviceWorker.register(seoPage ? '/sw.js' : './sw.js').catch(() => {}))
}
