// =====================================================================
//  Painel › Indicações › Funil de parceiros (kanban)
//  Leads de oficinas, concessionárias e lojas em colunas por etapa.
//  Mouse: arraste o card para outra coluna. Toque: segure o card ~0,35 s e arraste.
//  Cada lead tem o link da proposta personalizado e as mensagens prontas do WhatsApp.
// =====================================================================
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Search, MessageCircle, Copy, ExternalLink, AtSign, Star, Pencil, Trash2, Handshake, Send, BellRing, Link2, Phone } from 'lucide-react'
import { useStore, upsertReferrer, removeReferrer, moveLead } from '../../lib/store'
import { REFERRER_KINDS } from '../../config'
import { phoneMask, digits, PHONE_PLACEHOLDER, dateShort, num } from '../../lib/format'
import { STAGES, stageInfo, stageIndex, isLead, proposalLink, leadMessage, LEAD_SOURCES, waDigits, isMobile, waNumber } from '../../lib/leads'
import { kindLabel } from '../../lib/referrals'
import { Button, Sheet, Input, Select, Textarea, Empty, useToast } from '../../components/ui'
import { copyText } from '../../components/CodeChip'

// api.whatsapp.com (e não wa.me): o redirecionamento do wa.me estraga emoji e acento em alguns aparelhos
const waTo = (r, text) => `https://api.whatsapp.com/send?phone=55${waNumber(r)}&text=${encodeURIComponent(text)}`
const igUrl = (v) => { const h = String(v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, ''); return h ? `https://instagram.com/${h}` : '' }
const igHandle = (v) => { const u = igUrl(v); return u ? '@' + u.split('/').pop() : '' }
const whenTxt = (iso) => (iso ? dateShort(String(iso).slice(0, 10)) : '')
// Próximo passo sugerido em cada etapa
const NEXT = { lead: 'primeira', mensagem: 'proposta', proposta: 'lembrete', conversa: null }
const MSG = {
  primeira: { label: '1ª mensagem', icon: MessageCircle, to: 'mensagem' },
  proposta: { label: 'Mandar proposta', icon: Send, to: 'proposta' },
  lembrete: { label: 'Lembrete', icon: BellRing, to: null },
}

export default function LeadsBoard({ onConvert }) {
  const s = useStore()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(null)
  const [form, setForm] = useState(null) // null | {} novo | lead
  const [seq, setSeq] = useState(false) // envio em sequência para os novos leads
  const leads = useMemo(() => (s.referrers || []).filter((r) => r.stage), [s.referrers])
  const shown = q.trim() ? leads.filter((r) => `${r.name} ${r.area || ''} ${r.contact || ''} ${r.instagram || ''}`.toLowerCase().includes(q.trim().toLowerCase())) : leads
  const byStage = useMemo(() => Object.fromEntries(STAGES.map((st) => [st.id, shown.filter((r) => r.stage === st.id).sort((a, b) => ((b.stageAt || b.createdAt || '') > (a.stageAt || a.createdAt || '') ? 1 : -1))])), [shown])
  const lead = leads.find((r) => r.id === openId)
  const open = leads.filter(isLead).filter((r) => r.stage !== 'perdido').length
  const closed = leads.filter((r) => r.stage === 'parceiro').length

  // ---------------------------------------------------------------- arrastar entre colunas
  const boardRef = useRef(null)
  const g = useRef(null)
  const [drag, setDrag] = useState(null) // { id, x, y, w, ox, oy, over }
  const suppress = useRef(false)
  const colAt = (x, y) => document.elementsFromPoint(x, y).map((el) => el.closest?.('.lb-col')).find(Boolean)?.dataset.stage || null
  const end = (drop) => {
    const st = g.current
    clearTimeout(st?.timer)
    cancelAnimationFrame(st?.raf)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
    document.removeEventListener('touchmove', blockTouch)
    document.documentElement.classList.remove('lb-dragging')
    if (drop && st?.lifted) {
      const to = colAt(st.px, st.py)
      const r = leads.find((x) => x.id === st.id)
      if (to && r && to !== r.stage) {
        if (to === 'parceiro') onConvert(r)
        else { moveLead(r.id, to); toast(`${r.name}: ${stageInfo(to).label}.`, { action: { label: 'Desfazer', onClick: () => moveLead(r.id, r.stage) } }) }
      }
    }
    if (st?.lifted) { suppress.current = true; setTimeout(() => { suppress.current = false }, 60) }
    g.current = null
    setDrag(null)
  }
  const lift = () => {
    const st = g.current
    if (!st || st.lifted) return
    st.lifted = true
    navigator.vibrate?.(10)
    document.documentElement.classList.add('lb-dragging')
    setDrag({ id: st.id, x: st.px - st.ox, y: st.py - st.oy, w: st.w, over: colAt(st.px, st.py) })
    const loop = () => {
      const b = boardRef.current, cur = g.current
      if (!cur?.lifted || !b) return
      const r = b.getBoundingClientRect(), edge = 60
      if (cur.px < r.left + edge) b.scrollLeft -= 12
      else if (cur.px > r.right - edge) b.scrollLeft += 12
      cur.raf = requestAnimationFrame(loop)
    }
    st.raf = requestAnimationFrame(loop)
  }
  function onMove(e) {
    const st = g.current
    if (!st) return
    st.px = e.clientX; st.py = e.clientY
    const moved = Math.hypot(e.clientX - st.sx, e.clientY - st.sy)
    if (!st.lifted) {
      if (st.touch) { if (moved > 10) end(false) } // rolando a tela: não é arrasto
      else if (moved > 6) lift()
      return
    }
    setDrag((d) => (d ? { ...d, x: e.clientX - st.ox, y: e.clientY - st.oy, over: colAt(e.clientX, e.clientY) } : d))
  }
  function onUp() { end(true) }
  function onCancel() { end(false) }
  function blockTouch(e) { if (g.current?.lifted) e.preventDefault() }
  const onPointerDown = (e, r) => {
    if (e.button > 0 || e.target.closest('a,button')) return
    const rect = e.currentTarget.getBoundingClientRect()
    g.current = { id: r.id, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, ox: e.clientX - rect.left, oy: e.clientY - rect.top, w: rect.width, touch: e.pointerType !== 'mouse' }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onCancel)
    document.addEventListener('touchmove', blockTouch, { passive: false })
    if (g.current.touch) g.current.timer = setTimeout(lift, 350)
  }
  useEffect(() => () => end(false), []) // eslint-disable-line
  const dragLead = drag && leads.find((r) => r.id === drag.id)

  return (
    <div className="lb">
      <div className="lb-bar">
        <label className="lb-search"><Search aria-hidden="true" /><input type="search" placeholder="Buscar empresa, bairro ou contato" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar leads" /></label>
        <span className="lb-count">{open} em andamento · {closed} {closed === 1 ? 'fechada' : 'fechadas'}</span>
        {byStage.lead?.length > 0 && <Button size="sm" variant="whats" icon={Send} onClick={() => setSeq(true)}>Chamar os novos ({byStage.lead.length})</Button>}
        <Button size="sm" variant={byStage.lead?.length ? 'ghost' : ''} icon={Plus} onClick={() => setForm({})}>Novo lead</Button>
      </div>

      {!leads.length ? (
        <div className="panel">
          <Empty icon={Handshake} title="Nenhum lead ainda" text="Cadastre as oficinas, concessionárias e lojas que vocês encontrarem no Google Maps ou no Instagram. Cada uma ganha um link de proposta só dela, e o funil mostra em que pé está cada conversa."
            action={<Button icon={Plus} onClick={() => setForm({})}>Cadastrar o primeiro lead</Button>} />
        </div>
      ) : (
        <div className="lb-board" ref={boardRef}>
          {STAGES.map((st) => (
            <section key={st.id} className={`lb-col tone-${st.tone} ${drag?.over === st.id ? 'is-over' : ''}`} data-stage={st.id} aria-label={st.label}>
              <header className="lb-col-head"><span className={`lb-dot ${st.tone}`} aria-hidden="true" /><b>{st.label}</b><span className="lb-n">{byStage[st.id].length}</span></header>
              <small className="lb-col-hint">{st.hint}</small>
              <div className="lb-list">
                {byStage[st.id].map((r) => (
                  <LeadCard key={r.id} r={r} s={s} dragging={drag?.id === r.id} onPointerDown={(e) => onPointerDown(e, r)} onOpen={() => { if (!suppress.current) setOpenId(r.id) }} onConvert={onConvert} />
                ))}
                {!byStage[st.id].length && <p className="lb-empty">{drag ? 'Solte aqui' : 'Nada aqui'}</p>}
              </div>
            </section>
          ))}
        </div>
      )}

      {dragLead && createPortal(
        <div className="lb-ghost" style={{ width: drag.w, transform: `translate3d(${drag.x}px, ${drag.y}px, 0) rotate(2deg)` }} aria-hidden="true">
          <b>{dragLead.name}</b><small>{kindLabel(dragLead.kind)}{dragLead.area ? ` · ${dragLead.area}` : ''}</small>
        </div>, document.body)}

      <Sequence open={seq} leads={(byStage.lead || []).slice().sort((a, b) => (b.reviews || 0) - (a.reviews || 0))} onClose={() => setSeq(false)} />
      <LeadSheet r={lead} onClose={() => setOpenId(null)} onEdit={(r) => { setOpenId(null); setForm(r) }} onConvert={(r) => { setOpenId(null); onConvert(r) }} />
      <LeadForm value={form} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); setOpenId(id) }} />
    </div>
  )
}

function LeadCard({ r, s, dragging, onPointerDown, onOpen, onConvert }) {
  const next = NEXT[r.stage]
  const can = Boolean(waNumber(r))
  const m = next && MSG[next]
  const advance = () => { if (m?.to && stageIndex(m.to) > stageIndex(r.stage)) moveLead(r.id, m.to, { lastContactAt: new Date().toISOString() }); else moveLead(r.id, r.stage, { lastContactAt: new Date().toISOString() }) }
  return (
    <article className={`lb-card ${dragging ? 'is-dragging' : ''}`} onPointerDown={onPointerDown} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen() }}>
      <div className="lb-card-top">
        <b className="lb-name">{r.name}</b>
        {r.rating ? <span className="lb-rate" title={`${r.rating} no Google, ${r.reviews || 0} avaliações`}><Star aria-hidden="true" />{num(r.rating, 1)}{r.reviews ? <small>({r.reviews})</small> : null}</span> : null}
      </div>
      <small className="lb-meta">{kindLabel(r.kind)}{r.area ? ` · ${r.area}` : ''}</small>
      <div className="lb-card-foot">
        <span className="lb-chan">
          {can && <span title="Tem WhatsApp"><MessageCircle aria-hidden="true" /></span>}
          {r.instagram && <span title={igHandle(r.instagram)}><AtSign aria-hidden="true" /></span>}
          {!can && r.phone && <span title="Só telefone"><Phone aria-hidden="true" /></span>}
        </span>
        <small className="lb-when">{whenTxt(r.lastContactAt || r.stageAt || r.createdAt)}</small>
        {m && can && (
          <a className="lb-act" href={waTo(r, leadMessage(next, r, s.settings))} target="_blank" rel="noopener" onClick={advance}><m.icon aria-hidden="true" />{m.label}</a>
        )}
        {r.stage === 'conversa' && <button type="button" className="lb-act good" onClick={() => onConvert(r)}><Handshake aria-hidden="true" />Fechar</button>}
      </div>
    </article>
  )
}

function LeadSheet({ r, onClose, onEdit, onConvert }) {
  const toast = useToast()
  const settings = useStore((st) => st.settings)
  const [notes, setNotes] = useState('')
  const [key, setKey] = useState(null)
  if (r && key !== r.id) { setKey(r.id); setNotes(r.notes || '') }
  if (!r && key !== null) setKey(null)
  const link = r ? proposalLink(r) : ''
  const can = r && Boolean(waNumber(r))
  const copy = async (text, ok) => toast((await copyText(text)) ? ok : text)
  const send = (kind) => {
    const to = MSG[kind].to
    moveLead(r.id, to && stageIndex(to) > stageIndex(r.stage) ? to : r.stage, { lastContactAt: new Date().toISOString() })
  }
  return (
    <Sheet open={Boolean(r)} onClose={onClose} title={r?.name || ''} wide>
      {r && (
        <div className="lb-sheet">
          <div className="chip-row" role="radiogroup" aria-label="Etapa">
            {STAGES.map((st) => (
              <button key={st.id} type="button" role="radio" aria-checked={r.stage === st.id} className={`chip ${r.stage === st.id ? 'on' : ''}`}
                onClick={() => { if (st.id === r.stage) return; if (st.id === 'parceiro') onConvert(r); else { moveLead(r.id, st.id); toast(`Movido para ${st.label}.`) } }}>{st.short}</button>
            ))}
          </div>

          <dl className="dn-list">
            <div><dt>Tipo</dt><dd>{kindLabel(r.kind)}{r.source ? ` · achado em ${r.source}` : ''}</dd></div>
            {r.area && <div><dt>Onde fica</dt><dd>{r.area}</dd></div>}
            {r.rating ? <div><dt>Google</dt><dd>{num(r.rating, 1)} estrelas{r.reviews ? ` · ${r.reviews} avaliações` : ''}</dd></div> : null}
            {r.contact && <div><dt>Contato</dt><dd>{r.contact}</dd></div>}
            {r.phone && <div><dt>Telefone</dt><dd><a href={`tel:+55${waDigits(r.phone)}`}>{phoneMask(r.phone)}</a></dd></div>}
            {can && <div><dt>WhatsApp</dt><dd>{phoneMask(waNumber(r))}</dd></div>}
            {r.site && <div><dt>Site</dt><dd><a href={r.site} target="_blank" rel="noopener">{r.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></dd></div>}
            {r.instagram && <div><dt>Instagram</dt><dd><a href={igUrl(r.instagram)} target="_blank" rel="noopener">{igHandle(r.instagram)}</a></dd></div>}
            {r.address && <div><dt>Endereço</dt><dd>{r.address}</dd></div>}
            {r.maps && <div><dt>Mapa</dt><dd><a href={r.maps} target="_blank" rel="noopener">Abrir no Google Maps</a></dd></div>}
          </dl>

          <NextStep r={r} settings={settings} onDone={(to) => { moveLead(r.id, to && stageIndex(to) > stageIndex(r.stage) ? to : r.stage, { lastContactAt: new Date().toISOString() }) }} />

          <div className="lb-msgs">
            <b className="lb-h">Mensagens prontas</b>
            {!can && <small className="muted">{r.phone ? 'O número parece fixo. Copie a mensagem e mande pelo Instagram, ou ligue.' : 'Sem WhatsApp cadastrado: copie a mensagem e mande pelo Instagram.'}</small>}
            <div className="lb-msg-row">
              {Object.entries(MSG).map(([k, m]) => (
                <div key={k} className="lb-msg">
                  {can
                    ? <Button size="sm" variant={NEXT[r.stage] === k ? 'whats' : 'ghost'} icon={m.icon} href={waTo(r, leadMessage(k, r, settings))} target="_blank" rel="noopener" onClick={() => send(k)}>{m.label}</Button>
                    : <Button size="sm" variant={NEXT[r.stage] === k ? '' : 'ghost'} icon={Copy} onClick={() => { copy(leadMessage(k, r, settings), 'Mensagem copiada.'); send(k) }}>{m.label}</Button>}
                </div>
              ))}
              {r.instagram && <Button size="sm" variant="ghost" icon={AtSign} href={igUrl(r.instagram)} target="_blank" rel="noopener">Abrir Instagram</Button>}
              {r.phone && <Button size="sm" variant="ghost" icon={Phone} href={`tel:+55${waDigits(r.phone)}`}>Ligar</Button>}
            </div>
          </div>

          <div className="lb-link">
            <Link2 aria-hidden="true" />
            <div className="lb-link-txt"><b>Link da proposta de {r.name}</b><code>{link}</code></div>
            <div className="lb-link-act">
              <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(link, 'Link da proposta copiado.')}>Copiar</Button>
              <Button size="sm" variant="ghost" icon={ExternalLink} href={link} target="_blank" rel="noopener">Ver</Button>
            </div>
          </div>

          <Textarea label="Anotações" placeholder="Ex.: falei com o Marcos, pediu para voltar na quinta à tarde" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if ((r.notes || '') !== notes) { upsertReferrer({ id: r.id, notes }); toast('Anotação salva.') } }} />

          {r.history?.length > 0 && (
            <div>
              <b className="lb-h">Histórico</b>
              <ol className="lb-hist">{r.history.slice().reverse().map((h, k) => <li key={k}><span className={`lb-dot ${stageInfo(h.stage).tone}`} aria-hidden="true" />{stageInfo(h.stage).label}<small>{whenTxt(h.at)}</small></li>)}</ol>
            </div>
          )}

          <div className="rf-actions">
            {r.stage !== 'parceiro' && <Button size="sm" variant="good" icon={Handshake} onClick={() => onConvert(r)}>Fechar parceria</Button>}
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit(r)}>Editar</Button>
            {r.stage !== 'parceiro' && <Button size="sm" variant="ghost" className="danger" icon={Trash2} onClick={() => { removeReferrer(r.id); onClose(); toast(`${r.name} excluído.`, { action: { label: 'Desfazer', onClick: () => upsertReferrer(r) } }) }}>Excluir</Button>}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function LeadForm({ value, onClose, onSaved }) {
  const toast = useToast()
  const isNew = value && !value.id
  const blank = { name: '', kind: 'oficina', contact: '', phone: '', whatsapp: '', instagram: '', area: '', rating: '', reviews: '', maps: '', site: '', source: 'Google Maps', notes: '' }
  const [f, setF] = useState(blank)
  const [key, setKey] = useState(null)
  const vKey = value ? value.id || 'novo' : null
  if (value && key !== vKey) { setKey(vKey); setF({ ...blank, ...value, phone: value.phone ? phoneMask(value.phone) : '', whatsapp: value.whatsapp ? phoneMask(value.whatsapp) : value.wa === true && value.phone ? phoneMask(value.phone) : '', rating: value.rating ? String(value.rating).replace('.', ',') : '', reviews: value.reviews ? String(value.reviews) : '' }) }
  if (!value && key !== null) setKey(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const save = () => {
    if (f.name.trim().length < 2) return toast('Informe o nome da empresa.')
    if (f.phone && digits(f.phone).length < 10) return toast('Confira o telefone (com DDD).')
    if (f.whatsapp && digits(f.whatsapp).length < 10) return toast('Confira o WhatsApp (com DDD).')
    const rating = Math.min(5, Math.max(0, Number(String(f.rating).replace(',', '.')) || 0))
    const data = { name: f.name.trim(), kind: f.kind, contact: f.contact.trim(), phone: digits(f.phone), whatsapp: digits(f.whatsapp), wa: digits(f.whatsapp) ? true : isMobile(f.phone) ? null : false, instagram: f.instagram.trim(), site: f.site.trim(), area: f.area.trim(), rating: rating || null, reviews: Number(digits(f.reviews)) || null, maps: f.maps.trim(), source: f.source, notes: f.notes }
    let id = value?.id
    if (isNew) { const at = new Date().toISOString(); id = upsertReferrer({ ...data, stage: 'lead', stageAt: at, history: [{ stage: 'lead', at }], active: false }) }
    else upsertReferrer({ id, ...data })
    toast(isNew ? 'Lead cadastrado. O link da proposta já está pronto.' : 'Lead atualizado.')
    onSaved(id)
  }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={isNew ? 'Novo lead' : 'Editar lead'}>
      <div className="stack" style={{ gap: 14 }}>
        <Input label="Nome da empresa" placeholder="Ex.: Auto Center Silva" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        <div className="chip-row" role="radiogroup" aria-label="Tipo">
          {REFERRER_KINDS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={f.kind === k.id} className={`chip ${f.kind === k.id ? 'on' : ''}`} onClick={() => set('kind', k.id)}>{k.label}</button>)}
        </div>
        <div className="row-fields">
          <Input label="Telefone" type="tel" inputMode="tel" placeholder={PHONE_PLACEHOLDER} value={f.phone} onChange={(e) => set('phone', phoneMask(e.target.value))} />
          <Input label="WhatsApp" type="tel" inputMode="tel" placeholder={isMobile(f.phone) ? 'O mesmo do telefone' : PHONE_PLACEHOLDER} value={f.whatsapp} onChange={(e) => set('whatsapp', phoneMask(e.target.value))} hint={!f.whatsapp && f.phone && !isMobile(f.phone) && digits(f.phone).length >= 10 ? 'Fixo com WhatsApp? Repita o número aqui.' : undefined} />
        </div>
        <div className="row-fields">
          <Input label="Instagram" placeholder="@empresa" value={f.instagram} onChange={(e) => set('instagram', e.target.value)} />
          <Input label="Site" placeholder="Opcional" value={f.site} onChange={(e) => set('site', e.target.value)} />
        </div>
        <div className="row-fields">
          <Input label="Com quem falar" placeholder="Ex.: Marcos (dono)" value={f.contact} onChange={(e) => set('contact', e.target.value)} />
          <Input label="Bairro" placeholder="Ex.: Justinópolis" value={f.area} onChange={(e) => set('area', e.target.value)} />
        </div>
        <div className="row-fields">
          <Input label="Nota no Google" inputMode="decimal" placeholder="Ex.: 4,8" value={f.rating} onChange={(e) => set('rating', e.target.value.replace(/[^\d,.]/g, '').slice(0, 3))} />
          <Input label="Avaliações" inputMode="numeric" placeholder="Ex.: 120" value={f.reviews} onChange={(e) => set('reviews', digits(e.target.value).slice(0, 5))} />
        </div>
        <div className="row-fields">
          <Input label="Link do Google Maps" placeholder="Opcional" value={f.maps} onChange={(e) => set('maps', e.target.value)} />
          <Select label="Onde achou" value={f.source} onChange={(e) => set('source', e.target.value)}>{LEAD_SOURCES.map((x) => <option key={x}>{x}</option>)}</Select>
        </div>
        <Button block onClick={save}>{isNew ? 'Cadastrar lead' : 'Salvar'}</Button>
      </div>
    </Sheet>
  )
}

// Canal de contato do lead: WhatsApp, Instagram ou telefone
function channelOf(r) {
  if (waNumber(r)) return 'whats'
  if (r.instagram) return 'insta'
  if (r.phone) return 'fone'
  return null
}

// Próximo passo na ficha: a mensagem certa para a etapa, à vista, pronta para mandar ou copiar
function NextStep({ r, settings, onDone, compact }) {
  const toast = useToast()
  const ch = channelOf(r)
  const kind = ch === 'fone' && r.stage === 'lead' ? 'ligacao' : NEXT[r.stage] || 'lembrete'
  const text = leadMessage(kind, r, settings)
  const to = kind === 'ligacao' ? 'mensagem' : MSG[kind]?.to
  const copy = async () => toast((await copyText(text)) ? 'Mensagem copiada.' : text)
  if (!ch) return null
  return (
    <div className={`lb-next ${compact ? 'compact' : ''}`}>
      <div className="lb-next-head">
        <b>{kind === 'ligacao' ? 'Roteiro da ligação' : kind === 'primeira' ? 'Primeira mensagem' : kind === 'proposta' ? 'Mensagem com a proposta' : 'Lembrete'}</b>
        <small>{ch === 'whats' ? `WhatsApp ${phoneMask(waNumber(r))}` : ch === 'insta' ? `Direct do Instagram ${igHandle(r.instagram)}` : `Telefone fixo ${phoneMask(r.phone)}`}</small>
      </div>
      <pre className="lb-next-text">{text}</pre>
      <div className="lb-next-act">
        {ch === 'whats' && <Button size="sm" variant="whats" icon={MessageCircle} href={waTo(r, text)} target="_blank" rel="noopener" onClick={() => onDone(to)}>Abrir no WhatsApp</Button>}
        {ch === 'insta' && <Button size="sm" variant="whats" icon={AtSign} href={igUrl(r.instagram)} target="_blank" rel="noopener" onClick={() => { copyText(text); toast('Mensagem copiada: cole no Direct.'); onDone(to) }}>Copiar e abrir o Instagram</Button>}
        {ch === 'fone' && <Button size="sm" variant="whats" icon={Phone} href={`tel:+55${waDigits(r.phone)}`}>Ligar {phoneMask(r.phone)}</Button>}
        {ch === 'fone' && <Button size="sm" variant="ghost" onClick={() => { onDone(to); toast('Ligação registrada.') }}>Já liguei</Button>}
        <Button size="sm" variant="ghost" icon={Copy} onClick={copy}>Copiar</Button>
      </div>
    </div>
  )
}

// Chamar os novos leads um por um: abre o contato, marca como "1ª mensagem" e passa para o próximo
function Sequence({ open, leads, onClose }) {
  const settings = useStore((st) => st.settings)
  const toast = useToast()
  const [ids, setIds] = useState([])
  const [i, setI] = useState(0)
  const [done, setDone] = useState(0)
  useEffect(() => { if (open) { setIds(leads.map((r) => r.id)); setI(0); setDone(0) } }, [open]) // eslint-disable-line
  const all = useStore((st) => st.referrers || [])
  const r = all.find((x) => x.id === ids[i])
  const next = () => setI((k) => k + 1)
  const finished = open && ids.length > 0 && i >= ids.length
  return (
    <Sheet open={open} onClose={onClose} title="Chamar os novos leads" wide>
      {r && !finished && (
        <div className="lb-seq">
          <div className="lb-seq-top">
            <span className="lb-seq-n">{i + 1} de {ids.length}</span>
            <div className="lb-seq-bar" aria-hidden="true"><span style={{ width: `${(i / ids.length) * 100}%` }} /></div>
          </div>
          <div className="lb-seq-who">
            <b>{r.name}</b>
            <small>{kindLabel(r.kind)}{r.area ? ` · ${r.area}` : ''}{r.rating ? ` · ${num(r.rating, 1)} no Google (${r.reviews || 0})` : ''}</small>
          </div>
          <NextStep r={r} settings={settings} compact onDone={(to) => { moveLead(r.id, to || 'mensagem', { lastContactAt: new Date().toISOString() }); setDone((d) => d + 1); setTimeout(next, 150) }} />
          <div className="lb-seq-nav">
            <Button size="sm" variant="ghost" onClick={next}>Pular</Button>
            <Button size="sm" variant="ghost" className="danger" onClick={() => { moveLead(r.id, 'perdido'); toast(`${r.name}: sem interesse.`); next() }}>Sem interesse</Button>
          </div>
          <small className="muted">Depois de mandar, volte para esta tela: o próximo já aparece. Quem você pular continua em Novos leads.</small>
        </div>
      )}
      {(finished || (open && !r && ids.length === 0)) && (
        <div className="lb-seq-end">
          <b>{done ? `Pronto: ${done} ${done === 1 ? 'empresa chamada' : 'empresas chamadas'}.` : 'Nenhum lead novo para chamar.'}</b>
          <p className="muted">Quem respondeu, mova para Conversa ou visita. Em 2 ou 3 dias, mande o lembrete para quem ainda não respondeu.</p>
          <Button onClick={onClose}>Voltar ao funil</Button>
        </div>
      )}
    </Sheet>
  )
}
