// =====================================================================
//  Painel › Planos mensais: assinantes, receita recorrente, horário fixo
//  e as lavagens do mês geradas a partir do horário fixo.
// =====================================================================
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Repeat, CircleDollarSign, Users, Hourglass, MessageCircle, CalendarPlus, XCircle, PauseCircle, PlayCircle, Copy, ExternalLink, Settings } from 'lucide-react'
import { useStore, cancelSubscription, setSubscriptionStatus, generatePlanBookings, sizeInfo } from '../../lib/store'
import { SUB_STATUS, WEEKDAY_NAMES, mrr, plansOf, FREQ_IDS } from '../../lib/plans'
import { SIZES } from '../../config'
import { money, money0, dateShort, km as fmtKm, phoneMask } from '../../lib/format'
import { Button, Segmented, Sheet, Avatar, Empty, CountUp, useToast } from '../../components/ui'
import { Stat, waLink, sumBy } from './shared'
import '../client/plan.css'
import { copyText } from '../../components/CodeChip'
import { appHref } from '../../lib/hosts'
import { firstName } from '../../lib/followups'

const cap = (t) => String(t || '').replace(/^./, (c) => c.toUpperCase())

export default function Plans() {
  const s = useStore()
  const toast = useToast()
  const [filter, setFilter] = useState('ativa')
  const [openId, setOpenId] = useState(null)
  const subs = useMemo(() => (s.subscriptions || []).slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), [s.subscriptions])
  const active = subs.filter((x) => x.status === 'ativa')
  const waiting = subs.filter((x) => x.status === 'aguardando_pagamento')
  const shown = filter === 'todas' ? subs : subs.filter((x) => x.status === filter)
  const sub = subs.find((x) => x.id === openId)
  const plans = plansOf(s.settings)
  const monthPaid = sumBy(s.transactions.filter((t) => t.category === 'Plano mensal' && t.date?.slice(0, 7) === new Date().toISOString().slice(0, 7)), (t) => t.amount)
  const link = appHref('/plano')

  const gen = (id) => {
    const r = generatePlanBookings(id)
    toast(r.created ? `${r.created} ${r.created === 1 ? 'lavagem criada' : 'lavagens criadas'} na agenda.${r.conflicts.length ? ` ${r.conflicts.length} com conflito de horário: ${r.conflicts.map(dateShort).join(', ')}.` : ''}`
      : r.conflicts.length ? `Horário ocupado em ${r.conflicts.map(dateShort).join(', ')}. Marque manualmente.` : 'As lavagens dos próximos 31 dias já estão na agenda.')
  }
  const cancel = async (x) => {
    try { await cancelSubscription(x.id); toast(`Plano de ${firstName(x.name)} cancelado. A cobrança no Mercado Pago foi interrompida.`) } catch (e) { toast(e.message) }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Planos mensais</h1><p>Quinzenal ({money0(Math.min(...Object.values(plans.freqs.quinzenal.prices)))}+) e semanal ({money0(Math.min(...Object.values(plans.freqs.semanal.prices)))}+), cobrados todo mês pelo Mercado Pago.</p></div>
        <div className="page-actions">
          <Button variant="ghost" icon={Copy} onClick={async () => toast((await copyText(link)) ? 'Link da página de planos copiado.' : link)}>Copiar link</Button>
          <Button icon={ExternalLink} href={link} target="_blank" rel="noopener">Ver página</Button>
        </div>
      </div>

      <div className="stats">
        <Stat hl icon={Repeat} label="Receita recorrente" value={<CountUp value={mrr(subs)} format={(v) => money0(Math.round(v))} />} sub={`${active.length} ${active.length === 1 ? 'plano ativo' : 'planos ativos'}`} />
        <Stat icon={CircleDollarSign} label="Recebido no mês" value={<CountUp value={monthPaid} format={(v) => money0(Math.round(v))} />} sub="Pagamentos do Mercado Pago" to="/app/financeiro?ver=entradas" />
        <Stat icon={Hourglass} label="Aguardando pagamento" value={waiting.length} sub={waiting.length ? 'Chame no WhatsApp' : 'Nenhum'} onClick={() => setFilter('aguardando_pagamento')} active={filter === 'aguardando_pagamento'} />
        <Stat icon={Users} label="Lavagens por mês" value={sumBy(active, (x) => x.visits)} sub="Horários fixos reservados" />
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Assinantes</h2>
          <Segmented value={filter} onChange={setFilter} options={[['ativa', 'Ativos'], ['aguardando_pagamento', 'Aguardando'], ['pausada', 'Pausados'], ['cancelada', 'Cancelados'], ['todas', 'Todos']].map(([value, label]) => ({ value, label }))} />
        </div>
        {!shown.length ? (
          <Empty icon={Repeat} title={filter === 'ativa' ? 'Nenhum plano ativo ainda' : 'Nada por aqui'} text="Mande o link da página de planos para os clientes que lavam com frequência."
            action={<Button variant="ghost" icon={Copy} onClick={async () => toast((await copyText(link)) ? 'Link copiado.' : link)}>Copiar link dos planos</Button>} />
        ) : (
          <div className="list">
            {shown.map((x) => (
              <button key={x.id} type="button" className="li" onClick={() => setOpenId(x.id)}>
                <Avatar name={x.name} />
                <div className="li-main"><b className="truncate">{x.name}</b><small>{x.freqLabel} · {sizeInfo(x.size).name} · {cap(WEEKDAY_NAMES[x.weekday])} {x.start}{x.km != null ? ` · ${fmtKm(x.km)}` : ''}</small></div>
                <div className="li-side"><b className="num">{money(x.monthly)}</b><span className={`pill ${SUB_STATUS[x.status]?.tone || ''}`}>{SUB_STATUS[x.status]?.label || x.status}</span></div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Tabela de preços</h2><Link to="/app/config"><Settings aria-hidden="true" style={{ width: 14, verticalAlign: -2 }} /> Ajustar em Configurações</Link></div>
        <div className="pl-table-wrap">
        <table className="pl-table">
          <thead><tr><th>Porte</th>{FREQ_IDS.map((f) => <th key={f}>{plans.freqs[f].label}<small> · {plans.freqs[f].visits}/mês</small></th>)}</tr></thead>
          <tbody>
            {SIZES.map((x) => x.id).map((k) => (
              <tr key={k}><td>{sizeInfo(k).name}</td>{FREQ_IDS.map((f) => <td key={f} className="num">{money0(plans.freqs[f].prices[k])}<small className="muted"> ({money0(plans.freqs[f].prices[k] / plans.freqs[f].visits)}/lavagem)</small></td>)}</tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Deslocamento à parte: {s.settings.freeKm} km grátis, depois {money(s.settings.feePerKm)} por km, por visita. Plano até {plans.maxKm} km.</p>
      </div>

      <Sheet open={Boolean(sub)} onClose={() => setOpenId(null)} title={sub ? sub.name : ''}>
        {sub && (
          <div className="pl-sheet">
            <p><span className={`pill ${SUB_STATUS[sub.status]?.tone || ''}`}>{SUB_STATUS[sub.status]?.label}</span> {sub.mpId ? <small className="muted">Mercado Pago · {sub.mpId}</small> : null}</p>
            <dl className="dn-list">
              <div><dt>Plano</dt><dd>{sub.freqLabel} · {sub.visits} lavagens/mês</dd></div>
              <div><dt>Carro</dt><dd>{sub.car?.model || 'Carro'} · {sizeInfo(sub.size).name}</dd></div>
              <div><dt>Horário fixo</dt><dd>{cap(WEEKDAY_NAMES[sub.weekday])} às {sub.start}</dd></div>
              <div><dt>Endereço</dt><dd>{[sub.address?.street, sub.address?.number, sub.address?.district].filter(Boolean).join(', ')}{sub.km != null ? ` · ${fmtKm(sub.km)}` : ''}</dd></div>
              <div><dt>Plano</dt><dd className="num">{money(sub.price)}</dd></div>
              <div><dt>Deslocamento</dt><dd className="num">{sub.fee ? `${money(sub.feeVisit)} × ${sub.visits} = ${money(sub.fee)}` : 'Grátis'}</dd></div>
              {sub.firstDiscount > 0 && <div><dt>1º mês</dt><dd className="num">− {money(sub.firstDiscount)} (boas-vindas)</dd></div>}
              <div className="dn-total"><dt>Mensalidade</dt><dd className="num">{money(sub.monthly)}</dd></div>
              <div><dt>WhatsApp</dt><dd>{phoneMask(sub.phone)}</dd></div>
              {sub.email && <div><dt>E-mail</dt><dd>{sub.email}</dd></div>}
            </dl>
            {sub.payments?.length > 0 && (
              <>
                <h3 className="nb-h">Pagamentos</h3>
                <ul className="nb-list">{sub.payments.slice().reverse().map((p) => <li key={p.id} className="nb-item" style={{ gridTemplateColumns: '1fr auto' }}><span>{dateShort(String(p.date || p.at).slice(0, 10))}</span><b className="num">{money(p.amount)}</b></li>)}</ul>
              </>
            )}
            <div className="pl-sheet-actions">
              <Button variant="whats" icon={MessageCircle} href={waLink(sub.phone, `Oi, ${firstName(sub.name)}! Aqui é da Movacar.`)} target="_blank" rel="noopener">WhatsApp</Button>
              {sub.status === 'ativa' && <Button icon={CalendarPlus} onClick={() => gen(sub.id)}>Gerar lavagens do mês</Button>}
              {sub.status === 'ativa' && <Button variant="ghost" icon={PauseCircle} onClick={() => { setSubscriptionStatus(sub.id, 'pausada'); toast('Plano pausado no painel. A cobrança no Mercado Pago continua até cancelar.') }}>Pausar</Button>}
              {(sub.status === 'pausada' || (sub.status === 'aguardando_pagamento' && !sub.mpId)) && <Button variant="ghost" icon={PlayCircle} onClick={() => { setSubscriptionStatus(sub.id, 'ativa'); toast('Plano marcado como ativo.') }}>Marcar como ativo</Button>}
              {sub.status !== 'cancelada' && <Button variant="ghost" className="danger" icon={XCircle} onClick={() => cancel(sub)}>Cancelar plano</Button>}
            </div>
            <small className="muted">“Gerar lavagens do mês” cria na agenda as visitas dos próximos 31 dias no horário fixo, já marcadas como pagas pelo plano. Dias com o horário ocupado ficam de fora e aparecem no aviso.</small>
          </div>
        )}
      </Sheet>
    </div>
  )
}
