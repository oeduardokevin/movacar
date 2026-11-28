// =====================================================================
//  Painel › Parceiros de indicação (oficinas, concessionárias, lojas)
//  Cada parceiro tem um código e um QR Code. O cliente que chega pelo QR
//  (ou que a equipe marca como "Parceiro") entra na conta dele, e o
//  fechamento do mês diz quanto pagar a cada um.
// =====================================================================
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Handshake, Plus, Copy, Printer, MessageCircle, Pencil, Trash2, PauseCircle, PlayCircle, CircleDollarSign, Users, CircleCheck, Undo2, TriangleAlert, Store, Wallet } from 'lucide-react'
import { useStore, moveLead, upsertReferrer, removeReferrer, payReferrer, undoReferrerPayout, updateSettings, REMOTE } from '../../lib/store'
import { REFERRER_KINDS, SIZES } from '../../config'
import { money, money0, dateShort, phoneMask, digits, PHONE_PLACEHOLDER, maskInt } from '../../lib/format'
import { cleanRef, REF_RE } from '../../lib/origin'
import { referralReport, referrerLink, suggestCode, kindLabel, monthLabel, lastMonths, payoutMessage, firstFor, firstRange, firstGroups, sizeShort } from '../../lib/referrals'
import { Button, Sheet, Input, Select, Empty, Avatar, Segmented, useToast } from '../../components/ui'
import { copyText } from '../../components/CodeChip'
import PixQR from '../../components/PixQR'
import { Stat, waLink } from './shared'
import PrintKit from './PrintKit'
import LeadsBoard from './LeadsBoard'
import { isLead, isPartner } from '../../lib/leads'
import './referrers.css'

const STAGE = {
  lavou: { label: 'Lavou e pagou', tone: 'good' },
  agendou: { label: 'Agendado', tone: 'info' },
  cadastrado: { label: 'Só cadastro', tone: 'neutral' },
}

// Mensagem para mandar ao parceiro com o link dele
const inviteMsg = (r, cfg) => `Oi${r.contact ? `, ${r.contact.split(/[\s(]/)[0]}` : ''}! Aqui é da Movacar 👋\n\nEste é o seu link de indicação:\n${referrerLink(r.code)}\n\nQuem agendar por ele (ou pelo QR Code do balcão) entra na sua conta: você ganha por cliente novo que fizer a 1ª lavagem: ${firstGroups(cfg).map((g) => `R$ ${g.v} (${g.label.toLowerCase()})`).join(' e ')}${cfg.plan ? ` e mais R$ ${cfg.plan} se ele assinar um plano mensal` : ''}. Pagamos por Pix todo mês, com a lista dos clientes.\n\nSeu código: ${r.code}`

export default function Referrers() {
  const s = useStore()
  const toast = useToast()
  const months = useMemo(() => lastMonths(6), [])
  const [ym, setYm] = useState(months[0])
  const [openId, setOpenId] = useState(null)
  const [edit, setEdit] = useState(null) // null | {} novo | parceiro
  const [printId, setPrintId] = useState(null)
  const rep = useMemo(() => referralReport(s, ym), [s, ym])
  const cfg = rep.cfg
  const rows = rep.rows.slice().sort((a, b) => (b.r.active !== false) - (a.r.active !== false) || b.m.total - a.m.total || a.r.name.localeCompare(b.r.name))
  const row = rep.rows.find((x) => x.r.id === openId)
  const printing = (s.referrers || []).find((x) => x.id === printId)
  const active = (s.referrers || []).filter((x) => isPartner(x) && x.active !== false)
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('movacar:indicacoes:aba') || 'funil' } catch { return 'funil' } })
  const pickTab = (t) => { setTab(t); try { localStorage.setItem('movacar:indicacoes:aba', t) } catch { /* noop */ } }
  const leadsCount = (s.referrers || []).filter(isLead).length
  const notSynced = REMOTE && !s.caps?.referrers

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Parceiros de indicação</h1><p>Do primeiro contato com a oficina ou a loja até o Pix das indicações, tudo aqui.</p></div>
        {tab === 'parceiros' && <div className="page-actions"><Button icon={Plus} onClick={() => setEdit({})}>Novo parceiro</Button></div>}
      </div>

      <Segmented label="Ver" value={tab} onChange={pickTab} options={[{ value: 'funil', label: `Funil de parceiros${leadsCount ? ` (${leadsCount})` : ''}` }, { value: 'parceiros', label: 'Parceiros e comissões' }]} />

      {notSynced && (
        <p className="banner rf-warn"><TriangleAlert aria-hidden="true" /><span className="grow">Falta ativar no servidor (migração 025). Até lá, os parceiros ficam salvos só neste aparelho e o agendamento pelo site ainda não guarda o código.</span></p>
      )}

      {tab === 'funil' ? (
        <LeadsBoard onConvert={(r) => setEdit({ ...r, converting: true })} />
      ) : (<>
      <div className="rf-month">
        <Select label="Mês do fechamento" value={ym} onChange={(e) => setYm(e.target.value)}>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </Select>
      </div>

      <div className="stats">
        <Stat hl icon={CircleDollarSign} label="A pagar" value={money0(rep.toPay)} sub={rep.toPay ? 'Pix até o dia 5 do mês seguinte' : 'Nada pendente'} />
        <Stat icon={Users} label="Clientes novos" value={rep.washes} sub="1ª lavagem paga no mês" />
        <Stat icon={CircleCheck} label="Já pago" value={money0(rep.paidTotal)} sub={monthLabel(ym)} />
        <Stat icon={Handshake} label="Parceiros ativos" value={active.length} sub={`R$ ${firstRange(cfg).min} a R$ ${firstRange(cfg).max} por cliente novo`} />
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Fechamento de {monthLabel(ym)}</h2></div>
        {!rows.length ? (
          <Empty icon={Store} title="Nenhum parceiro ainda" text="Cadastre a oficina ou a loja, imprima o QR Code e deixe no balcão. Quem agendar por ele entra na conta do parceiro."
            action={<Button icon={Plus} onClick={() => setEdit({})}>Cadastrar o primeiro</Button>} />
        ) : (
          <div className="list">
            {rows.map((x) => (
              <button key={x.r.id} type="button" className={`li rf-row ${x.r.active === false ? 'rf-off' : ''}`} onClick={() => setOpenId(x.r.id)}>
                <Avatar name={x.r.name} />
                <div className="li-main">
                  <b className="truncate">{x.r.name}</b>
                  <small>{kindLabel(x.r.kind)} · <span className="rf-code">{x.r.code}</span> · {x.clients} {x.clients === 1 ? 'cliente indicado' : 'clientes indicados'}{x.waiting ? ` · ${x.waiting} agendado${x.waiting > 1 ? 's' : ''}` : ''}</small>
                </div>
                <div className="rf-side">
                  <b className="num">{money(x.m.total)}</b>
                  {x.paid ? <span className="pill good">Pago</span> : x.m.total > 0 ? <span className="pill warn">A pagar</span> : x.r.active === false ? <span className="pill neutral">Pausado</span> : <span className="pill neutral">{x.m.washes} no mês</span>}
                </div>
              </button>
            ))}
          </div>
        )}
        {rep.orphans.length > 0 && <p className="muted" style={{ fontSize: 13 }}>Códigos em clientes sem parceiro cadastrado: {rep.orphans.join(', ')}.</p>}
      </div>

      <Rules cfg={cfg} />
      </>)}

      <ReferrerSheet row={row} ym={ym} cfg={cfg} onClose={() => setOpenId(null)} onEdit={(r) => { setOpenId(null); setEdit(r) }} onPrint={(r) => setPrintId(r.id)} />
      <EditSheet value={edit} onClose={() => setEdit(null)} onSaved={(id, converted) => { setEdit(null); if (converted) pickTab('parceiros'); setOpenId(id) }} />
      {printing && <PrintKit r={printing} settings={s.settings} onClose={() => setPrintId(null)} />}
    </div>
  )
}

function Rules({ cfg: c }) {
  const toast = useToast()
  const init = () => ({ ...Object.fromEntries(SIZES.map((z) => [z.id, String(firstFor(c, z.id))])), plan: String(c.plan), bonusAt: String(c.bonusAt), bonus: String(c.bonus) })
  const [f, setF] = useState(init)
  const dirty = SIZES.some((z) => String(firstFor(c, z.id)) !== f[z.id]) || ['plan', 'bonusAt', 'bonus'].some((k) => String(c[k]) !== f[k])
  const set = (k) => (e) => setF({ ...f, [k]: maskInt(e.target.value, { max: k === 'bonusAt' ? 99 : 999, len: 3 }) })
  const save = () => {
    updateSettings({ referral: { bySize: Object.fromEntries(SIZES.map((z) => [z.id, +f[z.id] || 0])), plan: +f.plan || 0, bonusAt: +f.bonusAt || 0, bonus: +f.bonus || 0 } })
    toast('Valores das indicações salvos.')
  }
  return (
    <div className="panel">
      <div className="panel-head"><h2>Quanto cada parceiro recebe</h2>{dirty && <Button size="sm" onClick={save}>Salvar</Button>}</div>
      <h3 className="rf-h" style={{ margin: '0 0 8px' }}>Por cliente novo, depois da 1ª lavagem paga</h3>
      <div className="rf-rules">
        {SIZES.map((z) => <Input key={z.id} label={`${z.short} (R$)`} inputMode="numeric" value={f[z.id]} onChange={set(z.id)} />)}
      </div>
      <div className="rf-rules" style={{ marginTop: 12 }}>
        <Input label="Se assinar plano (R$)" inputMode="numeric" value={f.plan} onChange={set('plan')} hint="A mais, na 1ª mensalidade" />
        <Input label="Bônus a partir de" inputMode="numeric" value={f.bonusAt} onChange={set('bonusAt')} hint="Clientes no mês (0 = sem bônus)" />
        <Input label="Valor do bônus (R$)" inputMode="numeric" value={f.bonus} onChange={set('bonus')} hint="Pago uma vez no mês" />
      </div>
      <p className="muted rf-rules-note">Só conta cliente novo que lavou e pagou. Agendou e cancelou não conta. O pagamento vira um gasto na categoria Indicações, em <Link to="/app/gastos">Gastos</Link>.</p>
    </div>
  )
}

function ReferrerSheet({ row, ym, cfg, onClose, onEdit, onPrint }) {
  const toast = useToast()
  const r = row?.r
  const m = row?.m
  const link = r ? referrerLink(r.code) : ''
  const copy = async (text, ok) => toast((await copyText(text)) ? ok : text)
  return (
    <Sheet open={Boolean(row)} onClose={onClose} title={r?.name || ''}>
      {row && (
        <div className="rf-sheet">
          <p style={{ margin: 0 }}>
            <span className="pill aqua">{kindLabel(r.kind)}</span> {r.active === false && <span className="pill neutral">Pausado</span>}
            {r.contact && <small className="muted"> · {r.contact}</small>}
          </p>

          <div className="rf-link">
            <PixQR value={link} size={132} label={`QR Code de ${r.name}`} />
            <div className="rf-link-txt">
              <b>Link e QR Code de indicação</b>
              <code>{link}</code>
              <div className="rf-link-actions">
                <Button size="sm" icon={Printer} onClick={() => onPrint(r)}>Material para imprimir</Button>
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(link, 'Link copiado.')}>Copiar link</Button>
                {r.phone && <Button size="sm" variant="whats" icon={MessageCircle} href={waLink(r.phone, inviteMsg(r, cfg))} target="_blank" rel="noopener">Mandar o link</Button>}
              </div>
            </div>
          </div>

          <h3 className="rf-h">{monthLabel(ym)}</h3>
          {m.items.length ? (
            <ul className="rf-items">
              {m.items.map((x) => (
                <li key={x.kind + x.client.id}>
                  <span className="num">{dateShort(x.date)}</span>
                  <span className="truncate">{x.client.name} <small>· {x.kind === 'plano' ? 'assinou plano' : `1ª lavagem · ${sizeShort(x.booking?.size)}`}</small></span>
                  <b className="num">{money(x.value)}</b>
                </li>
              ))}
              {m.bonus > 0 && <li><span /><span>Bônus de {cfg.bonusAt} clientes</span><b className="num">{money(m.bonus)}</b></li>}
              <li className="rf-total"><span /><span>Total do mês</span><b className="num">{money(m.total)}</b></li>
            </ul>
          ) : <p className="muted" style={{ margin: 0 }}>Nenhum cliente novo deste parceiro em {monthLabel(ym)}.</p>}

          <div className="rf-actions">
            {m.total > 0 && r.phone && <Button size="sm" variant="whats" icon={MessageCircle} href={waLink(r.phone, payoutMessage(r, m, ym, cfg))} target="_blank" rel="noopener">Mandar fechamento</Button>}
            {r.pix && <Button size="sm" variant="ghost" icon={Wallet} onClick={() => copy(r.pix, 'Chave Pix copiada.')}>Copiar Pix</Button>}
            {m.total > 0 && !row.paid && <Button size="sm" variant="good" icon={CircleCheck} onClick={() => { payReferrer(r.id, ym, m.total, { label: monthLabel(ym), count: m.items.filter((x) => x.kind === 'lavagem').length }); toast(`Pagamento de ${money(m.total)} lançado em Gastos.`) }}>Marcar como pago</Button>}
            {row.paid && <Button size="sm" variant="ghost" icon={Undo2} onClick={() => { undoReferrerPayout(r.id, ym); toast('Pagamento desfeito. O gasto foi removido.') }}>Desfazer pagamento ({money(row.paid.amount)})</Button>}
          </div>

          <h3 className="rf-h">Clientes indicados ({row.list.length})</h3>
          {row.list.length ? (
            <div className="list">
              {row.list.slice().sort((a, b) => (a.client.createdAt < b.client.createdAt ? 1 : -1)).map((x) => (
                <Link key={x.client.id} className="li" to={`/app/clientes/${x.client.id}`}>
                  <Avatar name={x.client.name} />
                  <div className="li-main"><b className="truncate">{x.client.name}</b><small>{x.first ? `1ª lavagem em ${dateShort(x.first.date)}` : x.next ? `Agendado para ${dateShort(x.next.date)}` : phoneMask(x.client.phone)}{x.sub ? ' · plano mensal' : ''}</small></div>
                  <span className={`pill rf-stage ${STAGE[x.stage].tone}`}>{STAGE[x.stage].label}</span>
                </Link>
              ))}
            </div>
          ) : <p className="muted" style={{ margin: 0 }}>Ainda ninguém. Quando alguém agendar pelo QR Code, aparece aqui. Pelo WhatsApp, a mensagem chega com “código {r.code}”: marque o cliente como Parceiro.</p>}

          <dl className="dn-list">
            {r.contact && <div><dt>Quem recebe</dt><dd>{r.contact}</dd></div>}
            {r.phone && <div><dt>WhatsApp</dt><dd>{phoneMask(r.phone)}</dd></div>}
            {r.pix && <div><dt>Chave Pix</dt><dd>{r.pix}</dd></div>}
            {r.area && <div><dt>Onde fica</dt><dd>{r.area}</dd></div>}
            <div><dt>Já recebeu</dt><dd className="num">{money(row.everPaid)}</dd></div>
          </dl>

          <div className="rf-actions">
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit(r)}>Editar</Button>
            {r.active === false
              ? <Button size="sm" variant="ghost" icon={PlayCircle} onClick={() => { upsertReferrer({ id: r.id, active: true }); toast('Parceiro reativado.') }}>Reativar</Button>
              : <Button size="sm" variant="ghost" icon={PauseCircle} onClick={() => { upsertReferrer({ id: r.id, active: false }); toast('Parceiro pausado: o QR Code para de valer para novos clientes.') }}>Pausar</Button>}
            {!row.list.length && <Button size="sm" variant="ghost" className="danger" icon={Trash2} onClick={() => { removeReferrer(r.id); onClose(); toast(`${r.name} excluído.`, { action: { label: 'Desfazer', onClick: () => upsertReferrer(r) } }) }}>Excluir</Button>}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function EditSheet({ value, onClose, onSaved }) {
  const toast = useToast()
  const all = useStore((st) => st.referrers || [])
  const isNew = value && !value.id
  const blank = { name: '', kind: 'oficina', code: '', contact: '', phone: '', pix: '', area: '' }
  const [f, setF] = useState(blank)
  const [key, setKey] = useState(null)
  const [codeTouched, setCodeTouched] = useState(false)
  const vKey = value ? value.id || 'novo' : null
  const others = all.filter((x) => x.id !== value?.id && x.code).map((x) => x.code)
  // Fechando a parceria de um lead do funil: completa o cadastro e ganha código
  const converting = Boolean(value?.converting)
  if (value && key !== vKey) { setKey(vKey); setF({ ...blank, ...value, code: value.code || (converting ? suggestCode(value.name, others) : ''), phone: value.phone ? phoneMask(value.phone) : '' }); setCodeTouched(!isNew && !converting) }
  if (!value && key !== null) setKey(null)
  const set = (k, v) => setF((x) => {
    const next = { ...x, [k]: v }
    if (k === 'name' && !codeTouched) next.code = v.trim() ? suggestCode(v, others) : ''
    return next
  })
  const code = cleanRef(f.code)
  const codeErr = f.code && !REF_RE.test(f.code.trim().toUpperCase()) ? 'De 3 a 12 letras ou números, sem espaço.' : code && others.includes(code) ? 'Outro parceiro já usa este código.' : ''
  const save = () => {
    if (f.name.trim().length < 2) return toast('Informe o nome do lugar.')
    if (!code || codeErr) return toast(codeErr || 'Informe um código.')
    if (f.phone && digits(f.phone).length < 10) return toast('Confira o WhatsApp (com DDD).')
    const id = upsertReferrer({ ...(value?.id ? { id: value.id } : {}), name: f.name.trim(), kind: f.kind, code, contact: f.contact.trim(), phone: digits(f.phone), pix: f.pix.trim(), area: f.area.trim(), ...(converting ? { active: true } : {}) })
    if (converting) moveLead(id, 'parceiro', { closedAt: new Date().toISOString() })
    toast(converting ? `Parceria com ${f.name.trim()} fechada! Imprima o material com o QR Code.` : isNew ? 'Parceiro cadastrado. Agora é só imprimir o QR Code.' : 'Parceiro atualizado.')
    onSaved(id, converting)
  }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={converting ? 'Fechar parceria' : isNew ? 'Novo parceiro de indicação' : 'Editar parceiro'}>
      <div className="stack" style={{ gap: 14 }}>
        <Input label="Nome do lugar" placeholder="Ex.: Auto Center Silva" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        <div className="chip-row" role="radiogroup" aria-label="Tipo">
          {REFERRER_KINDS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={f.kind === k.id} className={`chip ${f.kind === k.id ? 'on' : ''}`} onClick={() => set('kind', k.id)}>{k.label}</button>)}
        </div>
        <Input label="Código" value={f.code} onChange={(e) => { setCodeTouched(true); set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)) }} error={codeErr}
          hint={isNew || converting ? 'Vai no link e no QR Code. Sugerido pelo nome; pode trocar.' : 'Trocar o código invalida os QR Codes já impressos.'} />
        <div className="row-fields">
          <Input label="Quem recebe" placeholder="Ex.: Marcos" value={f.contact} onChange={(e) => set('contact', e.target.value)} hint="Quem indica de verdade: vendedor, atendente" />
          <Input label="WhatsApp" type="tel" inputMode="tel" placeholder={PHONE_PLACEHOLDER} value={f.phone} onChange={(e) => set('phone', phoneMask(e.target.value))} />
        </div>
        <div className="row-fields">
          <Input label="Chave Pix" placeholder="CPF, celular ou e-mail" value={f.pix} onChange={(e) => set('pix', e.target.value)} />
          <Input label="Onde fica" placeholder="Ex.: Justinópolis" value={f.area} onChange={(e) => set('area', e.target.value)} />
        </div>
        <Button block onClick={save}>{converting ? 'Fechar parceria e gerar o QR Code' : isNew ? 'Cadastrar parceiro' : 'Salvar'}</Button>
      </div>
    </Sheet>
  )
}
