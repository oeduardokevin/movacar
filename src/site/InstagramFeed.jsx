import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useInView } from 'motion/react'
import { ArrowUpRight } from 'lucide-react'
import { BRAND } from '../config'
import { getConsent, onConsentChange } from '../lib/pixel'
import { Logo } from '../components/ui'

// Ícone do Instagram (o lucide desta versão não traz marcas)
function IgGlyph(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

// =====================================================================
//  Instagram no site: as últimas postagens do @movacarbrasil, com o embed oficial.
//  As postagens ficam em BRAND.instagramPosts (config.js): é só colar o código da postagem
//  (o pedaço depois de /p/ ou /reel/ no link) para trocar ou acrescentar.
//
//  Privacidade (LGPD): o Instagram só é carregado se a pessoa aceitou os cookies
//  ou se tocar em "Mostrar as postagens". Antes disso, nada da Meta é baixado.
// =====================================================================
export default function InstagramFeed() {
  const posts = BRAND.instagramPosts || []
  const handle = BRAND.instagram
  const profile = `https://www.instagram.com/${handle}/`
  const consent = useSyncExternalStore(onConsentChange, getConsent, () => null)
  const [manual, setManual] = useState(false)
  const railRef = useRef(null)
  const inView = useInView(railRef, { once: true, margin: '300px 0px' })
  const load = inView && (manual || consent === 'granted')

  // O embed do Instagram avisa a altura do conteúdo por mensagem; ajustamos o iframe para não cortar.
  useEffect(() => {
    const onMsg = (e) => {
      if (!/(^|\.)instagram\.com$/.test(safeHost(e.origin))) return
      let d = e.data
      if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
      const h = d?.details?.height
      if (d?.type !== 'MEASURE' || !h) return
      const frames = railRef.current?.querySelectorAll('iframe') || []
      for (const f of frames) if (f.contentWindow === e.source) f.style.height = `${Math.min(Math.max(h, 360), 900)}px`
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  if (!handle || !posts.length) return null
  return (
    <section className="ig-band" id="instagram" aria-labelledby="ig-title">
      <div className="container">
        <div className="ig-head">
          <div className="ig-copy">
            <span className="eyebrow ig-eyebrow"><IgGlyph />@{handle}</span>
            <h2 id="ig-title">Acompanhe a gente no Instagram.</h2>
            <p>Bastidores, antes e depois de verdade e quem são as pessoas que vão cuidar do seu carro.</p>
          </div>
          <a className="ig-profile" href={profile} target="_blank" rel="noopener">
            <span className="ig-avatar"><Logo size={44} tile withText={false} /></span>
            <span className="ig-who"><b>{handle}</b><small>{BRAND.name} · Lavagem a domicílio</small></span>
            <span className="ig-follow">Seguir<ArrowUpRight aria-hidden="true" /></span>
          </a>
        </div>

        <div className="ig-rail-wrap">
          <ul className="ig-rail" ref={railRef} aria-label={`Postagens do Instagram @${handle}`}>
            {posts.map((code, k) => (
              <li key={code} className="ig-card">
                {load ? (
                  <iframe
                    src={`https://www.instagram.com/p/${code}/embed/`}
                    title={`Postagem ${k + 1} do Instagram @${handle}`}
                    loading="lazy"
                    scrolling="no"
                    allowTransparency
                    allow="encrypted-media; clipboard-write"
                  />
                ) : (
                  <a className="ig-ph" href={`https://www.instagram.com/p/${code}/`} target="_blank" rel="noopener" aria-label={`Ver a postagem ${k + 1} no Instagram`}>
                    <IgGlyph />
                    <span>Postagem {k + 1}</span>
                  </a>
                )}
              </li>
            ))}
            <li className="ig-card ig-more">
              <a href={profile} target="_blank" rel="noopener">
                <IgGlyph />
                <b>Ver tudo no Instagram</b>
                <span>@{handle}<ArrowUpRight aria-hidden="true" /></span>
              </a>
            </li>
          </ul>
          {!load && (
            <div className="ig-gate">
              <button type="button" className="ig-gate-btn" onClick={() => setManual(true)}>
                <IgGlyph />Mostrar as postagens aqui
              </button>
              <small>Ao mostrar, o Instagram carrega o conteúdo dele nesta página.</small>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function safeHost(origin) {
  try { return new URL(origin).hostname } catch { return '' }
}
