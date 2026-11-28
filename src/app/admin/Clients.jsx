import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { Search, UserPlus, Download, Users, Eye, MessageCircle, CalendarPlus, Copy, Trash2, MapPin } from 'lucide-react'
import { useStore, upsertClient, deleteClient, restoreClient } from '../../lib/store'
import { money, money0, dateShort, today, addDays, phoneMask, digits, csvMoney, km as fmtKm, PHONE_PLACEHOLDER } from '../../lib/format'
import { Button, Segmented, Sheet, Input, Textarea, Avatar, Empty, useToast } from '../../components/ui'
import { sumBy, useRowMenu, NewBookingSheet, waLink, OriginPicker } from './shared'
import { copyText } from '../../components/CodeChip'
import CepField from '../../components/CepField'
import { travelFee, useAddressDistance } from '../../lib/geo'
import { BRAND, originInfo } from '../../config'
import { clientOrigin, clientRef } from '../../lib/origin'

export function clientStats(s, c) {
  const list = s.bookings.filter((b) => b.clientId === c.id && b.status !== 'cancelado')
  const done = list.filter((b) => b.status === 'concluido')
  const last = done.map((b) => b.date).sort().pop()
  const next = list.filter((b) => b.date >= today() && b.status !== 'concluido').map((b) => b.date).sort()[0]
  const spent = sumBy(done, (b) => b.total)
  return { count: done.length, spent, last, next, avg: done.length ? spent / done.length : 0 }
}

function downloadCSV(rows, name) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
}

export default function Clients() {
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('todos')
  const [open, setOpen] = useState(false)
  const EMPTY = { name: '', phone: '', notes: '', cep: '', street: '', number: '', district: '', city: 'Belo Horizonte', ref: '', origin: '', partnerRef: '' }
  const [f, setF] = useState(EMPTY)
  const numberRef = useRef(null)
  const streetRef = useRef(null)
  // Endereço é opcional no cadastro; com ele já dá para ver a distância e o deslocamento
  const geo = useAddressDistance({ street: f.street, number: f.number, district: f.district, city: f.city, cep: f.cep }, s.settings, { enabled: open && f.street.trim().length > 2 })
  const fee = geo.km != null ? travelFee(geo.km, s.settings) : null
  const onCep = (d) => {
    setF((x) => {
      if (d.street) return { ...x, street: d.street, district: d.district || '', city: d.city || x.city, number: d.street !== x.street ? '' : x.number }
      if (d.city && d.city !== x.city) return { ...x, street: '', number: '', district: d.district || '', city: d.city } // CEP geral de outra cidade
      return { ...x, district: d.district || x.district, city: d.city || x.city }
    })
    requestAnimationFrame(() => (d.street ? numberRef : streetRef).current?.focus())
  }
  const [bookFor, setBookFor] = useState(null)
  const rowMenu = useRowMenu(({ c, st }) => [
    { title: c.name, sub: `${phoneMask(c.phone)} · ${st.count} ${st.count === 1 ? 'lavagem' : 'lavagens'} · ${money0(st.spent)}` },
    { label: 'Abrir ficha', icon: Eye, onSelect: () => navigate(`/app/clientes/${c.id}`) },
    { label: 'Novo agendamento', icon: CalendarPlus, onSelect: () => setBookFor(c.id) },
    { label: 'Chamar no WhatsApp', icon: MessageCircle, onSelect: () => window.open(waLink(c.phone, `Olá, ${c.name.split(' ')[0]}! Aqui é da equipe ${BRAND.name}.`), '_blank', 'noopener') },
    { label: 'Copiar telefone', icon: Copy, onSelect: async () => { toast((await copyText(phoneMask(c.phone))) ? 'Telefone copiado.' : phoneMask(c.phone)) } },
    { divider: true },
    { label: 'Excluir cliente', icon: Trash2, danger: true, onSelect: () => { deleteClient(c.id); toast(`${c.name} excluído. As lavagens continuam no histórico.`, { duration: 8000, action: { label: 'Desfazer', onClick: () => restoreClient(c) } }) } },
  ])
  const refName = useMemo(() => new Map((s.referrers || []).map((r) => [r.code, r.name])), [s.referrers])
  const rows = useMemo(() => s.clients.map((c) => {
    const o = originInfo(clientOrigin(s, c))
    const code = o?.id === 'parceiro' ? clientRef(s, c) : ''
    return { c, st: clientStats(s, c), origin: o && code ? { ...o, short: refName.get(code) || code } : o }
  }), [s, refName])
  const t = today()
  const list = rows
    .filter(({ c }) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || digits(c.phone).includes(digits(q) || '§'))
    .filter(({ c, st }) => filter === 'todos' || (filter === 'recorrentes' && st.count >= 3) || (filter === 'sumidos' && st.last && st.last < addDays(t, -30) && !st.next) || (filter === 'novos' && c.createdAt?.slice(0, 7) === t.slice(0, 7)))
    .sort((a, b) => b.st.spent - a.st.spent)
  const totalSpent = sumBy(rows, (r) => r.st.spent)
  const save = () => {
    if (f.name.trim().length < 2 || digits(f.phone).length < 10) return
    const phone = digits(f.phone)
    const data = { name: f.name.trim(), phone, notes: f.notes, ...(f.origin ? { origin: f.origin } : {}), ...(f.origin === 'parceiro' && f.partnerRef ? { ref: f.partnerRef } : {}) }
    if (f.street.trim()) {
      const addr = { id: 'ad_' + Date.now(), label: 'Casa', street: f.street.trim(), number: f.number.trim(), district: f.district.trim(), city: f.city.trim(), cep: digits(f.cep), ref: f.ref.trim(), ...(geo.point && !geo.loading ? { lat: geo.point.lat, lng: geo.point.lng, km: geo.km } : {}) }
      // WhatsApp já cadastrado: soma o endereço aos que a pessoa já tem
      const had = s.clients.find((c) => c.phone && c.phone === phone)?.addresses || []
      data.addresses = had.some((a) => a.street === addr.street && a.number === addr.number) ? had : [...had, addr]
    }
    const id = upsertClient(data)
    setOpen(false); setF(EMPTY); toast('Cliente cadastrado.'); navigate(`/app/clientes/${id}`)
  }
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Clientes</h1><p className="num">{s.clients.length} na carteira · {money0(totalSpent)} faturados no total</p></div>
        <div className="page-actions">
          <Button variant="ghost" size="sm" icon={Download} onClick={() => downloadCSV([['Nome', 'WhatsApp', 'Como conheceu', 'Lavagens', 'Total gasto', 'Última lavagem', 'Próxima'], ...list.map(({ c, st, origin }) => [c.name, phoneMask(c.phone), origin?.short || '', st.count, csvMoney(st.spent), st.last || '', st.next || ''])], 'clientes.csv')}>Exportar</Button>
          <Button size="sm" icon={UserPlus} onClick={() => setOpen(true)}>Novo cliente</Button>
        </div>
      </div>
      <div className="toolbar">
        <div className="search"><Search aria-hidden="true" /><input className="input" type="search" placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" /></div>
        <Segmented options={[{ value: 'todos', label: 'Todos' }, { value: 'recorrentes', label: 'Recorrentes' }, { value: 'sumidos', label: 'Sumidos 30d+' }, { value: 'novos', label: 'Novos no mês' }]} value={filter} onChange={setFilter} label="Filtro" />
      </div>
      {list.length === 0 ? <div className="panel"><Empty icon={Users} title="Nenhum cliente aqui" text={q ? 'Tente outro nome ou telefone.' : 'Os clientes aparecem quando agendam pelo app ou quando você cadastra.'} /></div> : (
        <>
        <div className="panel only-mobile" style={{ padding: '6px 14px' }}>
          <div className="list">
            {list.map(({ c, st }) => (
              <button key={c.id} type="button" className="li" onClick={() => navigate(`/app/clientes/${c.id}`)} {...rowMenu({ c, st })}>
                <Avatar name={c.name} />
                <div className="li-main"><b className="truncate">{c.name}</b><small className="num">{st.count} lavagens · última {st.last ? dateShort(st.last) : '–'}</small></div>
                <div className="li-side"><b className="num">{money0(st.spent)}</b>{st.next && <span className="pill info num">{dateShort(st.next)}</span>}</div>
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap only-desktop">
          <table className="table">
            <thead><tr><th>Cliente</th><th>Origem</th><th className="r">Lavagens</th><th className="r">Total gasto</th><th className="r">Ticket médio</th><th>Última</th><th>Próxima</th></tr></thead>
            <tbody>
              {list.map(({ c, st, origin }, k) => (
                <motion.tr key={c.id} onClick={() => navigate(`/app/clientes/${c.id}`)} {...rowMenu({ c, st })} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(k, 20) * 0.02 }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/clientes/${c.id}`)}>
                  <td><div className="hstack" style={{ gap: 10 }}><Avatar name={c.name} /><div className="stack"><b>{c.name}</b><small className="muted num">{phoneMask(c.phone)}</small></div>{(c.tags || []).map((t2) => <span key={t2} className="pill aqua">{t2}</span>)}</div></td>
                  <td>{origin ? <span className="pill neutral">{origin.short}</span> : <span className="muted">–</span>}</td>
                  <td className="r num">{st.count}</td>
                  <td className="r num"><b>{money0(st.spent)}</b></td>
                  <td className="r num">{st.avg ? money0(Math.round(st.avg)) : '–'}</td>
                  <td className="num">{st.last ? dateShort(st.last) : '–'}</td>
                  <td>{st.next ? <span className="pill info num">{dateShort(st.next)}</span> : <span className="muted">–</span>}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <NewBookingSheet open={Boolean(bookFor)} preset={{ clientId: bookFor }} onClose={() => setBookFor(null)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Novo cliente">
        <div className="stack" style={{ gap: 14 }}>
          <Input label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          <Input label="WhatsApp" type="tel" inputMode="tel" autoComplete="off" placeholder={PHONE_PLACEHOLDER} value={f.phone} onChange={(e) => setF({ ...f, phone: phoneMask(e.target.value) })} />
          <fieldset className="ef">
            <legend>Endereço (opcional)</legend>
            <CepField value={f.cep} onChange={(v) => setF((x) => ({ ...x, cep: v }))} onFound={onCep} />
            <div className="row-fields ef-addr">
              <Input label="Rua" ref={streetRef} value={f.street} onChange={(e) => setF({ ...f, street: e.target.value })} />
              <Input label="Número" ref={numberRef} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
            </div>
            <div className="row-fields">
              <Input label="Bairro" value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })} />
              <Input label="Cidade" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
            </div>
            <Input label="Complemento ou referência" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
            {f.street.trim().length > 2 && (geo.loading ? <p className="muted" style={{ fontSize: 13.5 }}>Calculando a distância…</p>
              : fee ? <div className="banner aqua"><MapPin aria-hidden="true" /><span className="grow num">Fica a <b>{fmtKm(geo.km)}</b> da base. Deslocamento: <b>{fee.outOfArea ? 'fora da área' : fee.fee ? money(fee.fee) : 'grátis'}</b>.</span></div>
              : geo.error ? <p className="muted" style={{ fontSize: 13.5 }}>{geo.error}</p> : null)}
          </fieldset>
          <OriginPicker value={f.origin} onChange={(v) => setF({ ...f, origin: v })} refCode={f.partnerRef} onRef={(v) => setF({ ...f, partnerRef: v })} />
          <Textarea label="Observações" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          <Button block onClick={save} disabled={f.name.trim().length < 2 || digits(f.phone).length < 10}>Salvar cliente</Button>
        </div>
      </Sheet>
    </div>
  )
}

export { downloadCSV }
