// =====================================================================
//  Gera o HTML pronto das páginas públicas no build (usado por scripts/prerender.mjs).
//  Não vai para o navegador: o navegador continua usando src/main.jsx.
// =====================================================================
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { HashRouter } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { ToastProvider } from './components/ui'
import { ContextMenuProvider } from './components/ContextMenu'
import HomePage from './site/Home'
import SeoPage from './site/SeoPage'
import Partnership from './site/Partnership'
import { DEFAULT_SETTINGS, SIZES } from './config'

export { SEO_PAGES, homeFaq, homeFaqShort, pageFaq, hoursText, PHONE_INTL, SITE, CITY_PAGES, SERVICE_PAGES } from './site/content'
export { BRAND, SIZES, SERVICE, DEFAULT_SETTINGS } from './config'

// Mesmas configurações que o site usa antes de falar com o servidor
export const SETTINGS = { ...DEFAULT_SETTINGS, prices: Object.fromEntries(SIZES.map((s) => [s.id, s.price])) }

export function render(page) {
  return renderToString(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <ContextMenuProvider>
            <HashRouter>
              {page === 'parceria' ? <Partnership /> : page ? <SeoPage page={page} /> : <HomePage />}
            </HashRouter>
          </ContextMenuProvider>
        </ToastProvider>
      </MotionConfig>
    </StrictMode>
  )
}
