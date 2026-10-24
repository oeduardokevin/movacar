import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Plus, Download, Trash2, ArrowDownLeft, ArrowUpRight, Hourglass, Scale, CalendarClock, Pencil, Copy, Eye, Undo2, X, CircleDollarSign } from 'lucide-react'
import { useStore, addTransaction, deleteTransaction, updateTransaction, clientById, registerPayment, undoPayment } from '../../lib/store'
import { money, money0, today, addDays, dateShort, monthName, fromISODate, parseBR, moneyText, csvMoney } from '../../lib/format'
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, ALL_METHODS } from '../../config'
import { Button, Segmented, Sheet, Input, MoneyInput, Select, IconButton, Empty, CountUp, useToast } from '../../components/ui'
import { BarChart, HBars } from '../../components/charts'
import { monthKey, sumBy, Stat, useBookingActions, useRowMenu } from './shared'
import { downloadCSV } from './Clients'

const plural = (n) => `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}`
const PERIODS = [{ value: 'mes', label: 'Este mês' }, { value: 'anterior', label: 'Mês passado' }, { value: '12m', label: '12 meses' }, { value: 'tudo', label: 'Tudo' }]

export default function Finance() {
  const s = useStore()
  const toast = useToast()
  const [period, setPeriod] = useState('mes')
  const [kind, setKind] = useState('todas')
  const [fc, setFc] = useState('mes') // previsão de caixa: mês ou ano
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState(null)
  const [pick, setPick] = useState({ cat: null, method: null, month: null })
  const bk = useBookingActions()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const listRef = useRef(null)
  const recvRef = useRef(null)
  const blankTx = { type: 'saida', category: 'Produtos', description: '', amount: '', date: today(), method: 'Pix' }
  const [f, setF] = useState(blankTx)
  const goTo = (ref) => requestAnimationFrame(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); ref.current?.classList.remove('flash'); void ref.current?.offsetWidth; ref.current?.classList.add('flash') })
  const showKind = (k) => { setKind(k); setPick((p) => ({ ...p, cat: null, method: null })); goTo(listRef) }
  // Vindo de um card do painel: ?ver=entradas | saidas | receber
  useEffect(() => {
    const v = params.get('ver')
    if (!v) return
    if (v === 'receber') goTo(recvRef)
    else if (v === 'entradas') showKind('entrada')
    else if (v === 'saidas') showKind('saida')
    setParams({}, { replace: true })
  }, []) // eslint-disable-line
  const t = today()
  const m = monthKey(t)
  const prev = monthKey(addDays(`${m}-01`, -1))
  const from12 = monthKey(addDays(`${m}-01`, -334))
  const inPeriod = (d) => pick.month ? monthKey(d) === pick.month.key : period === 'mes' ? monthKey(d) === m : period === 'anterior' ? monthKey(d) === prev : period === '12m' ? monthKey(d) >= from12 : true
  const tx = s.transactions.filter((x) => inPeriod(x.date)).sort((a, b) => (a.date < b.date ? 1 : -1))
  const inc = sumBy(tx.filter((x) => x.type === 'entrada'), (x) => x.amount)
  const out = sumBy(tx.filter((x) => x.type === 'saida'), (x) => x.amount)
  const receivable = s.bookings.filter((b) => b.status === 'concluido' && b.payment.status !== 'pago')

  // Previsão de caixa: lavagens ainda agendadas (não concluídas nem canceladas), pelo valor total de cada uma
  const yearKey = t.slice(0, 4)
  const scheduled = s.bookings.filter((b) => b.status !== 'concluido' && b.status !== 'cancelado')
  const forecast = useMemo(() => {
    const inRange = (d) => (fc === 'mes' ? monthKey(d) === m : String(d).slice(0, 4) === yearKey)
    const agenda = scheduled.filter((b) => inRange(b.date)).sort((a, b2) => (`${a.date} ${a.start || ''}` < `${b2.date} ${b2.start || ''}` ? -1 : 1))
    const pending = receivable.filter((b) => inRange(b.date))
    const received = sumBy(s.transactions.filter((x) => x.type === 'entrada' && inRange(x.date)), (x) => x.amount)
    const spent = sumBy(s.transactions.filter((x) => x.type === 'saida' && inRange(x.date)), (x) => x.amount)
    const sched = sumBy(agenda, (b) => b.total)
    const pend = sumBy(pending, (b) => b.total)
    return { agenda, sched, pend, pendN: pending.length, received, spent, total: received + pend + sched, balance: received + pend + sched - spent }
  }, [s.bookings, s.transactions, fc, m, yearKey]) // eslint-disable-line
  const yearBars = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const k = `${yearKey}-${String(i + 1).padStart(2, '0')}`
    return {
      key: k, label: monthName(i, true), full: `${monthName(i)} ${yearKey}`,
      recebido: sumBy(s.transactions.filter((x) => x.type === 'entrada' && monthKey(x.date) === k), (x) => x.amount),
      previsto: sumBy(scheduled.filter((b) => monthKey(b.date) === k), (b) => b.total) + sumBy(receivable.filter((b) => monthKey(b.date) === k), (b) => b.total),
    }
  }), [s.bookings, s.transactions, yearKey]) // eslint-disable-line
  const shown = tx.filter((x) => (kind === 'todas' || x.type === kind) && (!pick.cat || (x.type === 'saida' && x.category === pick.cat)) && (!pick.method || (x.type === 'entrada' && x.method === pick.method)))

  const monthly = useMemo(() => {
    const out2 = []
    const base = fromISODate(`${m}-01`)
    for (let i = 11; i >= 0; i--) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1)
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const l = s.transactions.filter((x) => monthKey(x.date) === k)
      out2.push({ key: k, label: monthName(d.getMonth(), true), full: `${monthName(d.getMonth())} ${d.getFullYear()}`, entrada: sumBy(l.filter((x) => x.type === 'entrada'), (x) => x.amount), saida: sumBy(l.filter((x) => x.type === 'saida'), (x) => x.amount) })
    }
    return out2
  }, [s.transactions, m])
  const byCat = EXPENSE_CATEGORIES.map((c) => ({ label: c, value: sumBy(tx.filter((x) => x.type === 'saida' && x.category === c), (x) => x.amount) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value)
  const byMethod = ALL_METHODS.map((p) => ({ label: p, value: sumBy(tx.filter((x) => x.type === 'entrada' && x.method === p), (x) => x.amount) })).filter((x) => x.value > 0)

  const save = () => {
    const amount = parseBR(f.amount)
    if (!amount || amount <= 0) return
    const data = { ...f, amount, description: f.description.trim() || f.category }
    if (editId) { updateTransaction(editId, data); toast('Lançamento atualizado.') }
    else { addTransaction(data); toast(f.type === 'saida' ? 'Gasto registrado.' : 'Entrada registrada.') }
    setOpen(false); setEditId(null); setF({ ...blankTx, type: f.type, category: f.category })
  }
  const newTx = (type) => { setEditId(null); setF({ ...blankTx, type, category: type === 'saida' ? 'Produtos' : 'Lavagem' }); setOpen(true) }
  const editTx = (x) => { setEditId(x.id); setF({ type: x.type, category: x.category, description: x.description || '', amount: moneyText(x.amount), date: x.date, method: x.method || 'Pix' }); setOpen(true) }
  const removeTx = (x) => { deleteTransaction(x.id); toast('Lançamento excluído.', { action: { label: 'Desfazer', onClick: () => addTransaction(x) } }) }
  const openTx = (x) => (x.bookingId && s.bookings.some((b) => b.id === x.bookingId) ? bk.open(x.bookingId) : x.bookingId ? null : editTx(x))
  const txMenu = useRowMenu((x) => {
    const linked = x.bookingId && s.bookings.find((b) => b.id === x.bookingId)
    const head = { title: x.description, sub: `${dateShort(x.date)} · ${x.category} · ${x.type === 'entrada' ? '+' : '−'} ${money(x.amount)}` }
    if (linked) return [head,
      { label: 'Ver a lavagem', icon: Eye, onSelect: () => bk.open(linked.id) },
      { label: 'Editar a lavagem', icon: Pencil, onSelect: () => bk.edit(linked.id) },
      x.type === 'entrada' && { divider: true },
      x.type === 'entrada' && { label: 'Desfazer este pagamento', icon: Undo2, danger: true, onSelect: () => { undoPayment(linked.id); toast('Pagamento desfeito. A lavagem voltou para "a receber".') } },
    ]
    return [head,
      !x.bookingId && { label: 'Editar lançamento', icon: Pencil, onSelect: () => editTx(x) },
      !x.bookingId && { label: 'Duplicar para hoje', icon: Copy, onSelect: () => { const { id, ...rest } = x; void id; addTransaction({ ...rest, date: today() }); toast('Lançamento duplicado.') } },
      x.type === 'saida' && !x.bookingId && { label: 'Abrir em Gastos', icon: ArrowUpRight, onSelect: () => navigate('/app/gastos') },
      { divider: true },
      { label: 'Excluir lançamento', icon: Trash2, danger: true, onSelect: () => removeTx(x) },
    ]
  })
  const receive = (b) => { const m = b.payment.method === 'Cartão' ? 'Crédito' : b.payment.method; registerPayment(b.id, m); toast(`Recebido ${money(b.total)} via ${m}.`, { action: { label: 'Desfazer', onClick: () => undoPayment(b.id) } }) }
  const filters = [
    pick.month && { label: `Mês: ${pick.month.full}`, clear: () => setPick((p) => ({ ...p, month: null })) },
    kind !== 'todas' && { label: kind === 'entrada' ? 'Só entradas' : 'Só saídas', clear: () => setKind('todas') },
    pick.cat && { label: `Categoria: ${pick.cat}`, clear: () => setPick((p) => ({ ...p, cat: null })) },
    pick.method && { label: `Forma: ${pick.method}`, clear: () => setPick((p) => ({ ...p, method: null })) },
  ].filter(Boolean)
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Financeiro</h1><p>Entradas, gastos e o que falta receber.</p></div>
        <div className="page-actions">
          <Button variant="ghost" size="sm" icon={Download} onClick={() => downloadCSV([['Data', 'Tipo', 'Categoria', 'Descrição', 'Forma', 'Valor'], ...tx.map((x) => [x.date, x.type, x.category, x.description, x.method, csvMoney(x.amount)])], 'financeiro.csv')}>Exportar</Button>
          <Button size="sm" icon={Plus} onClick={() => newTx('saida')}>Lançar gasto</Button>
          <Button size="sm" variant="ghost" icon={Plus} onClick={() => newTx('entrada')}>Entrada avulsa</Button>
        </div>
      </div>
      <Segmented options={PERIODS} value={pick.month ? '' : period} onChange={(v) => { setPeriod(v); setPick((p) => ({ ...p, month: null })) }} label="Período" />
      <div className="stats">
        <Stat onClick={() => showKind('entrada')} active={kind === 'entrada'} hint="Ver só as entradas" icon={ArrowDownLeft} iconStyle={{ color: 'var(--viz-in)' }} label="Entradas" value={<CountUp value={inc} format={(v) => money0(Math.round(v))} />} sub={plural(tx.filter((x) => x.type === 'entrada').length)} />
        <Stat onClick={() => showKind('saida')} active={kind === 'saida'} hint="Ver só as saídas" icon={ArrowUpRight} iconStyle={{ color: 'var(--viz-out)' }} label="Saídas" value={<CountUp value={out} format={(v) => money0(Math.round(v))} />} sub={plural(tx.filter((x) => x.type === 'saida').length)} />
        <Stat hl onClick={() => showKind('todas')} hint="Ver todos os lançamentos" icon={Scale} label="Saldo" value={<CountUp value={inc - out} format={(v) => money0(Math.round(v))} />} sub={`Margem ${inc ? Math.round(((inc - out) / inc) * 100) : 0}%`} />
        <Stat onClick={() => goTo(recvRef)} hint="Ver o que falta receber" icon={Hourglass} label="A receber" value={money0(sumBy(receivable, (b) => b.total))} sub={`${receivable.length} ${receivable.length === 1 ? 'lavagem' : 'lavagens'}`} />
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Previsão de caixa</h2><Segmented options={[{ value: 'mes', label: monthName(Number(m.slice(5)) - 1).replace(/^./, (c) => c.toUpperCase()) }, { value: 'ano', label: `Ano ${yearKey}` }]} value={fc} onChange={setFc} label="Período da previsão" /></div>
        <div className="stats">
          <Stat icon={CalendarClock} iconStyle={{ color: 'var(--viz-in)' }} label="Agendadas" value={money0(forecast.sched)} sub={`${forecast.agenda.length} ${forecast.agenda.length === 1 ? 'lavagem' : 'lavagens'} por fazer`} />
          <Stat icon={Hourglass} label="A receber" value={money0(forecast.pend)} sub={`${forecast.pendN} já ${forecast.pendN === 1 ? 'feita' : 'feitas'}, sem pagamento`} />
          <Stat icon={ArrowDownLeft} iconStyle={{ color: 'var(--viz-in)' }} label="Já recebido" value={money0(forecast.received)} sub={fc === 'mes' ? 'neste mês' : 'neste ano'} />
          <Stat hl icon={Scale} label="Entradas previstas" value={money0(forecast.total)} sub={`Saldo previsto ${money0(forecast.balance)}`} />
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Entradas previstas = recebido + a receber + agendadas, com o valor cheio de cada lavagem. O saldo previsto desconta só os gastos já lançados no período, não os que ainda vão acontecer. Lavagens canceladas não entram.</p>
        {fc === 'ano' ? (
          <>
            <div className="panel-head" style={{ marginTop: 18 }}><h3>Mês a mês em {yearKey}</h3>
              <div className="legend-row"><span><i style={{ background: 'var(--viz-in)' }} />Recebido</span><span><i style={{ background: 'var(--sun)' }} />Previsto</span></div>
            </div>
            <BarChart data={yearBars} series={[{ key: 'recebido', label: 'Recebido', color: 'var(--viz-in)' }, { key: 'previsto', label: 'Previsto (agendadas + a receber)', color: 'var(--sun)' }]} format={(v) => money0(v)} height={220} ariaLabel={`Recebido e previsto mês a mês em ${yearKey}`} />
          </>
        ) : (
          <>
            <div className="panel-head" style={{ marginTop: 18 }}><h3>Próximas lavagens do mês</h3></div>
            {forecast.agenda.length === 0 ? <p className="muted">Nenhuma lavagem agendada para este mês.</p> : (
              <div className="list">
                {forecast.agenda.slice(0, 8).map((b) => (
                  <div key={b.id} className="li" role="button" tabIndex={0} onClick={() => bk.open(b.id)} onKeyDown={(e) => { if (e.key === 'Enter') bk.open(b.id) }} {...bk.bind(b)}>
                    <span className="time-chip"><b className="num">{dateShort(b.date)}</b><small className="num">{b.start || ''}</small></span>
                    <div className="li-main"><b className="truncate">{clientById(s, b.clientId)?.name || 'Cliente removido'}</b><small className="num">{b.code}</small></div>
                    <b className="num">{money(b.total)}</b>
                  </div>
                ))}
              </div>
            )}
            {forecast.agenda.length > 8 && <p className="muted" style={{ paddingTop: 10, fontSize: 13 }}>Mostrando 8 de {forecast.agenda.length}. As demais estão na Agenda.</p>}
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Entradas e saídas por mês</h2>
          <div className="legend-row"><span><i style={{ background: 'var(--viz-in)' }} />Entradas</span><span><i style={{ background: 'var(--viz-out)' }} />Saídas</span></div>
        </div>
        <BarChart data={monthly} series={[{ key: 'entrada', label: 'Entradas', color: 'var(--viz-in)' }, { key: 'saida', label: 'Saídas', color: 'var(--viz-out)' }]} format={(v) => money0(v)} height={240} ariaLabel="Entradas e saídas nos últimos 12 meses" onPick={(d) => { setPick((p) => ({ ...p, month: p.month?.key === d.key ? null : { key: d.key, full: d.full } })); goTo(listRef) }} />
        <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Toque em um mês para ver só os lançamentos dele.</p>
      </div>

      <div className="grid-2">
        <div className="panel anchor" ref={listRef}>
          <div className="panel-head"><h2>Lançamentos</h2><Segmented options={[{ value: 'todas', label: 'Todos' }, { value: 'entrada', label: 'Entradas' }, { value: 'saida', label: 'Saídas' }]} value={kind} onChange={setKind} label="Tipo" /></div>
          {filters.length > 0 && (
            <div className="filter-chips" aria-label="Filtros aplicados">
              {filters.map((fl) => <button key={fl.label} type="button" className="filter-chip" onClick={fl.clear} aria-label={`Remover filtro ${fl.label}`}>{fl.label}<X aria-hidden="true" /></button>)}
              {filters.length > 1 && <button type="button" className="link-btn" onClick={() => { setKind('todas'); setPick({ cat: null, method: null, month: null }) }}>Limpar tudo</button>}
            </div>
          )}
          {shown.length === 0 ? <Empty title="Nada por aqui" text={filters.length ? 'Nenhum lançamento com esses filtros.' : 'Os pagamentos registrados nas lavagens e os gastos lançados aparecem aqui.'} /> : (
            <div className="list">
              <AnimatePresence initial={false}>
                {shown.slice(0, 60).map((x) => (
                  <motion.div key={x.id} className="li" role="button" tabIndex={0} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }}
                    onClick={() => openTx(x)} onKeyDown={(e) => { if (e.key === 'Enter') openTx(x) }} {...txMenu(x)}>
                    <span className="time-chip"><b className="num">{dateShort(x.date)}</b><small>{x.method}</small></span>
                    <div className="li-main"><b className="truncate">{x.description}</b><small>{x.category}</small></div>
                    <b className={`num ${x.type === 'entrada' ? 'in' : 'out'}`}>{x.type === 'entrada' ? '+' : '−'} {money(x.amount)}</b>
                    {!x.bookingId && <IconButton icon={Trash2} label="Excluir lançamento" onClick={(e) => { e.stopPropagation(); removeTx(x) }} />}
                  </motion.div>
                ))}
              </AnimatePresence>
              {shown.length > 60 && <p className="muted" style={{ paddingTop: 10, fontSize: 13 }}>Mostrando 60 de {shown.length}. Use Exportar para ver todos.</p>}
            </div>
          )}
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <div className="panel anchor" ref={recvRef}>
            <div className="panel-head"><h2>A receber</h2>{receivable.length > 0 && <span className="pill sun num">{money0(sumBy(receivable, (b) => b.total))}</span>}</div>
            {receivable.length === 0 ? <p className="muted">Tudo recebido.</p> : (
              <div className="list">
                {receivable.map((b) => (
                  <div key={b.id} className="li" role="button" tabIndex={0} onClick={() => bk.open(b.id)} onKeyDown={(e) => { if (e.key === 'Enter') bk.open(b.id) }} {...bk.bind(b)} title="Clique para ver, editar ou excluir">
                    <div className="li-main"><b className="truncate">{clientById(s, b.clientId)?.name || 'Cliente removido'}</b><small className="num">{dateShort(b.date)} · {b.payment.method} · {b.code}</small></div>
                    <b className="num">{money(b.total)}</b>
                    <Button size="sm" variant="good" icon={CircleDollarSign} onClick={(e) => { e.stopPropagation(); receive(b) }}>Recebi</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Gastos por categoria</h2></div>
            {byCat.length ? <HBars items={byCat} format={(v) => money0(v)} color="var(--viz-out)" active={pick.cat} onPick={(c) => { setKind('saida'); setPick((p) => ({ ...p, method: null, cat: p.cat === c ? null : c })); goTo(listRef) }} /> : <p className="muted">Sem gastos no período.</p>}
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Recebido por forma</h2></div>
            {byMethod.length ? <HBars items={byMethod} format={(v) => money0(v)} active={pick.method} onPick={(m2) => { setKind('entrada'); setPick((p) => ({ ...p, cat: null, method: p.method === m2 ? null : m2 })); goTo(listRef) }} /> : <p className="muted">Sem entradas no período.</p>}
          </div>
        </div>
      </div>

      <Sheet open={open} onClose={() => { setOpen(false); setEditId(null) }} title={editId ? 'Editar lançamento' : f.type === 'saida' ? 'Lançar gasto' : 'Entrada avulsa'}>
        <div className="stack" style={{ gap: 14 }}>
          <Segmented options={[{ value: 'saida', label: 'Gasto' }, { value: 'entrada', label: 'Entrada' }]} value={f.type} onChange={(v) => setF({ ...f, type: v, category: v === 'saida' ? 'Produtos' : 'Lavagem' })} label="Tipo" />
          <div className="row-fields">
            <MoneyInput label="Valor" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} autoFocus />
            <Input label="Data" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </div>
          {f.type === 'saida' ? (
            <Select label="Categoria" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
          ) : <Input label="Categoria" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />}
          <Input label="Descrição" placeholder={f.type === 'saida' ? 'Ex.: gasolina da semana' : 'Ex.: gorjeta, venda de produto'} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <Select label="Forma" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{[...new Set([...PAYMENT_METHODS, f.method])].map((p) => <option key={p}>{p}</option>)}</Select>
          <Button block onClick={save}>{editId ? 'Salvar alterações' : 'Salvar'}</Button>
          {editId && <Button block variant="danger" icon={Trash2} onClick={() => { const x = s.transactions.find((y) => y.id === editId); setOpen(false); setEditId(null); if (x) removeTx(x) }}>Excluir lançamento</Button>}
        </div>
      </Sheet>
      {bk.sheets}
    </div>
  )
}
