import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Plus, Download, Trash2, Pencil, Package, Fuel, Droplets, Receipt, TrendingDown, Copy, X } from 'lucide-react'
import { useStore, addTransaction, deleteTransaction, updateTransaction } from '../../lib/store'
import { money, money0, today, addDays, dateShort, parseBR, moneyText, numText, num, csvMoney } from '../../lib/format'
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, UNITS } from '../../config'
import { Button, Segmented, Sheet, Input, MoneyInput, NumberInput, Select, IconButton, Empty, useToast } from '../../components/ui'
import { HBars } from '../../components/charts'
import { monthKey, sumBy, Stat, useRowMenu } from './shared'
import { downloadCSV } from './Clients'

// Gastos automáticos (lançados pelo sistema) ficam de fora dos gastos de operação
const AUTO = ['Repasse a parceiro', 'Taxa de cartão']
const MANUAL_CATS = EXPENSE_CATEGORIES.filter((c) => !AUTO.includes(c))
const PERIODS = [{ value: 'mes', label: 'Este mês' }, { value: 'anterior', label: 'Mês passado' }, { value: '90', label: '90 dias' }, { value: '12m', label: '12 meses' }]
const qtyFmt = (n) => num(n, 3)

export default function Expenses() {
  const s = useStore()
  const toast = useToast()
  const t = today()
  const [period, setPeriod] = useState('mes')
  const [cat, setCat] = useState('todas')
  const [edit, setEdit] = useState(null) // null | {} (novo) | transação
  const m = monthKey(t)
  const prev = monthKey(addDays(`${m}-01`, -1))
  const inPeriod = (d) => period === 'mes' ? monthKey(d) === m : period === 'anterior' ? monthKey(d) === prev : period === '90' ? d >= addDays(t, -89) && d <= t : d >= addDays(t, -364) && d <= t

  const all = s.transactions.filter((x) => x.type === 'saida' && !AUTO.includes(x.category))
  const list = all.filter((x) => inPeriod(x.date)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  const shown = cat === 'todas' ? list : list.filter((x) => x.category === cat)
  const total = sumBy(list, (x) => x.amount)
  const products = sumBy(list.filter((x) => x.category === 'Produtos'), (x) => x.amount)
  const fuel = sumBy(list.filter((x) => x.category === 'Combustível'), (x) => x.amount)
  const washes = s.bookings.filter((b) => b.status === 'concluido' && inPeriod(b.date)).length
  const byCat = MANUAL_CATS.map((c) => ({ label: c, value: sumBy(list.filter((x) => x.category === c), (x) => x.amount) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value)

  const removeTx = (x) => { deleteTransaction(x.id); toast('Gasto excluído.', { action: { label: 'Desfazer', onClick: () => addTransaction(x) } }) }
  const pickCat = (c) => setCat((cur) => (cur === c ? 'todas' : c))
  const rowMenu = useRowMenu((x) => [
    { title: x.item || x.description, sub: `${dateShort(x.date)} · ${x.category} · − ${money(x.amount)}` },
    { label: 'Editar gasto', icon: Pencil, onSelect: () => setEdit(x) },
    { label: 'Repetir esta compra hoje', icon: Copy, onSelect: () => { const { id, ...rest } = x; void id; setEdit({ ...rest, date: today() }) } },
    { divider: true },
    { label: 'Excluir gasto', icon: Trash2, danger: true, onSelect: () => removeTx(x) },
  ])
  const itemMenu = useRowMenu((it) => [
    { title: it.name, sub: `${it.buys} compra(s) · última ${money(it.last.amount)}` },
    { label: 'Lançar nova compra', icon: Plus, onSelect: () => { const { id, ...rest } = it.last; void id; setEdit({ ...rest, date: today() }) } },
    { label: 'Editar a última compra', icon: Pencil, onSelect: () => setEdit(it.last) },
  ])

  // Controle de produtos: último preço pago por item e preço por unidade
  const items = useMemo(() => {
    const map = new Map()
    all.filter((x) => x.category === 'Produtos').sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((x) => {
      const name = (x.item || x.description || 'Produto').trim()
      const k = name.toLowerCase()
      const cur = map.get(k) || { name, buys: 0, spent: 0, qty: 0, unit: x.unit || 'un', last: null }
      cur.buys += 1
      cur.spent += Number(x.amount) || 0
      cur.qty += Number(x.qty) || 0
      cur.unit = x.unit || cur.unit
      cur.last = x
      map.set(k, cur)
    })
    return [...map.values()].sort((a, b) => (a.last.date < b.last.date ? 1 : -1))
  }, [all])
  const suggestions = items.map((i) => i.name)

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Gastos</h1><p>Produtos, combustível e tudo o que sai do caixa da operação.</p></div>
        <div className="page-actions">
          <Button variant="ghost" size="sm" icon={Download} onClick={() => downloadCSV([['Data', 'Categoria', 'Item', 'Qtd', 'Unidade', 'Fornecedor', 'Forma', 'Valor', 'Obs.'], ...list.map((x) => [x.date, x.category, x.item || x.description, x.qty ? numText(x.qty, 3) : '', x.unit || '', x.supplier || '', x.method, csvMoney(x.amount), x.note || ''])], 'gastos.csv')}>Exportar</Button>
          <Button size="sm" icon={Plus} onClick={() => setEdit({})}>Novo gasto</Button>
        </div>
      </div>
      <Segmented options={PERIODS} value={period} onChange={setPeriod} label="Período" />

      <div className="stats">
        <Stat hl onClick={() => setCat('todas')} active={cat === 'todas'} hint="Ver todas as categorias" icon={Receipt} label="Gastos da operação" value={money0(total)} sub={`${list.length} lançamentos`} />
        <Stat onClick={() => pickCat('Produtos')} active={cat === 'Produtos'} hint="Ver só os produtos" icon={Package} label="Produtos" value={money0(products)} sub={washes ? `${money(products / washes)} por lavagem` : 'sem lavagens no período'} />
        <Stat onClick={() => pickCat('Combustível')} active={cat === 'Combustível'} hint="Ver só o combustível" icon={Fuel} label="Combustível" value={money0(fuel)} sub={washes ? `${money(fuel / washes)} por lavagem` : '—'} />
        <Stat to="/app/relatorios" hint="Abrir os relatórios" icon={TrendingDown} label="Custo por lavagem" value={washes ? money(total / washes) : '—'} sub={`${washes} lavagens concluídas`} />
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Lançamentos</h2>
            <Select label="" aria-label="Filtrar categoria" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="todas">Todas as categorias</option>
              {MANUAL_CATS.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </div>
          {shown.length === 0 ? <Empty icon={Receipt} title="Nenhum gasto aqui" text="Lance compras de produtos, gasolina e outras despesas para saber o custo real de cada lavagem." action={<Button size="sm" icon={Plus} onClick={() => setEdit({})}>Novo gasto</Button>} /> : (
            <div className="list">
              <AnimatePresence initial={false}>
                {shown.slice(0, 80).map((x) => (
                  <motion.div key={x.id} className="li" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} onClick={() => setEdit(x)} {...rowMenu(x)}>
                    <span className="time-chip"><b className="num">{dateShort(x.date)}</b><small>{x.method}</small></span>
                    <div className="li-main">
                      <b className="truncate">{x.item || x.description}</b>
                      <small>{x.category}{x.qty ? ` · ${qtyFmt(x.qty)} ${x.unit || 'un'}` : ''}{x.supplier ? ` · ${x.supplier}` : ''}</small>
                    </div>
                    <b className="num out">− {money(x.amount)}</b>
                    <IconButton icon={Pencil} label="Editar" onClick={(e) => { e.stopPropagation(); setEdit(x) }} />
                    <IconButton icon={Trash2} label="Excluir" onClick={(e) => { e.stopPropagation(); removeTx(x) }} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <div className="panel">
            <div className="panel-head"><h2>Por categoria</h2></div>
            {byCat.length ? <HBars items={byCat} format={(v) => money0(v)} color="var(--viz-out)" active={cat} onPick={pickCat} /> : <p className="muted">Sem gastos no período.</p>}
          </div>
          <div className="panel">
            <div className="panel-head"><h2>Controle de produtos</h2></div>
            {items.length === 0 ? <p className="muted">Lance compras na categoria Produtos com quantidade para ver o preço por litro, unidade ou caixa.</p> : (
              <div className="list">
                {items.slice(0, 12).map((it) => {
                  const unitPrice = it.last.qty ? it.last.amount / it.last.qty : null
                  return (
                    <div key={it.name} className="li" role="button" tabIndex={0} onClick={() => setEdit(it.last)} onKeyDown={(e) => { if (e.key === 'Enter') setEdit(it.last) }} {...itemMenu(it)} title="Abrir a última compra">
                      <span className="time-chip"><Droplets aria-hidden="true" style={{ width: 18, color: 'var(--aqua-deep)' }} /></span>
                      <div className="li-main">
                        <b className="truncate">{it.name}</b>
                        <small>{it.buys} compra(s) · última em {dateShort(it.last.date)}{it.qty ? ` · ${qtyFmt(it.qty)} ${it.unit} no total` : ''}</small>
                      </div>
                      <div style={{ textAlign: 'right', lineHeight: 1.25 }}>
                        <b className="num">{money(it.last.amount)}</b>
                        {unitPrice != null && <small className="muted num" style={{ display: 'block', fontSize: 12.5 }}>{money(unitPrice)}/{it.last.unit || 'un'}</small>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ExpenseSheet value={edit} onClose={() => setEdit(null)} suggestions={suggestions} />
    </div>
  )
}

function ExpenseSheet({ value, onClose, suggestions }) {
  const toast = useToast()
  const isNew = value && !value.id
  const blank = { category: 'Produtos', item: '', qty: '', unit: 'un', amount: '', date: today(), supplier: '', method: 'Pix', note: '' }
  const [f, setF] = useState(blank)
  const [key, setKey] = useState(null)
  const vKey = value ? value.id || `novo:${value.item || value.description || ''}` : null
  if (value && key !== vKey) {
    setKey(vKey)
    setF(value.amount != null ? { ...blank, ...value, item: value.item || value.description || '', qty: value.qty ? numText(value.qty, 3) : '', amount: moneyText(value.amount) } : blank)
  }
  if (!value && key !== null) setKey(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const amount = parseBR(f.amount)
  const qty = parseBR(f.qty)
  const save = () => {
    if (!amount) return toast('Informe o valor.')
    if (!f.item.trim()) return toast('Diga o que foi comprado.')
    const data = {
      type: 'saida', category: f.category, item: f.item.trim(), description: f.item.trim(), amount, date: f.date,
      qty: qty || null, unit: qty ? f.unit : null, supplier: f.supplier.trim(), method: f.method, note: f.note.trim(),
    }
    if (isNew) addTransaction(data); else updateTransaction(value.id, data)
    toast(isNew ? 'Gasto lançado.' : 'Gasto atualizado.')
    onClose()
  }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={isNew ? 'Novo gasto' : 'Editar gasto'}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="chip-row" role="group" aria-label="Categoria">
          {MANUAL_CATS.map((c) => <button key={c} type="button" className={`chip ${f.category === c ? 'on' : ''}`} aria-pressed={f.category === c} onClick={() => set('category', c)}>{c}</button>)}
        </div>
        <Input label={f.category === 'Produtos' ? 'Produto' : 'Descrição'} placeholder={f.category === 'Produtos' ? 'Ex.: Shampoo automotivo' : f.category === 'Combustível' ? 'Ex.: Gasolina da semana' : f.category === 'Anúncios' ? 'Ex.: Anúncio WhatsApp de 27/10 a 02/11' : 'O que foi pago'} value={f.item} onChange={(e) => set('item', e.target.value)} list="gasto-itens" autoFocus />
        <datalist id="gasto-itens">{suggestions.map((x) => <option key={x} value={x} />)}</datalist>
        <div className="row-fields">
          <MoneyInput label="Valor total" value={f.amount} onChange={(v) => set('amount', v)} />
          <Input label="Data" type="date" value={f.date} max={today()} onChange={(e) => set('date', e.target.value)} />
        </div>
        {(f.category === 'Produtos' || f.category === 'Combustível') && (
          <div className="row-fields">
            <NumberInput label="Quantidade" decimals={3} intLen={5} placeholder="Ex.: 5" value={f.qty} onChange={(v) => set('qty', v)} hint={qty && amount ? `${money(amount / qty)} por ${f.unit}` : 'Opcional, para saber o preço por unidade'} />
            <Select label="Unidade" value={f.unit} onChange={(e) => set('unit', e.target.value)}>{(f.category === 'Combustível' ? ['L'] : UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
          </div>
        )}
        <div className="row-fields">
          <Input label="Onde comprou" placeholder="Opcional" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} />
          <Select label="Forma" value={f.method} onChange={(e) => set('method', e.target.value)}>{PAYMENT_METHODS.map((p) => <option key={p}>{p}</option>)}</Select>
        </div>
        <Input label="Observação" placeholder="Opcional" value={f.note} onChange={(e) => set('note', e.target.value)} />
        <Button block onClick={save}>{isNew ? 'Lançar gasto' : 'Salvar'}</Button>
        {!isNew && <Button block variant="danger" icon={Trash2} onClick={() => { deleteTransaction(value.id); toast('Gasto excluído.', { action: { label: 'Desfazer', onClick: () => addTransaction(value) } }); onClose() }}>Excluir gasto</Button>}
      </div>
    </Sheet>
  )
}
