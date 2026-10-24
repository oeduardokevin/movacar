// =====================================================================
//  ESTOQUE — o que temos, o que está acabando e o que falta comprar.
//  Vale para a equipe (estoque da empresa) e para o parceiro (o dele).
//  "Comprar" soma no estoque; para a equipe, também lança o gasto no Financeiro.
// =====================================================================
import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Package, Plus, Minus, ShoppingCart, TriangleAlert, Wallet, Boxes, Copy, Trash2, ExternalLink, CloudOff, Check } from 'lucide-react'
import { useStore, myProducts, productStatus, needsBuying, saveProduct, removeProduct, restoreProduct, adjustStock, setLow, buyProduct, addProducts, stockSynced } from '../../lib/store'
import { money, money0, today, dateShort, parseBR, moneyText, numText, num } from '../../lib/format'
import { STOCK_GROUPS, STARTER_KIT, PAYMENT_METHODS, BRAND } from '../../config'
import { Button, Segmented, Sheet, Input, MoneyInput, NumberInput, Select, Textarea, Empty, useToast } from '../../components/ui'
import { copyText } from '../../components/CodeChip'
import { Stat, monthKey } from '../admin/shared'
import './stock.css'

const STATUS = {
  ok: { label: 'Em estoque', tone: 'good' },
  acabando: { label: 'Acabando', tone: 'sun' },
  acabou: { label: 'Acabou', tone: 'bad' },
  falta: { label: 'Ainda não temos', tone: 'info' },
}
const ORDER = { acabou: 0, falta: 1, acabando: 2, ok: 3 }
const parseNum = parseBR
const qtyFmt = (n) => num(n, 2)
const sum = (list, fn) => Math.round(list.reduce((a, x) => a + fn(x), 0) * 100) / 100
const isLink = (v) => /^https?:\/\//i.test(String(v || '').trim())
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

export default function Stock() {
  const s = useStore()
  const toast = useToast()
  const partner = s.session?.role === 'partner'
  const products = myProducts(s)
  const [filter, setFilter] = useState('todos')
  const [edit, setEdit] = useState(null) // null | {} (novo) | produto
  const [buy, setBuy] = useState(null)
  const [kit, setKit] = useState(false)

  const toBuy = products.filter(needsBuying)
  const have = products.filter((p) => (Number(p.qty) || 0) > 0)
  const value = sum(have, (p) => p.qty * (Number(p.price) || 0))
  const priced = have.filter((p) => Number(p.price) > 0).length
  const stockSub = !value ? `de ${plural(products.length, 'cadastrado', 'cadastrados')}` : priced === have.length ? `${money0(value)} em produtos` : `${money0(value)} nos ${priced} com preço`
  const buyCost = sum(toBuy, (p) => (Number(p.price) || 0) * Math.max(1, Number(p.buyQty) || 1))
  const m = monthKey(today())
  // equipe: o que saiu do caixa em Produtos; parceiro: as compras que ele registrou aqui
  const spent = partner
    ? sum(products.flatMap((p) => p.purchases || []).filter((c) => monthKey(c.at) === m), (c) => Number(c.total) || 0)
    : sum(s.transactions.filter((t) => t.type === 'saida' && t.category === 'Produtos' && monthKey(t.date) === m), (t) => Number(t.amount) || 0)

  const shown = useMemo(() => {
    const list = filter === 'comprar' ? toBuy : filter === 'tem' ? products.filter((p) => !needsBuying(p)) : products
    return [...list].sort((a, b) => ORDER[productStatus(a)] - ORDER[productStatus(b)] || a.name.localeCompare(b.name, 'pt-BR'))
  }, [products, filter]) // eslint-disable-line
  const groups = useMemo(() => {
    const map = new Map()
    shown.forEach((p) => { const g = p.group || 'Outros'; map.set(g, [...(map.get(g) || []), p]) })
    return [...STOCK_GROUPS, 'Outros'].filter((g) => map.has(g)).map((g) => [g, map.get(g)]).concat([...map.keys()].filter((g) => ![...STOCK_GROUPS, 'Outros'].includes(g)).map((g) => [g, map.get(g)]))
  }, [shown])

  const copyList = async () => {
    const lines = toBuy.map((p) => `• ${Math.max(1, Number(p.buyQty) || 1)}x ${p.name}${p.pack ? ` (${p.pack})` : ''}${p.price ? ` · cerca de ${money(p.price * Math.max(1, Number(p.buyQty) || 1))}` : ''}${isLink(p.link) ? `\n  ${p.link.trim()}` : ''}`)
    const ok = await copyText(`Lista de compras ${BRAND.name}\n${lines.join('\n')}${buyCost ? `\nTotal aproximado: ${money(buyCost)}` : ''}`)
    toast(ok ? 'Lista copiada. Cole no WhatsApp.' : 'Não deu para copiar neste aparelho.')
  }
  const remove = (p) => {
    const gone = removeProduct(p.id)
    setEdit(null)
    if (gone) toast(`${gone.name} saiu do estoque.`, { duration: 8000, action: { label: 'Desfazer', onClick: () => restoreProduct(gone) } })
  }

  return (
    <div className="page stock">
      <div className="page-head">
        <div><h1>Estoque</h1><p>{partner ? 'Seus produtos: o que tem, o que está acabando e o que falta comprar.' : 'O que temos, o que está acabando e o que falta comprar.'}</p></div>
        <div className="page-actions"><Button icon={Plus} onClick={() => setEdit({})}>Novo produto</Button></div>
      </div>

      {!stockSynced(s) && (
        <div className="banner" role="status"><CloudOff aria-hidden="true" /><span className="grow">Por enquanto o estoque fica salvo só neste aparelho. Assim que o servidor for atualizado, ele passa a sincronizar sozinho.</span></div>
      )}

      {products.length === 0 ? (
        <div className="panel">
          <Empty icon={Boxes} title="Nenhum produto cadastrado" text="Cadastre o que você usa para lavar. Dá para incluir também o que ainda falta comprar."
            action={<div className="stock-empty-actions"><Button variant="aqua" icon={Package} onClick={() => setKit(true)}>Começar com o kit inicial</Button><Button variant="ghost" icon={Plus} onClick={() => setEdit({})}>Cadastrar um produto</Button></div>} />
        </div>
      ) : (
        <>
          <div className="stats stock-stats">
            <Stat hl icon={Boxes} label="Em estoque" value={plural(have.length, 'produto', 'produtos')} sub={stockSub} />
            <Stat icon={ShoppingCart} label="Para comprar" value={toBuy.length} sub={!toBuy.length ? 'nada pendente' : buyCost ? `cerca de ${money0(buyCost)}` : 'toque para ver a lista'} onClick={() => setFilter(filter === 'comprar' ? 'todos' : 'comprar')} active={filter === 'comprar'} hint="Ver a lista de compras" />
            <Stat icon={Wallet} label={partner ? 'Você gastou no mês' : 'Gasto com produtos no mês'} value={money0(spent)} sub={partner ? 'compras registradas aqui' : 'já está no Financeiro'} to={partner ? undefined : '/app/gastos'} />
          </div>

          <div className="stock-bar">
            <Segmented options={[{ value: 'todos', label: `Todos · ${products.length}` }, { value: 'comprar', label: `Para comprar · ${toBuy.length}` }, { value: 'tem', label: `Em estoque · ${products.length - toBuy.length}` }]} value={filter} onChange={setFilter} label="Filtro" />
            {filter === 'comprar' && toBuy.length > 0 && <Button size="sm" variant="ghost" icon={Copy} onClick={copyList}>Copiar lista</Button>}
          </div>

          {shown.length === 0 ? (
            <div className="panel"><Empty icon={Check} title={filter === 'comprar' ? 'Nada para comprar' : 'Nenhum produto aqui'} text={filter === 'comprar' ? 'Todos os produtos estão em estoque.' : 'Troque o filtro para ver os outros produtos.'} /></div>
          ) : groups.map(([g, list]) => (
            <section key={g} className="sk-group" aria-label={g}>
              <h2 className="sk-group-title">{g}<span className="num">{list.length}</span></h2>
              <div className="sk-list">
                <AnimatePresence initial={false}>
                  {list.map((p) => <Item key={p.id} p={p} onEdit={() => setEdit(p)} onBuy={() => setBuy(p)} />)}
                </AnimatePresence>
              </div>
            </section>
          ))}
        </>
      )}

      <ProductSheet value={edit} onClose={() => setEdit(null)} onRemove={remove} partner={partner} />
      <BuySheet product={buy} onClose={() => setBuy(null)} partner={partner} />
      <KitSheet open={kit} onClose={() => setKit(false)} partner={partner} />
    </div>
  )
}

// ---------------------------------------------------------------- um produto
function Item({ p, onEdit, onBuy }) {
  const st = productStatus(p)
  const info = STATUS[st]
  const qty = Number(p.qty) || 0
  const meta = [p.pack, p.price ? `${money(p.price)} cada` : '', p.supplier].filter(Boolean).join(' · ')
  return (
    <motion.article layout="position" className={`sk-item ${st}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <div className="sk-info">
        <button type="button" className="sk-main" onClick={onEdit} aria-label={`Editar ${p.name}`}>
          <b>{p.name}</b>
          <small>{meta || 'Toque para completar os dados'}</small>
        </button>
        {isLink(p.link) && <a className="sk-link" href={p.link.trim()} target="_blank" rel="noopener noreferrer" aria-label={`Abrir o link de compra de ${p.name}`}><ExternalLink aria-hidden="true" />Link de compra</a>}
      </div>
      <span className={`pill ${info.tone} sk-pill`}>{st !== 'ok' && st !== 'falta' && <TriangleAlert aria-hidden="true" />}{info.label}</span>
      <div className="sk-qty" role="group" aria-label={`Quantidade de ${p.name}`}>
        <button type="button" onClick={() => adjustStock(p.id, -1)} disabled={qty <= 0} aria-label="Usei um"><Minus aria-hidden="true" /></button>
        <span><b className="num">{qtyFmt(qty)}</b><small>em estoque</small></span>
        <button type="button" onClick={() => adjustStock(p.id, 1)} aria-label="Somar um sem registrar compra"><Plus aria-hidden="true" /></button>
      </div>
      <div className="sk-actions">
        {st === 'ok' && <button type="button" className="link-btn" onClick={() => setLow(p.id, true)}>Está acabando</button>}
        {st === 'acabando' && p.low && <button type="button" className="link-btn" onClick={() => setLow(p.id, false)}>Ainda tem</button>}
        <Button size="sm" variant={st === 'ok' ? 'ghost' : 'aqua'} icon={ShoppingCart} onClick={onBuy}>Comprar</Button>
      </div>
    </motion.article>
  )
}

// ---------------------------------------------------------------- cadastrar / editar
function ProductSheet({ value, onClose, onRemove, partner }) {
  const toast = useToast()
  const blank = { name: '', group: STOCK_GROUPS[0], pack: '', price: '', qty: '', min: '', supplier: '', link: '', note: '' }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const key = value ? value.id || 'novo' : null
  const [seen, setSeen] = useState(null)
  if (key !== seen) {
    setSeen(key)
    if (value) { setF(value.id ? { ...blank, ...value, price: moneyText(value.price), qty: numText(value.qty ?? ''), min: numText(value.min || '') } : blank); setErr(''); setConfirmDel(false) }
  }
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const isNew = !value?.id
  const save = () => {
    if (f.name.trim().length < 2) return setErr('Diga o nome do produto.')
    if (f.link.trim() && !/^https?:\/\//i.test(f.link.trim())) return setErr('O link precisa começar com https://')
    saveProduct({ id: value?.id, name: f.name, group: f.group, pack: f.pack, price: parseNum(f.price), qty: parseNum(f.qty), min: parseNum(f.min), supplier: f.supplier, link: f.link, note: f.note })
    toast(isNew ? (parseNum(f.qty) > 0 ? 'Produto cadastrado.' : 'Produto cadastrado na lista de compras.') : 'Produto atualizado.')
    onClose()
  }
  const hist = value?.purchases || []
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={isNew ? 'Novo produto' : 'Editar produto'}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save() }} noValidate>
        <Input label="Produto" placeholder="Ex.: Shampoo V-Floc" value={f.name} onChange={(e) => set('name', e.target.value)} error={err && f.name.trim().length < 2 ? err : ''} autoFocus={isNew} maxLength={80} />
        <div className="row-fields">
          <Select label="Grupo" value={f.group} onChange={(e) => set('group', e.target.value)}>{[...STOCK_GROUPS, 'Outros'].map((g) => <option key={g}>{g}</option>)}</Select>
          <Input label="Embalagem" placeholder="Ex.: frasco 500 ml" value={f.pack} onChange={(e) => set('pack', e.target.value)} maxLength={40} />
        </div>
        <div className="row-fields">
          <MoneyInput label="Preço de cada" value={f.price} onChange={(v) => set('price', v)} hint="Opcional. Deixe em branco se o gasto já está no Financeiro." />
          <NumberInput label="Quantos tem agora" intLen={4} value={f.qty} onChange={(v) => set('qty', v)} hint={isNew ? 'Deixe 0 se ainda falta comprar.' : 'Corrija aqui se a contagem estiver errada.'} />
        </div>
        <NumberInput label="Avisar quando chegar a" intLen={4} value={f.min} onChange={(v) => set('min', v)} hint='Com 0, o produto só entra em "Acabando" quando você marcar.' />
        <div className="row-fields">
          <Input label="Onde comprar" placeholder="Opcional" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} maxLength={60} />
          <Input label="Link de compra" type="url" inputMode="url" placeholder="https://" value={f.link} onChange={(e) => set('link', e.target.value)} error={err && f.name.trim().length >= 2 ? err : ''} />
        </div>
        {isLink(f.link) && <Button variant="ghost" size="sm" icon={ExternalLink} href={f.link.trim()} target="_blank" rel="noopener noreferrer">Abrir o link de compra</Button>}
        <Textarea label="Observações" value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={300} />
        {hist.length > 0 && (
          <div className="sk-hist">
            <b>Últimas compras</b>
            {hist.slice(0, 5).map((c) => <p key={c.id}><span className="num">{dateShort(c.at)}</span><span className="num">{qtyFmt(c.qty)} un</span><span className="num">{money(c.total)}</span></p>)}
          </div>
        )}
        <Button type="submit" block>{isNew ? 'Cadastrar produto' : 'Salvar'}</Button>
        {!isNew && (confirmDel ? (
          <div className="banner bad" role="alert"><span className="grow">Tirar {value.name} do estoque? {partner ? '' : 'Os gastos já lançados continuam no Financeiro.'}</span><Button size="sm" variant="danger" onClick={() => onRemove(value)}>Excluir</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>Manter</Button></div>
        ) : <Button variant="ghost" icon={Trash2} className="btn-del" onClick={() => setConfirmDel(true)}>Excluir produto</Button>)}
      </form>
    </Sheet>
  )
}

// ---------------------------------------------------------------- comprar: soma no estoque e vira gasto
function BuySheet({ product, onClose, partner }) {
  const toast = useToast()
  const [f, setF] = useState({ qty: 1, price: '', method: 'Pix', date: today(), supplier: '' })
  const [seen, setSeen] = useState(null)
  if ((product?.id || null) !== seen) {
    setSeen(product?.id || null)
    if (product) setF({ qty: Math.max(1, Number(product.buyQty) || 1), price: moneyText(product.price), method: 'Pix', date: today(), supplier: product.supplier || '' })
  }
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const total = Math.round(f.qty * parseNum(f.price) * 100) / 100
  const confirm = () => {
    const undo = buyProduct(product.id, { qty: f.qty, total, method: f.method, date: f.date, supplier: f.supplier })
    onClose()
    if (!undo) return
    toast(partner || !total ? `Compra registrada: ${f.qty}x ${product.name}.` : `Compra registrada: ${money(total)} lançados em Gastos.`, { duration: 8000, action: { label: 'Desfazer', onClick: undo } })
  }
  return (
    <Sheet open={Boolean(product)} onClose={onClose} title={product ? `Comprar ${product.name}` : ''}>
      {product && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="buy-qty">
            <span className="field-label">Quantidade{product.pack ? ` (${product.pack})` : ''}</span>
            <div className="sk-qty lg" role="group" aria-label="Quantidade comprada">
              <button type="button" onClick={() => set('qty', Math.max(1, f.qty - 1))} disabled={f.qty <= 1} aria-label="Menos um"><Minus aria-hidden="true" /></button>
              <span><b className="num" aria-live="polite">{f.qty}</b></span>
              <button type="button" onClick={() => set('qty', Math.min(999, f.qty + 1))} aria-label="Mais um"><Plus aria-hidden="true" /></button>
            </div>
          </div>
          <div className="row-fields">
            <MoneyInput label="Preço de cada" value={f.price} onChange={(v) => set('price', v)} hint="Fica salvo como o preço atual do produto." />
            <Input label="Data" type="date" value={f.date} max={today()} onChange={(e) => set('date', e.target.value || today())} />
          </div>
          <div className="field">
            <span className="field-label">Forma de pagamento</span>
            <Segmented options={PAYMENT_METHODS} value={f.method} onChange={(v) => set('method', v)} label="Forma de pagamento" />
          </div>
          <Input label="Onde comprou" placeholder="Opcional" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} maxLength={60} />
          {isLink(product.link) && <Button variant="ghost" size="sm" icon={ExternalLink} href={product.link.trim()} target="_blank" rel="noopener noreferrer">Abrir o link de compra</Button>}
          <div className="buy-total"><span>Total</span><b className="num">{money(total)}</b></div>
          <Button variant="aqua" size="lg" block icon={ShoppingCart} onClick={confirm}>Registrar compra</Button>
          <p className="muted buy-note">{partner ? 'Soma no seu estoque e fica no seu controle de gastos. Não mexe no caixa da empresa.' : total > 0 ? 'Soma no estoque e entra em Gastos e no Financeiro como saída, na categoria Produtos.' : 'Sem preço, só soma no estoque. Informe o preço para lançar o gasto.'}</p>
        </div>
      )}
    </Sheet>
  )
}

// ---------------------------------------------------------------- kit inicial
// Os produtos reais da compra de abertura. Aqui só se diz quantos há de cada: os já comprados entram
// sem preço (o gasto já está no Financeiro) e os que ficarem em 0 vão para a lista de compras.
function KitSheet({ open, onClose, partner }) {
  const toast = useToast()
  const [qty, setQty] = useState({})
  const [seen, setSeen] = useState(false)
  if (open !== seen) {
    setSeen(open)
    if (open) setQty(Object.fromEntries(STARTER_KIT.map((p) => [p.name, p.qty || 0])))
  }
  const bump = (name, d) => setQty((q) => ({ ...q, [name]: Math.max(0, Math.min(999, (q[name] || 0) + d)) }))
  const have = STARTER_KIT.filter((p) => qty[p.name] > 0).length
  const missing = STARTER_KIT.length - have
  const add = () => {
    addProducts(STARTER_KIT.map((p) => ({ ...p, qty: qty[p.name] || 0 })))
    toast(missing ? `${plural(have, 'produto', 'produtos')} em estoque e ${missing} na lista de compras.` : `${plural(have, 'produto cadastrado', 'produtos cadastrados')} no estoque.`)
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Kit inicial">
      <div className="stack" style={{ gap: 14 }}>
        <p className="muted">Diga quantos de cada {partner ? 'você tem' : 'vocês têm'} hoje. O que ficar em 0 vai para a lista de compras.</p>
        <ul className="kit-list">
          {STARTER_KIT.map((p) => {
            const n = qty[p.name] || 0
            return (
              <li key={p.name} className={n ? '' : 'missing'}>
                <div className="kit-name">
                  <b>{p.name}</b>
                  <small>{[p.pack, !n && p.price ? `cerca de ${money(p.price)}` : ''].filter(Boolean).join(' · ')}</small>
                </div>
                <div className="sk-qty sm" role="group" aria-label={`Quantidade de ${p.name}`}>
                  <button type="button" onClick={() => bump(p.name, -1)} disabled={n <= 0} aria-label={`Menos um: ${p.name}`}><Minus aria-hidden="true" /></button>
                  <span><b className="num" aria-live="polite">{n}</b></span>
                  <button type="button" onClick={() => bump(p.name, 1)} aria-label={`Mais um: ${p.name}`}><Plus aria-hidden="true" /></button>
                </div>
              </li>
            )
          })}
        </ul>
        <p className="muted" style={{ fontSize: 13.5 }}>{partner ? 'Entram sem preço. Você informa o valor quando registrar uma compra.' : 'Entram sem preço e sem lançar gasto: essa compra já está no Financeiro. Cada um já vem com o link do anúncio.'}</p>
        <Button variant="aqua" block onClick={add}>Cadastrar os {STARTER_KIT.length} produtos</Button>
      </div>
    </Sheet>
  )
}
