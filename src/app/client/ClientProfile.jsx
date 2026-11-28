import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Car, Trash2, Plus, MapPin, Globe, LogOut } from 'lucide-react'
import { useStore, upsertClient, addCar, removeCar, sizeInfo, logout } from '../../lib/store'
import CodeChip, { useMyCode } from '../../components/CodeChip'
import { PushSetting } from '../../components/PushOptIn'
import { siteHref } from '../../lib/hosts'
import { SIZES } from '../../config'
import { phoneMask, plateMask, km as fmtKm } from '../../lib/format'
import { Button, Input, Select, Sheet, Avatar, IconButton, Empty, Segmented, useToast } from '../../components/ui'
import { useTheme } from '../../lib/theme'

export default function ClientProfile() {
  const s = useStore()
  const toast = useToast()
  const navigate = useNavigate()
  const code = useMyCode()
  const { theme, toggle } = useTheme()
  const me = s.clients.find((c) => c.id === s.session.id)
  const [name, setName] = useState(me.name)
  const [email, setEmail] = useState(me.email || '')
  const [carOpen, setCarOpen] = useState(false)
  const [car, setCar] = useState({ model: '', color: '', plate: '', size: 'M' })
  const save = () => { upsertClient({ id: me.id, name: name.trim() || me.name, email: email.trim() }); toast('Dados salvos.') }
  const saveCar = () => {
    if (!car.model.trim()) return
    addCar(me.id, { ...car, model: car.model.trim(), plate: plateMask(car.plate) })
    setCar({ model: '', color: '', plate: '', size: 'M' }); setCarOpen(false); toast('Carro adicionado.')
  }
  return (
    <div className="page">
      <div className="page-head"><div className="hstack" style={{ gap: 14 }}><Avatar name={me.name} lg /><div><h1>{me.name}</h1><p className="num">{phoneMask(me.phone)}</p></div></div></div>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-head"><h2>Meus carros</h2><Button size="sm" variant="ghost" icon={Plus} onClick={() => setCarOpen(true)}>Adicionar</Button></div>
          {!me.cars?.length ? <Empty icon={Car} title="Nenhum carro salvo" text="Salve seus carros para agendar mais rápido." /> : (
            <div className="list">
              {me.cars.map((c) => (
                <div key={c.id} className="li" style={{ cursor: 'default' }}>
                  <span className="avatar"><Car aria-hidden="true" style={{ width: 20 }} /></span>
                  <div className="li-main"><b>{c.model}</b><small>{sizeInfo(c.size).name}{c.color ? ` · ${c.color}` : ''}{c.plate ? ` · ${plateMask(c.plate)}` : ''}</small></div>
                  <IconButton icon={Trash2} label={`Remover ${c.model}`} onClick={() => { removeCar(me.id, c.id); toast('Carro removido.') }} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="panel stack" style={{ gap: 14 }}>
          <div className="panel-head" style={{ margin: 0 }}><h2>Meus dados</h2></div>
          <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <Input label="WhatsApp" value={phoneMask(me.phone)} disabled hint="Para trocar o número, fale com a equipe." />
          <Input label="E-mail (opcional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <Button onClick={save}>Salvar</Button>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head"><h2>Endereços usados</h2></div>
        {!me.addresses?.length ? <p className="muted">Os endereços dos seus agendamentos aparecem aqui.</p> : (
          <div className="list">
            {me.addresses.map((a) => (
              <div key={a.id} className="li" style={{ cursor: 'default' }}>
                <span className="avatar"><MapPin aria-hidden="true" style={{ width: 20 }} /></span>
                <div className="li-main"><b>{a.street}, {a.number}</b><small>{a.district}{a.km != null ? ` · ${fmtKm(a.km)}` : ''}</small></div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="panel account-panel">
        <div className="panel-head"><h2>Aparência e conta</h2></div>
        <div className="account-row">
          <div><b>Tema do app</b><small>A escolha fica salva neste aparelho.</small></div>
          <Segmented options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Escuro' }]} value={theme} onChange={(v) => { if (v !== theme) toggle() }} label="Tema do app" />
        </div>
        <PushSetting />
        {code && (
          <div className="account-row">
            <div><b>Seu código de acesso</b><small>Com ele e o seu WhatsApp você entra no app em outro aparelho.</small></div>
            <CodeChip />
          </div>
        )}
        {/* no computador, estes dois já ficam no menu lateral */}
        <div className="more-list account-links">
          <a href={siteHref()} className="more-link"><Globe aria-hidden="true" />Ver o site</a>
          <button type="button" className="more-link danger" onClick={() => { logout(); navigate('/app/entrar') }}><LogOut aria-hidden="true" />Sair da conta</button>
        </div>
      </div>
      <Sheet open={carOpen} onClose={() => setCarOpen(false)} title="Adicionar carro">
        <div className="stack" style={{ gap: 14 }}>
          <Input label="Modelo" placeholder="Ex.: Onix" value={car.model} onChange={(e) => setCar({ ...car, model: e.target.value })} autoFocus />
          <Select label="Porte" value={car.size} onChange={(e) => setCar({ ...car, size: e.target.value })}>
            {SIZES.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.desc}</option>)}
          </Select>
          <div className="row-fields">
            <Input label="Cor" value={car.color} onChange={(e) => setCar({ ...car, color: e.target.value })} />
            <Input label="Placa (opcional)" placeholder="ABC-1234" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={8} value={car.plate} onChange={(e) => setCar({ ...car, plate: plateMask(e.target.value) })} />
          </div>
          <Button block onClick={saveCar} disabled={!car.model.trim()}>Salvar carro</Button>
        </div>
      </Sheet>
    </div>
  )
}
