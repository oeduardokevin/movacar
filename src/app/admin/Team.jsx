import { useState } from 'react'
import { UserPlus, MessageCircle, Check, X, Handshake, Pencil, Pause, Play, ChartColumn } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStore, upsertPartner, updateApplication } from '../../lib/store'
import { money0, today, phoneMask, digits, dateShort, parseBR, numText, pct, PHONE_PLACEHOLDER } from '../../lib/format'
import { BRAND } from '../../config'
import { Button, Sheet, Input, NumberInput, Avatar, Empty, IconButton, useToast } from '../../components/ui'
import { monthKey, sumBy, waLink, useRowMenu } from './shared'
import { appBase } from '../../lib/hosts'

const blank = { name: '', phone: '', pin: '', area: '', commission: 70, vehicle: '', active: true }

export default function Team() {
  const s = useStore()
  const toast = useToast()
  const [form, setForm] = useState(null)
  const navigate = useNavigate()
  const rowMenu = useRowMenu((p) => [
    { title: p.name, sub: `${phoneMask(p.phone)} · comissão ${pct(p.commission)}` },
    { label: 'Editar parceiro', icon: Pencil, onSelect: () => setForm({ ...p, phone: phoneMask(p.phone) }) },
    { label: 'Chamar no WhatsApp', icon: MessageCircle, onSelect: () => window.open(waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Aqui é da equipe ${BRAND.name}.`), '_blank', 'noopener') },
    { label: 'Ver relatórios', icon: ChartColumn, onSelect: () => navigate('/app/relatorios') },
    { divider: true },
    { label: p.active ? 'Pausar parceiro' : 'Reativar parceiro', icon: p.active ? Pause : Play, danger: p.active, onSelect: () => { upsertPartner({ id: p.id, active: !p.active }); toast(p.active ? 'Parceiro pausado.' : 'Parceiro ativo.') } },
  ])
  const m = monthKey(today())
  const apps = s.applications.filter((a) => a.status === 'nova')
  const stats = (p) => {
    const jobs = s.bookings.filter((b) => b.partnerId === p.id && b.status === 'concluido')
    const pay = s.transactions.filter((t) => t.partnerId === p.id && monthKey(t.date) === m)
    const upcoming = s.bookings.filter((b) => b.partnerId === p.id && b.date >= today() && !['concluido', 'cancelado'].includes(b.status)).length
    return { jobs: jobs.length, month: sumBy(pay, (t) => t.amount), upcoming }
  }
  const save = () => {
    if (form.name.trim().length < 2 || digits(form.phone).length < 10 || String(form.pin).length < 4) { toast('Preencha nome, WhatsApp e um PIN de 4 a 6 números.'); return }
    if (form.fromApp) updateApplication(form.fromApp, { status: 'aprovada' })
    const { fromApp, ...data } = form
    void fromApp
    upsertPartner({ ...data, name: form.name.trim(), phone: digits(form.phone), commission: Math.min(100, parseBR(form.commission)) || 70 })
    toast(form.id ? 'Parceiro atualizado.' : 'Parceiro cadastrado.')
    setForm(null)
  }
  const approve = (a) => {
    setForm({ ...blank, name: a.name, phone: phoneMask(a.phone), area: a.district, pin: String(Math.floor(1000 + Math.random() * 9000)), fromApp: a.id })
  }
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Parceiros autônomos</h1><p>Lavadores que atendem pela {BRAND.name} na região deles, como num app de serviço.</p></div>
        <Button size="sm" icon={UserPlus} onClick={() => setForm({ ...blank, pin: String(Math.floor(1000 + Math.random() * 9000)) })}>Novo parceiro</Button>
      </div>

      <div className="grid-3">
        {[['1. Candidatura', 'Pelo site, em "Seja parceiro". Chega aqui para você aprovar.'], ['2. Agenda', 'No agendamento, escolha o parceiro. Ele vê e atualiza o status no app dele.'], ['3. Repasse', `Ao concluir, o app lança o repasse (${s.settings.partnerCommission}% por padrão) no financeiro.`]].map(([t, d]) => (
          <div key={t} className="panel"><b style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}>{t}</b><p className="muted" style={{ fontSize: 14.5, marginTop: 6 }}>{d}</p></div>
        ))}
      </div>

      {apps.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h2>Candidatos novos</h2><span className="pill sun num">{apps.length}</span></div>
          <div className="list">
            {apps.map((a) => (
              <div key={a.id} className="li" style={{ cursor: 'default' }}>
                <Avatar name={a.name} />
                <div className="li-main"><b>{a.name}</b><small>{a.district} · {a.hasKit}{a.experience ? ` · ${a.experience}` : ''}</small></div>
                <IconButton icon={MessageCircle} label="Chamar no WhatsApp" onClick={() => window.open(waLink(a.phone, `Olá, ${a.name.split(' ')[0]}! Recebemos seu cadastro de parceiro na ${BRAND.name}.`), '_blank')} />
                <Button size="sm" variant="good" icon={Check} onClick={() => approve(a)}>Aprovar</Button>
                <IconButton icon={X} label="Recusar" onClick={() => { updateApplication(a.id, { status: 'recusada' }); toast('Candidatura recusada.') }} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head"><h2>Parceiros</h2></div>
        {s.partners.length === 0 ? <Empty icon={Handshake} title="Nenhum parceiro ainda" text="Quando alguém se candidatar pelo site ou você cadastrar, aparece aqui." /> : (
          <>
          <div className="list only-mobile">
            {s.partners.map((p) => {
              const st = stats(p)
              return (
                <button key={p.id} type="button" className="li" onClick={() => setForm({ ...p, phone: phoneMask(p.phone) })} {...rowMenu(p)}>
                  <Avatar name={p.name} />
                  <div className="li-main"><b className="truncate">{p.name}</b><small>{p.area || '–'} · {st.jobs} lavagens</small></div>
                  <div className="li-side"><b className="num">{money0(st.month)}</b><span className={`pill ${p.active ? 'good' : 'neutral'}`}>{p.active ? 'Ativo' : 'Pausado'}</span></div>
                </button>
              )
            })}
          </div>
          <div className="table-wrap only-desktop" style={{ border: 0 }}>
            <table className="table">
              <thead><tr><th>Parceiro</th><th>Área</th><th className="r">Comissão</th><th className="r">Lavagens</th><th className="r">Próximas</th><th className="r">Repasse no mês</th><th>Status</th><th /></tr></thead>
              <tbody>
                {s.partners.map((p) => {
                  const st = stats(p)
                  return (
                    <tr key={p.id} onClick={() => setForm({ ...p, phone: phoneMask(p.phone) })} {...rowMenu(p)}>
                      <td><div className="hstack" style={{ gap: 10 }}><Avatar name={p.name} /><div className="stack"><b>{p.name}</b><small className="muted num">{phoneMask(p.phone)} · desde {dateShort(p.joinedAt)}</small></div></div></td>
                      <td>{p.area || '–'}</td>
                      <td className="r num">{pct(p.commission)}</td>
                      <td className="r num">{st.jobs}</td>
                      <td className="r num">{st.upcoming}</td>
                      <td className="r num"><b>{money0(st.month)}</b></td>
                      <td><button type="button" className={`pill ${p.active ? 'good' : 'neutral'}`} style={{ border: 0, cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); upsertPartner({ id: p.id, active: !p.active }); toast(p.active ? 'Parceiro pausado.' : 'Parceiro ativado.') }}>{p.active ? 'Ativo' : 'Pausado'}</button></td>
                      <td><Pencil aria-hidden="true" style={{ width: 16, color: 'var(--ink-3)' }} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <Sheet open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? 'Editar parceiro' : 'Novo parceiro'}>
        {form && (
          <div className="stack" style={{ gap: 14 }}>
            <Input label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="row-fields">
              <Input label="WhatsApp (login)" type="tel" inputMode="tel" autoComplete="off" placeholder={PHONE_PLACEHOLDER} value={form.phone} onChange={(e) => setForm({ ...form, phone: phoneMask(e.target.value) })} />
              <Input label="PIN de acesso" inputMode="numeric" autoComplete="off" maxLength={6} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} hint="4 a 6 números. Envie para o parceiro." />
            </div>
            <Input label="Área de atuação" placeholder="Ex.: Venda Nova e Pampulha" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
            <div className="row-fields">
              <NumberInput label="Comissão" suffix="%" decimals={1} max={100} intLen={3} value={typeof form.commission === 'number' ? numText(form.commission, 1) : form.commission} onChange={(v) => setForm({ ...form, commission: v })} />
              <Input label="Veículo e kit" placeholder="Ex.: moto + kit completo" value={form.vehicle || ''} onChange={(e) => setForm({ ...form, vehicle: e.target.value })} />
            </div>
            <Button block onClick={save}>Salvar parceiro</Button>
            {form.phone && form.pin && <Button variant="ghost" block icon={MessageCircle} href={waLink(form.phone, `Olá, ${form.name.split(' ')[0]}! Seu acesso de parceiro ${BRAND.name}: entre em ${appBase()}#/app/entrar?perfil=parceiro com seu WhatsApp e o PIN ${form.pin}.`)} target="_blank" rel="noopener">Enviar acesso pelo WhatsApp</Button>}
          </div>
        )}
      </Sheet>
    </div>
  )
}
