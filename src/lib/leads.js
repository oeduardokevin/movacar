// =====================================================================
//  Funil de parceiros: oficinas, concessionárias e lojas que a equipe
//  está prospectando. Cada lead é um registro da mesma coleção dos
//  parceiros (referrers) com uma etapa (stage). Ao fechar, vira parceiro
//  (ganha código e QR Code) e entra no fechamento das indicações.
//  Registros sem etapa são parceiros cadastrados direto (antes do funil).
// =====================================================================
import { SITE_URL } from './hosts'
import { BRAND } from '../config'
import { referralCfg, firstGroups, isPartner } from './referrals'
export { isPartner }

export const STAGES = [
  { id: 'lead', label: 'Novos leads', short: 'Lead', tone: 'neutral', hint: 'Achou na internet ou na rua' },
  { id: 'mensagem', label: '1ª mensagem', short: '1ª mensagem', tone: 'info', hint: 'Primeiro contato no WhatsApp' },
  { id: 'proposta', label: 'Proposta enviada', short: 'Proposta', tone: 'aqua', hint: 'Mandou o link da proposta' },
  { id: 'conversa', label: 'Conversa ou visita', short: 'Conversa', tone: 'sun', hint: 'Respondeu, marcou visita, negociando' },
  { id: 'parceiro', label: 'Parceria fechada', short: 'Parceiro', tone: 'good', hint: 'Vira parceiro com código e QR Code' },
  { id: 'perdido', label: 'Sem interesse', short: 'Sem interesse', tone: 'bad', hint: 'Não quis ou não respondeu' },
]
export const stageInfo = (id) => STAGES.find((s) => s.id === id) || STAGES[0]
export const stageIndex = (id) => STAGES.findIndex((s) => s.id === id)
export const isLead = (r) => Boolean(r?.stage) && r.stage !== 'parceiro'

export const LEAD_SOURCES = ['Google Maps', 'Instagram', 'Indicação', 'Na rua', 'Outro']

// Link da proposta personalizado: movacar.com.br/parceria?para=Nome&tipo=oficina
export function proposalLink(r) {
  const tipo = r?.kind === 'oficina' ? 'oficina' : r?.kind === 'concessionaria' || r?.kind === 'loja' ? 'concessionaria' : ''
  const q = new URLSearchParams()
  if (r?.name) q.set('para', r.name.trim())
  if (tipo) q.set('tipo', tipo)
  const s = q.toString().replace(/\+/g, '%20')
  return `${SITE_URL}parceria${s ? `?${s}` : ''}`
}

const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' }
const firstName = (t) => String(t || '').trim().split(/[\s(]/)[0]
const valueText = (cfg) => firstGroups(cfg).map((g) => `R$ ${g.v}`).join(' a ')

// Mensagens prontas do funil (texto do WhatsApp)
export function leadMessage(kind, r, settings) {
  const cfg = referralCfg(settings)
  const hi = `${hello()}${r.contact ? `, ${firstName(r.contact)}` : ''}! Tudo bem? Aqui é da ${BRAND.name}.`
  const loja = r.kind === 'concessionaria' || r.kind === 'loja'
  if (kind === 'primeira') {
    return `${hi}\n\nA gente faz lavagem completa a domicílio aqui na região (Venda Nova, Justinópolis e BH). Vamos até a casa ou o trabalho do cliente e ele só paga no final.\n\n${loja
      ? `Pensei numa parceria com a ${r.name}: vocês indicam a gente para quem compra o carro e recebem ${valueText(cfg)} no Pix por cliente que lavar. Também dá para a loja dar a 1ª lavagem de presente no pós-venda.`
      : `Queria propor uma parceria simples com a ${r.name}: deixamos um QR Code no balcão e, para cada cliente de vocês que agendar e lavar com a gente, pagamos ${valueText(cfg)} no Pix, conforme o carro. Se preferirem, também lavamos aí no estabelecimento de vocês.`}\n\nSem custo, sem meta e sem contrato. Posso te mandar a proposta completa?`
  }
  if (kind === 'proposta') {
    return `${hi}\n\nSegue a proposta da parceria, feita para a ${r.name}:\n${proposalLink(r)}\n\nLá tem como funciona, quanto vocês recebem por cliente e quem somos. Se fizer sentido, a gente passa aí 10 minutinhos para deixar tudo pronto no balcão.`
  }
  if (kind === 'ligacao') {
    return `Roteiro da ligação (${r.name})\n\n1. "${hello()}! Aqui é da ${BRAND.name}, a lavagem de carro a domicílio aqui da região. Posso falar com o responsável?"\n\n2. "A gente vai até a casa ou o trabalho do cliente, faz a lavagem completa e ele só paga no final. Queria propor uma parceria: deixamos um QR Code no balcão de vocês e, para cada cliente que agendar e lavar com a gente, pagamos ${valueText(cfg)} no Pix, conforme o carro. Sem custo, sem meta e sem contrato."\n\n3. "Posso te mandar a proposta completa no WhatsApp? Qual número eu uso?"\n\nSe passar o WhatsApp: cadastre em Editar e mande a proposta pelo botão.\nSe pedir para ligar depois: anote o dia e o horário nas anotações.`
  }
  // lembrete
  return `${hi}\n\nPassando só para não deixar sumir. Conseguiu ver a proposta da parceria?\n${proposalLink(r)}\n\nSe fizer sentido, me fala um dia bom que a gente passa aí. Se não for o momento, tudo certo também!`
}

// Telefone de WhatsApp a partir do que foi digitado (só números, com DDD)
export const waDigits = (v) => String(v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
export const isMobile = (v) => /^\d{2}9\d{8}$/.test(waDigits(v))
// Número para o WhatsApp do lead: o "whatsapp" informado, ou o telefone quando é celular
// ou quando a equipe marcou que o fixo também atende no WhatsApp (wa: true).
export function waNumber(r) {
  if (!r || r.wa === false) return ''
  if (r.whatsapp) return waDigits(r.whatsapp)
  return r.wa === true || isMobile(r.phone) ? waDigits(r.phone) : ''
}
