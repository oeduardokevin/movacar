import { Check } from 'lucide-react'
import { STATUS, STATUS_FLOW } from '../lib/store'
import { washProgress } from '../lib/wash'

export function StatusTimeline({ booking }) {
  if (booking.status === 'cancelado') return <p className="muted">Este agendamento foi cancelado.</p>
  const idx = STATUS_FLOW.indexOf(booking.status)
  const at = (st) => booking.history?.slice().reverse().find((h) => h.status === st)?.at
  const fmt = (iso) => { if (!iso || iso.length < 12) return ''; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
  const labels = { agendado: 'Agendado', confirmado: 'Confirmado pela equipe', a_caminho: 'Equipe a caminho', chegou: 'Equipe chegou ao local', em_lavagem: 'Lavando seu carro', concluido: booking.photos?.depois ? 'Pronto! Foto de depois no app' : 'Carro pronto' }
  // enquanto lava, mostra em que etapa está (as etapas avançam pelo relógio)
  const stage = booking.status === 'em_lavagem' ? washProgress(booking)?.stage : null
  return (
    <ol className="timeline">
      {STATUS_FLOW.map((st, k) => (
        <li key={st} className={`${k <= idx ? 'done' : ''} ${k === idx ? 'current' : ''}`}>
          <span className="tl-dot">{k <= idx && <Check aria-hidden="true" />}</span>
          <b style={{ fontWeight: k === idx ? 700 : 550, color: k > idx ? 'var(--ink-3)' : undefined }}>{labels[st]}{st === 'em_lavagem' && stage ? `: ${stage.name.toLowerCase()}` : ''}</b>
          <small className="num">{k <= idx ? fmt(at(st)) : ''}</small>
        </li>
      ))}
    </ol>
  )
}

export function statusLabel(st) { return STATUS[st]?.label || st }
