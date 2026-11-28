import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { CalendarPlus, Car, CircleDollarSign, Wallet, TrendingUp, TrendingDown, Hourglass, Sparkles, Handshake, Info, ChevronRight, ShoppingCart, Calculator } from 'lucide-react'
import { useStore, clientById, sizeInfo, clearDemo, STATUS, myProducts, needsBuying } from '../../lib/store'
import { sortByDateTime } from '../../lib/schedule'
import { money, money0, today, addDays, dateShort, weekday, dateLong, relDay, pct } from '../../lib/format'
import { Button, StatusPill, CountUp, Empty, ThemeToggle, useToast } from '../../components/ui'
import NotifBell from '../../components/NotifBell'
import { BarChart } from '../../components/charts'
import { NewBookingSheet, Stat, useBookingActions, monthKey, sumBy } from './shared'
import { openPriceCalc } from '../../components/PriceCalc'

export default function Dashboard() {
  const s = useStore()
  const toBuy = myProducts(s).filter(needsBuying)
  const toast = useToast()
  const navigate = useNavigate()
  const bk = useBookingActions()
  const [newOpen, setNewOpen] = useState(false)
  const t = today()
  const m = monthKey(t)
  const prevM = monthKey(addDays(`${m}-01`, -1))
  const active = s.bookings.filter((b) => b.status !== 'cancelado')
  const todayList = active.filter((b) => b.date === t).sort(sortByDateTime)
  const inMonth = s.transactions.filter((x) => monthKey(x.date) === m)
  const inPrev = s.transactions.filter((x) => monthKey(x.date) === prevM)
  const revenue = sumBy(inMonth.filter((x) => x.type === 'entrada'), (x) => x.amount)
  const revenuePrev = sumBy(inPrev.filter((x) => x.type === 'entrada'), (x) => x.amount)
  const expenses = sumBy(inMonth.filter((x) => x.type === 'saida'), (x) => x.amount)
  const receivable = active.filter((b) => b.status === 'concluido' && b.payment.status !== 'pago')
  const trend = revenuePrev ? Math.round(((revenue - revenuePrev) / revenuePrev) * 100) : null
  const week = active.filter((b) => b.date > t && b.date <= addDays(t, 7)).sort(sortByDateTime)
  const newApps = s.applications.filter((a) => a.status === 'nova').length

  const chart = useMemo(() => {
    const out = []
    for (let i = 29; i >= 0; i--) {
      const d = addDays(t, -i)
      out.push({ label: String(Number(d.slice(8))), full: `${weekday(d, true)}, ${dateShort(d)}`, entrada: sumBy(s.transactions.filter((x) => x.date === d && x.type === 'entrada'), (x) => x.amount) })
    }
    return out
  }, [s.transactions, t])

  const split = s.settings.split
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const car = (b) => clientById(s, b.clientId)?.cars?.find((c) => c.id === b.carId)

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{greet}, equipe</h1><p>{dateLong(t).replace(/^./, (c) => c.toUpperCase())} · {todayList.length} {todayList.length === 1 ? 'lavagem' : 'lavagens'} hoje</p></div>
        <div className="page-actions">
          <div className="dash-tools" aria-label="Avisos e tema"><NotifBell className="dash-bell" /><ThemeToggle /></div>
          <Button variant="ghost" icon={Calculator} onClick={openPriceCalc}>Calcular valor</Button><Button icon={CalendarPlus} onClick={() => setNewOpen(true)}>Novo agendamento</Button></div>
      </div>

      {toBuy.length > 0 && (
        <Link to="/app/estoque" className="banner aqua" style={{ textDecoration: 'none' }}>
          <ShoppingCart aria-hidden="true" />
          <span className="grow"><b>{toBuy.length} {toBuy.length === 1 ? 'produto para comprar' : 'produtos para comprar'}:</b> {toBuy.slice(0, 3).map((p) => p.name).join(', ')}{toBuy.length > 3 ? ` e mais ${toBuy.length - 3}` : ''}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      )}
      {s.demo && (
        <div className="banner"><Info aria-hidden="true" /><span className="grow">Você está vendo <b>dados de exemplo</b> para testar o painel. Quando for começar de verdade, apague-os.</span><Button size="sm" variant="ghost" onClick={() => { clearDemo(); toast('Dados de exemplo apagados.') }}>Apagar exemplos</Button></div>
      )}
      {newApps > 0 && (
        <Link to="/app/equipe" className="banner aqua" style={{ textDecoration: 'none' }}><Handshake aria-hidden="true" /><span className="grow"><b>{newApps} {newApps === 1 ? 'novo candidato' : 'novos candidatos'}</b> a parceiro esperando resposta.</span><ChevronRight aria-hidden="true" /></Link>
      )}

      <div className="stats">
        <Stat hl to="/app/financeiro?ver=entradas" hint="Ver as entradas do mês" icon={CircleDollarSign} label="Faturamento do mês"
          value={<CountUp value={revenue} format={(v) => money0(Math.round(v))} />}
          sub={<>{trend != null ? <span className={`trend ${trend >= 0 ? 'up' : 'down'}`}>{trend >= 0 ? <TrendingUp style={{ width: 14 }} /> : <TrendingDown style={{ width: 14 }} />}{trend >= 0 ? '+' : ''}{trend}%</span> : null} vs. mês passado</>} />
        <Stat to="/app/relatorios" hint="Abrir o relatório do mês" icon={Wallet} label="Lucro do mês" value={<CountUp value={revenue - expenses} format={(v) => money0(Math.round(v))} />} sub={`Gastos: ${money0(expenses)}`} />
        <Stat to="/app/financeiro?ver=receber" hint="Ver as lavagens que faltam receber" icon={Hourglass} label="A receber" value={<CountUp value={sumBy(receivable, (b) => b.total)} format={(v) => money0(Math.round(v))} />} sub={`${receivable.length} ${receivable.length === 1 ? 'lavagem concluída' : 'lavagens concluídas'}`} />
        <Stat to={`/app/agenda?visao=dia&data=${t}`} hint="Abrir a agenda de hoje" icon={Car} label="Hoje" value={todayList.length} sub={`Previsto ${money0(sumBy(todayList, (b) => b.total))}`} />
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><h2>Hoje</h2><Link to="/app/agenda">Abrir agenda</Link></div>
          {todayList.length === 0 ? <Empty icon={Sparkles} title="Dia livre" text="Nenhuma lavagem marcada para hoje." /> : (
            <div className="list">
              {todayList.map((b, k) => {
                const c = clientById(s, b.clientId)
                return (
                  <motion.button key={b.id} type="button" className="li" onClick={() => bk.open(b.id)} {...bk.bind(b)} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: k * 0.05 }}>
                    <span className="time-chip"><b className="num">{b.start}</b><small>{b.minutes} min</small></span>
                    <div className="li-main"><b className="truncate">{c?.name || 'Cliente removido'}</b><small className="truncate">{car(b)?.model || 'Carro'} · {sizeInfo(b.size).name} · {b.address.district}</small></div>
                    <div className="li-side"><StatusPill status={b.status} /><small className="num">{money(b.total)}</small></div>
                  </motion.button>
                )
              })}
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Próximos 7 dias</h2><Link to="/app/agenda?visao=semana" className="pill neutral num" title="Abrir a semana na agenda" style={{ textDecoration: 'none', padding: '0 10px' }}>{week.length}</Link></div>
          {week.length === 0 ? <p className="muted">Nada marcado para a semana.</p> : (
            <div className="list">
              {week.slice(0, 6).map((b) => (
                <button key={b.id} type="button" className="li" onClick={() => bk.open(b.id)} {...bk.bind(b)}>
                  <span className="time-chip"><b className="num">{dateShort(b.date)}</b><small>{weekday(b.date, true)} {b.start}</small></span>
                  <div className="li-main"><b className="truncate">{clientById(s, b.clientId)?.name || 'Cliente removido'}</b><small>{b.address.district}</small></div>
                  <b className="num">{money0(b.total)}</b>
                </button>
              ))}
              {week.length > 6 && <Link to="/app/agenda" className="link-btn" style={{ paddingTop: 12 }}>Ver todos ({week.length})</Link>}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><h2>Recebido por dia · últimos 30 dias</h2><Link to="/app/financeiro">Financeiro</Link></div>
          <BarChart data={chart} series={[{ key: 'entrada', label: 'Recebido', color: 'var(--viz-in)' }]} format={(v) => money0(v)} labelEvery={5} ariaLabel="Recebimentos por dia nos últimos 30 dias" />
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Divisão sugerida do mês</h2></div>
          <p className="muted" style={{ fontSize: 14, marginBottom: 12 }}>Sobre o faturamento de {money0(revenue)}, depois de pagar os gastos de {money0(expenses)}.</p>
          <dl className="kv">
            <dt>Atendimento e agenda ({pct(split.attendance)})</dt><dd className="num">{money(revenue * split.attendance / 100)}</dd>
            <dt>Caixa da empresa ({pct(split.company)})</dt><dd className="num">{money(revenue * split.company / 100)}</dd>
            <dt>Para quem lavou</dt><dd className="num">{money(Math.max(0, revenue - expenses - revenue * (split.attendance + split.company) / 100))}</dd>
          </dl>
          <Link to="/app/config?secao=divisao" className="link-btn" style={{ display: 'inline-block', marginTop: 8, paddingLeft: 0 }}>Mudar os percentuais</Link>
        </div>
      </div>

      {bk.sheets}
      <NewBookingSheet open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  )
}
