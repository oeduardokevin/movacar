// =====================================================================
//  Material impresso de um parceiro de indicação (oficina, concessionária)
//  - Página 1: display de balcão (A4; na gráfica sai igual em A5, mesma proporção)
//  - Página 2: 10 cartões 9 × 5 cm com linhas de corte
//  O QR Code leva para movacar.com.br/?parceiro=CODIGO, então cada parceiro tem o seu.
//  Abre por cima do app; "Imprimir" usa a impressão do navegador (dá para salvar em PDF).
// =====================================================================
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Printer, X, MessageCircle, Globe, Check } from 'lucide-react'
import { BRAND, SIZES } from '../../config'
import { money0, phoneMask } from '../../lib/format'
import { promoInfo } from '../../lib/promo'
import { referrerLink } from '../../lib/referrals'
import { Button, Logo } from '../../components/ui'
import PixQR from '../../components/PixQR'

// Menor preço da 1ª lavagem (com a promoção de boas-vindas, se estiver ligada)
export function firstWashFrom(settings) {
  const promo = promoInfo(settings)
  return Math.min(...SIZES.map((z) => {
    const list = settings.prices?.[z.id] ?? z.price
    return promo ? Math.min(promo.prices?.[z.id] ?? promo.price, list) : list
  }))
}

const SITE = 'movacar.com.br'
const WHATS = phoneMask(BRAND.whatsapp.replace(/^55/, ''))

export function KitPages({ r, settings }) {
  const link = referrerLink(r.code)
  const from = firstWashFrom(settings)
  return (
    <>
      <section className="pk-page pk-display" aria-label="Display de balcão">
        <div className="pk-d-top">
          <Logo size={44} />
          <span className="pk-d-partner">Parceiro<b>{r.name}</b></span>
        </div>
        <h1 className="pk-d-h">Seu carro limpo, <em>sem sair de casa.</em></h1>
        <p className="pk-d-sub">Lavagem completa por fora e por dentro, na sua casa ou no trabalho. Em BH e região.</p>
        <div className="pk-d-qr">
          <span className="pk-d-qr-k">Aponte a câmera do celular</span>
          <PixQR value={link} size={360} label={`QR Code de agendamento: ${link}`} />
          <span className="pk-d-qr-s">e agende em 2 minutos</span>
        </div>
        <ul className="pk-d-list">
          <li><Check aria-hidden="true" />1ª lavagem a partir de <b>{money0(from)}</b></li>
          <li><Check aria-hidden="true" />Você só paga no final</li>
          <li><Check aria-hidden="true" />Pix, cartão ou dinheiro</li>
        </ul>
        <div className="pk-d-foot">
          <span><MessageCircle aria-hidden="true" />{WHATS}</span>
          <span><Globe aria-hidden="true" />{SITE}</span>
          <span className="pk-d-code">Código <b>{r.code}</b></span>
        </div>
      </section>

      <section className="pk-page pk-cards" aria-label="Cartões para entregar ao cliente">
        <div className="pk-grid">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="pk-card">
              <div className="pk-c-txt">
                <Logo size={22} />
                <b className="pk-c-h">Lavagem completa a domicílio</b>
                <span className="pk-c-s">BH e região · você só paga no final</span>
                <span className="pk-c-deal">1ª lavagem a partir de {money0(from)}</span>
                <span className="pk-c-by">Indicação: {r.name}</span>
              </div>
              <div className="pk-c-qr">
                <PixQR value={link} size={140} label="QR Code de agendamento" />
                <span>{WHATS}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="pk-cut">Corte nas linhas pontilhadas · cartões de 9 × 5 cm · código {r.code}</p>
      </section>
    </>
  )
}

export default function PrintKit({ r, settings, onClose }) {
  useEffect(() => {
    document.body.classList.add('pk-open')
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.classList.remove('pk-open'); window.removeEventListener('keydown', onKey) }
  }, [onClose])
  if (!r) return null
  return createPortal(
    <div className="pk-root" role="dialog" aria-modal="true" aria-label={`Material impresso · ${r.name}`}>
      <div className="pk-bar">
        <div className="pk-bar-txt"><b>Material de {r.name}</b><small>Display de balcão (A4 ou A5) e 10 cartões por folha. O QR Code é só deste parceiro.</small></div>
        <Button icon={Printer} onClick={() => window.print()}>Imprimir ou salvar PDF</Button>
        <Button variant="ghost" icon={X} onClick={onClose} aria-label="Fechar">Fechar</Button>
      </div>
      <div className="pk-pages"><KitPages r={r} settings={settings} /></div>
    </div>,
    document.body,
  )
}
