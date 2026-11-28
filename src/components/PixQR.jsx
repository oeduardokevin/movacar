import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

// QR Code em SVG (nítido em qualquer tela e fácil de ler pela câmera do banco)
export default function PixQR({ value, size = 232, label = 'QR Code Pix' }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(value)
    qr.make()
    const count = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c},${r}h1v1h-1z`
    }
    return { path: d, n: count }
  }, [value])
  const q = 3 // margem de silêncio (módulos)
  return (
    <svg className="pix-qr" width={size} height={size} viewBox={`${-q} ${-q} ${n + q * 2} ${n + q * 2}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-q} y={-q} width={n + q * 2} height={n + q * 2} fill="#fff" />
      <path d={path} fill="#0b1417" />
    </svg>
  )
}
