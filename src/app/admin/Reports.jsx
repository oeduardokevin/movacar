import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { Download, Sparkles, Wallet, Scale, Receipt, Timer, Gauge, Clock3, TrendingUp, CreditCard, Users, X, Megaphone, Compass } from 'lucide-react'
import { useStore, clientById, sizeInfo } from '../../lib/store'
import { money, money0, today, addDays, dateShort, monthName, fromISODate, minutesLabel, csvMoney } from '../../lib/format'
import { SIZES, ALL_METHODS, ORIGINS, AD_CATEGORY, sizeKey } from '../../config'
import { clientOrigin } from '../../lib/origin'
import { Segmented, Select, Button, Empty } from '../../components/ui'
import { BarChart, HBars } from '../../components/charts'
import { monthKey, sumBy, Stat, useBookingActions } from './shared'
import { downloadCSV } from './Clients'

const PERIODS = [
  { value: 'hoje', label: 'Hoje' }, { value: '7', label: '7 dias' }, { value: 'mes', label: 'Este mês' },
  { value: 'anterior', label: 'Mês passado' }, { value: '90', label: '90 dias' },
]
const hhmm = (iso) => { if (!iso) return '–'; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

function range(period, t) {
  const m = monthKey(t)
  if (period === 'hoje') return [t, t]
  if (period === '7') return [addDays(t, -6), t]
  if (period === 'mes') return [`${m}-01`, t]
  if (period === 'anterior') { const end = addDays(`${m}-01`, -1); return [`${monthKey(end)}-01`, end] }
  return [addDays(t, -89), t]
}

export default function Reports() {
  const s = useStore()
  const t = today()
  const [period, setPeriod] = useState('mes')
  const [who, setWho] = useState('todos')
  const bk = useBookingActions()
  const [only, setOnly] = useState(null) // null | 'cronometradas' | 'receber' | forma de pagamento
  const tableRef = useRef(null)
  const goTable = (f = null) => { setOnly(f); requestAnimationFrame(() => { tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); tableRef.current?.classList.remove('flash'); void tableRef.current?.offsetWidth; tableRef.current?.classList.add('flash') }) }
  const [from, to] = range(period, t)
  const inR = (d) => d >= from && d <= to

  const r = useMemo(() => {
    const byWho = (b) => who === 'todos' || (who === 'equipe' ? !b.partnerId : b.partnerId === who)
    const bks = s.bookings.filter((b) => inR(b.date) && byWho(b))
    const done = bks.filter((b) => b.status === 'concluido')
    const cancel = bks.filter((b) => b.status === 'cancelado').length
    const ids = new Set(done.map((b) => b.id))
    const tx = s.transactions.filter((x) => inR(x.date))
    const txJob = tx.filter((x) => (who === 'todos' ? true : x.bookingId && ids.has(x.bookingId)))
    const received = sumBy(txJob.filter((x) => x.type === 'entrada'), (x) => x.amount)
    const fees = sumBy(txJob.filter((x) => x.category === 'Taxa de cartão'), (x) => x.amount)
    const payouts = sumBy(txJob.filter((x) => x.category === 'Repasse a parceiro'), (x) => x.amount)
    const expenses = who === 'todos' ? sumBy(tx.filter((x) => x.type === 'saida' && x.category !== 'Taxa de cartão' && x.category !== 'Repasse a parceiro'), (x) => x.amount) : 0
    const products = who === 'todos' ? sumBy(tx.filter((x) => x.type === 'saida' && x.category === 'Produtos'), (x) => x.amount) : 0
    const billed = sumBy(done, (b) => b.total)
    const timed = done.filter((b) => Number(b.workMinutes) > 0)
    const work = sumBy(timed, (b) => b.workMinutes)
    const net = received - fees - payouts - expenses
    // tempo real x estimado por porte
    const bySize = SIZES.map((z) => {
      const l = timed.filter((b) => sizeKey(b.size) === z.id)
      return { id: z.id, name: z.name, est: z.minutes, n: l.length, avg: l.length ? Math.round(sumBy(l, (b) => b.workMinutes) / l.length) : null }
    })
    // por dia
    const days = []
    const span = Math.round((fromISODate(to) - fromISODate(from)) / 864e5) + 1
    for (let i = 0; i < span; i++) {
      const d = addDays(from, i)
      const dl = tx.filter((x) => x.date === d)
      const dd = fromISODate(d)
      days.push({
        label: span > 31 ? `${dd.getDate()}/${dd.getMonth() + 1}` : String(dd.getDate()),
        full: `${dateShort(d)} · ${monthName(dd.getMonth(), true)}`,
        entrada: sumBy(dl.filter((x) => x.type === 'entrada' && (who === 'todos' || ids.has(x.bookingId))), (x) => x.amount),
        saida: who === 'todos' ? sumBy(dl.filter((x) => x.type === 'saida'), (x) => x.amount) : sumBy(dl.filter((x) => x.type === 'saida' && ids.has(x.bookingId)), (x) => x.amount),
      })
    }
    const byMethod = ALL_METHODS.map((mth) => ({ label: mth, value: sumBy(txJob.filter((x) => x.type === 'entrada' && x.method === mth), (x) => x.amount) })).filter((x) => x.value > 0)
    // por responsável
    const teams = [{ id: null, name: 'Equipe própria' }, ...s.partners.map((p) => ({ id: p.id, name: p.name }))]
      .map((p) => {
        const l = done.filter((b) => (p.id ? b.partnerId === p.id : !b.partnerId))
        const tl = l.filter((b) => Number(b.workMinutes) > 0)
        return { ...p, n: l.length, billed: sumBy(l, (b) => b.total), payout: sumBy(s.transactions.filter((x) => x.category === 'Repasse a parceiro' && l.some((b) => b.id === x.bookingId)), (x) => x.amount), avg: tl.length ? Math.round(sumBy(tl, (b) => b.workMinutes) / tl.length) : null }
      }).filter((p) => p.n > 0)
    // De onde vêm os clientes. "Cliente novo" = a primeira lavagem (não cancelada) dele cai no período.
    const live = s.bookings.filter((b) => b.status !== 'cancelado')
    const firstDate = new Map()
    live.forEach((b) => { const d = firstDate.get(b.clientId); if (!d || b.date < d) firstDate.set(b.clientId, b.date) })
    const originOf = new Map(s.clients.map((c) => [c.id, clientOrigin(s, c) || 'nao']))
    const periodBks = live.filter((b) => inR(b.date) && byWho(b))
    const origins = [...ORIGINS, { id: 'nao', short: 'Não informado' }].map((o) => {
      const l = periodBks.filter((b) => (originOf.get(b.clientId) || 'nao') === o.id)
      const fresh = new Set(l.filter((b) => firstDate.get(b.clientId) === b.date).map((b) => b.clientId))
      return { id: o.id, label: o.short, bookings: l.length, fresh: fresh.size, billed: sumBy(l.filter((b) => b.status === 'concluido'), (b) => b.total) }
    }).filter((o) => o.bookings > 0)
    const adSpend = sumBy(tx.filter((x) => x.type === 'saida' && x.category === AD_CATEGORY), (x) => x.amount)
    const ad = origins.find((o) => o.id === 'anuncio') || { bookings: 0, fresh: 0, billed: 0 }
    return { bks, done, cancel, received, fees, payouts, expenses, products, billed, timed, work, net, bySize, days, byMethod, teams, origins, adSpend, ad }
  }, [s, from, to, who]) // eslint-disable-line

  const avg = r.timed.length ? Math.round(r.work / r.timed.length) : null
  const perHour = r.work ? (r.billed / (r.work / 60)) : 0
  const ticket = r.done.length ? r.billed / r.done.length : 0
  const maxMin = Math.max(1, ...r.bySize.map((x) => Math.max(x.avg || 0, x.est)))
  const allRows = r.done.slice().sort((a, b) => (a.date + a.start < b.date + b.start ? 1 : -1))
  const rows = allRows.filter((b) => !only || (only === 'cronometradas' ? b.workMinutes : only === 'receber' ? b.payment?.status !== 'pago' : b.payment?.status === 'pago' && b.payment.method === only))
  const pending = allRows.filter((b) => b.payment?.status !== 'pago').length

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Relatórios</h1><p>Quanto entrou, quanto sobrou e quanto tempo cada lavagem levou.</p></div>
        <Button variant="ghost" size="sm" icon={Download} onClick={() => downloadCSV([['Data', 'Horário', 'Cliente', 'Porte', 'Responsável', 'Saída', 'Chegada', 'Início', 'Fim', 'Minutos de serviço', 'Valor', 'Forma', 'Taxa cartão'],
          ...rows.map((b) => [b.date, b.start, clientById(s, b.clientId)?.name || '', sizeInfo(b.size).name, b.partnerId ? s.partners.find((p) => p.id === b.partnerId)?.name || 'Parceiro' : 'Equipe própria', hhmm(b.departedAt), hhmm(b.arrivedAt), hhmm(b.startedAt), hhmm(b.finishedAt), b.workMinutes ?? '', csvMoney(b.total), b.payment?.status === 'pago' ? b.payment.method : 'A receber', csvMoney(b.payment?.fee)])], `relatorio-${from}-a-${to}.csv`)}>Exportar</Button>
      </div>

      <div className="report-filters">
        <Segmented options={PERIODS} value={period} onChange={setPeriod} label="Período" />
        <Select aria-label="Responsável" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="todos">Todos</option>
          <option value="equipe">Equipe própria</option>
          {s.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </div>

      <div className="stats">
        <Stat onClick={() => goTable(null)} hint="Ver a lista de lavagens" icon={Sparkles} label="Lavagens feitas" value={r.done.length} sub={r.cancel ? `${r.cancel} cancelada(s)` : 'nenhuma cancelada'} />
        <Stat onClick={pending ? () => goTable('receber') : undefined} to={pending ? undefined : '/app/financeiro?ver=entradas'} hint={pending ? 'Ver as lavagens que faltam receber' : 'Abrir as entradas no financeiro'} icon={Wallet} label="Recebido" value={money0(r.received)} sub={pending ? `faturado ${money0(r.billed)} · ${pending} a receber` : `faturado ${money0(r.billed)}`} />
        <Stat to={who === 'todos' ? '/app/gastos' : '/app/financeiro?ver=saidas'} hint="Abrir os gastos" icon={Receipt} label={`Taxas + repasses${who === 'todos' ? ' + gastos' : ''}`} value={money0(r.fees + r.payouts + r.expenses)} sub={`cartão ${money0(r.fees)} · parceiros ${money0(r.payouts)}`} />
        <Stat hl to="/app/financeiro" hint="Abrir o financeiro" icon={Scale} label={who === 'todos' ? 'Lucro líquido' : 'Resultado das lavagens'} value={money0(r.net)} sub={r.received ? `margem ${Math.round((r.net / r.received) * 100)}%` : '—'} />
      </div>
      <div className="stats">
        <Stat onClick={() => goTable(null)} hint="Ver o valor de cada lavagem" icon={TrendingUp} label="Ticket médio" value={money0(ticket)} />
        <Stat onClick={() => goTable('cronometradas')} active={only === 'cronometradas'} hint="Ver só as lavagens cronometradas" icon={Timer} label="Tempo médio de serviço" value={minutesLabel(avg)} sub={`${r.timed.length} de ${r.done.length} lavagens cronometradas`} />
        <Stat onClick={() => goTable('cronometradas')} hint="Ver só as lavagens cronometradas" icon={Clock3} label="Tempo total lavando" value={minutesLabel(r.work)} />
        <Stat onClick={() => goTable('cronometradas')} hint="Ver só as lavagens cronometradas" icon={Gauge} label="Faturamento por hora" value={r.work ? money0(perHour) : '—'} sub="de serviço" />
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Dia a dia</h2>
          <div className="legend-row"><span><i style={{ background: 'var(--viz-in)' }} />Entradas</span><span><i style={{ background: 'var(--viz-out)' }} />Saídas</span></div>
        </div>
        <BarChart data={r.days} series={[{ key: 'entrada', label: 'Entradas', color: 'var(--viz-in)' }, { key: 'saida', label: 'Saídas', color: 'var(--viz-out)' }]} format={(v) => money0(v)} height={230} labelEvery={r.days.length > 31 ? 7 : r.days.length > 14 ? 3 : 1} ariaLabel="Entradas e saídas por dia no período" />
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><h2>Tempo real × previsto por categoria</h2></div>
          <div className="time-bars">
            {r.bySize.map((z, k) => (
              <div key={z.id} className="tb-row">
                <span>{z.name}<small>{z.n} lavagem(ns)</small></span>
                <div className="tb-track" title={`Média prevista ${z.est} min`}>
                  <motion.i style={{ width: `${((z.avg || 0) / maxMin) * 100}%`, background: z.avg && z.avg > z.est ? 'var(--viz-out)' : 'var(--viz-in)' }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: k * 0.06, ease: [0.22, 1, 0.36, 1] }} />
                  <em style={{ left: `${(z.est / maxMin) * 100}%` }} aria-hidden="true" />
                </div>
                <b className="num">{z.avg ? minutesLabel(z.avg) : '—'}<small>previsto {z.est} min</small></b>
              </div>
            ))}
          </div>
          <p className="kpi-note" style={{ marginTop: 12 }}>A linha escura marca o tempo previsto para a categoria. Barra vermelha = passou do previsto.</p>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <div className="panel">
            <div className="panel-head"><h2><CreditCard aria-hidden="true" style={{ width: 18, verticalAlign: -3 }} /> Recebido por forma</h2></div>
            {r.byMethod.length ? <HBars items={r.byMethod} format={(v) => money0(v)} active={only} onPick={(m2) => goTable(only === m2 ? null : m2)} /> : <p className="muted">Sem pagamentos no período.</p>}
          </div>
          {who === 'todos' && (
            <div className="panel">
              <div className="panel-head"><h2>Custo de produtos</h2></div>
              <p style={{ fontSize: 15 }}><b className="num">{money(r.products)}</b> em produtos · <b className="num">{r.done.length ? money(r.products / r.done.length) : '—'}</b> por lavagem</p>
              <p className="kpi-note">Lance as compras em Gastos para este número ficar certo.</p>
              <Link to="/app/gastos" className="link-btn" style={{ display: 'inline-block', paddingLeft: 0 }}>Abrir Gastos</Link>
            </div>
          )}
        </div>
      </div>

      {who === 'todos' && (
        <div className="panel">
          <div className="panel-head"><h2><Compass aria-hidden="true" style={{ width: 18, verticalAlign: -3 }} /> De onde vêm os clientes</h2></div>
          <div className="stats" style={{ marginBottom: 14 }}>
            <Stat to="/app/gastos" hint="Lançar ou ver os gastos com anúncio" icon={Megaphone} label="Investido em anúncio" value={money0(r.adSpend)} sub={r.adSpend ? 'lançado em Gastos › Anúncios' : 'nada lançado no período'} />
            <Stat icon={Sparkles} label="Agendamentos do anúncio" value={r.ad.bookings} sub={`${r.ad.fresh} cliente(s) novo(s)`} />
            <Stat hl icon={Receipt} label="Custo por agendamento" value={r.adSpend && r.ad.bookings ? money(r.adSpend / r.ad.bookings) : '—'} sub="anúncio ÷ agendamentos do anúncio" />
            <Stat icon={Users} label="Custo por cliente novo" value={r.adSpend && r.ad.fresh ? money(r.adSpend / r.ad.fresh) : '—'} sub={r.ad.billed ? `retorno: ${money0(r.ad.billed)} em lavagens feitas` : 'do anúncio'} />
          </div>
          {r.origins.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Como conheceu</th><th className="r">Agendamentos</th><th className="r">Clientes novos</th><th className="r">Faturado (feitas)</th></tr></thead>
                <tbody>{r.origins.map((o) => <tr key={o.id}><td>{o.label}</td><td className="r num">{o.bookings}</td><td className="r num">{o.fresh}</td><td className="r num">{money(o.billed)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="muted">Nenhum agendamento no período.</p>}
          <p className="kpi-note" style={{ marginTop: 12 }}>
            {r.adSpend ? 'O custo usa o que foi lançado em Gastos › Anúncios no período.' : 'Para ver o custo por agendamento, lance em Gastos › Anúncios o valor gasto no Gerenciador de Anúncios (uma vez por semana basta).'}
            {' '}A origem vem do “Como conheceu?” do agendamento ou da ficha do cliente.
          </p>
        </div>
      )}

      {r.teams.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h2><Users aria-hidden="true" style={{ width: 18, verticalAlign: -3 }} /> Por responsável</h2></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Quem lavou</th><th className="r">Lavagens</th><th className="r">Faturado</th><th className="r">Repasse</th><th className="r">Tempo médio</th></tr></thead>
              <tbody>{r.teams.map((p) => <tr key={p.id || 'eq'} tabIndex={0} title="Ver só este responsável" onClick={() => setWho(p.id || 'equipe')} onKeyDown={(e) => { if (e.key === 'Enter') setWho(p.id || 'equipe') }}><td>{p.name}</td><td className="r num">{p.n}</td><td className="r num">{money(p.billed)}</td><td className="r num">{p.id ? money(p.payout) : '—'}</td><td className="r num">{minutesLabel(p.avg)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}

      <div className="panel anchor" ref={tableRef}>
        <div className="panel-head"><h2>Lavagens e tempos</h2>
          {only && <button type="button" className="filter-chip" onClick={() => setOnly(null)} aria-label="Remover filtro">{only === 'cronometradas' ? 'Só cronometradas' : only === 'receber' ? 'Só a receber' : `Pagas em ${only}`}<X aria-hidden="true" /></button>}
        </div>
        {rows.length === 0 ? <Empty icon={Timer} title="Nenhuma lavagem concluída no período" text="Use o Modo Rua para registrar saída, chegada, início e fim. Os tempos aparecem aqui." /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Dia</th><th>Cliente</th><th>Porte</th><th>Início → fim</th><th className="r">Serviço</th><th className="r">Valor</th><th>Pagamento</th></tr></thead>
              <tbody>
                {rows.slice(0, 100).map((b) => (
                  <tr key={b.id} tabIndex={0} onClick={() => bk.open(b.id)} onKeyDown={(e) => { if (e.key === 'Enter') bk.open(b.id) }} {...bk.bind(b)}>
                    <td className="num">{dateShort(b.date)} {b.start}</td>
                    <td>{clientById(s, b.clientId)?.name || 'Cliente'}</td>
                    <td>{sizeInfo(b.size).name}</td>
                    <td className="num">{b.startedAt ? `${hhmm(b.startedAt)} → ${hhmm(b.finishedAt)}` : '—'}</td>
                    <td className="r num">{b.workMinutes ? minutesLabel(b.workMinutes) : '—'}</td>
                    <td className="r num">{money(b.total)}</td>
                    <td><span className={`pill ${b.payment?.status === 'pago' ? 'good' : 'sun'}`}>{b.payment?.status === 'pago' ? b.payment.method : 'A receber'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {bk.sheets}
    </div>
  )
}
