import { useId, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { lookupCEP } from '../lib/geo'
import { cepMask } from '../lib/format'

// CEP do painel: ao completar os 8 números, busca rua, bairro e cidade e entrega em onFound.
// `value` é o texto com máscara ("31515-000") e `onChange` devolve o texto novo.
const only = (v) => String(v || '').replace(/\D/g, '')

export default function CepField({ value, onChange, onFound, label = 'CEP', hint = 'Digite o CEP e preenchemos rua, bairro e cidade.', autoFocus }) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [found, setFound] = useState(null) // { cep, text, out }
  const seq = useRef(0)

  const search = async (cep) => {
    const run = ++seq.current
    setBusy(true); setErr(''); setFound(null)
    try {
      const d = await lookupCEP(cep)
      if (run !== seq.current) return
      const place = [d.district, [d.city, d.uf].filter(Boolean).join('/')].filter(Boolean).join(', ')
      const out = Boolean(d.uf) && d.uf !== 'MG'
      const note = out ? 'CEP de fora de Minas Gerais. Confira os números.' : !d.street ? 'CEP geral da cidade: complete a rua e o bairro.' : ''
      setFound({ cep, out, text: [d.street, place, note].filter(Boolean).join(' · ') })
      onFound?.(d)
    } catch (e) {
      if (run === seq.current) setErr(e.message)
    } finally {
      if (run === seq.current) setBusy(false)
    }
  }
  const change = (e) => {
    const m = cepMask(e.target.value)
    if (m === value) return
    onChange(m); setErr('')
    if (only(m).length === 8) search(only(m))
    else { seq.current++; setBusy(false); setFound(null) }
  }

  // Só vale o resultado do CEP que está no campo (o valor pode ter sido trocado por fora, ao escolher outro cliente)
  const hit = found && found.cep === only(value) ? found : null
  const bad = Boolean(err) || Boolean(hit?.out)
  return (
    <div className="field cep-field">
      <label htmlFor={id}>{label}</label>
      <div className="cep-line">
        <span className="input input-affix cep-box" data-invalid={err ? 'true' : undefined}>
          <input id={id} inputMode="numeric" autoComplete="off" placeholder="00000-000" value={value || ''} onChange={change} autoFocus={autoFocus}
            aria-invalid={err ? 'true' : undefined} aria-describedby={`${id}-s`} />
          {busy ? <Loader2 className="cep-ico spin" aria-hidden="true" /> : hit && !hit.out ? <Check className="cep-ico ok" aria-hidden="true" /> : null}
        </span>
        <span id={`${id}-s`} className={`cep-status ${bad ? 'error' : hit ? 'found' : 'hint'}`} role={bad ? 'alert' : 'status'}>
          {err || (busy ? 'Buscando o endereço…' : hit ? hit.text : hint)}
        </span>
      </div>
    </div>
  )
}
