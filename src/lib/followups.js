// =====================================================================
//  Retornos: 5 dias depois da última lavagem concluída, o cliente entra
//  na lista de avisos da equipe (sininho do painel) com a mensagem pronta
//  para o WhatsApp. Sai da lista quando a equipe envia ou dispensa, quando
//  o cliente já tem lavagem marcada ou quando tem plano mensal ativo.
// =====================================================================
import { today, fromISODate } from './format'

export const FOLLOW_UP_DAYS = 5
const MAX_AGE = 60 // depois de 60 dias sem mandar, some da lista (vira cliente para campanha, não lembrete)
const OPEN = ['agendado', 'confirmado', 'a_caminho', 'chegou', 'em_lavagem']

export const daysBetween = (a, b) => Math.round((fromISODate(b) - fromISODate(a)) / 864e5)
export const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || ''

export function followUps(s, { days = FOLLOW_UP_DAYS, now = today() } = {}) {
  const byClient = new Map()
  for (const b of s.bookings || []) {
    if (!b.clientId) continue
    const list = byClient.get(b.clientId) || []
    list.push(b)
    byClient.set(b.clientId, list)
  }
  const activePlan = new Set((s.subscriptions || []).filter((x) => x.status === 'ativa' || x.status === 'pausada').map((x) => x.clientId))
  const out = []
  for (const [clientId, list] of byClient) {
    if (activePlan.has(clientId)) continue
    if (list.some((b) => OPEN.includes(b.status) && b.date >= now)) continue
    const last = list.filter((b) => b.status === 'concluido').sort((a, b) => (a.date + a.start < b.date + b.start ? 1 : -1))[0]
    if (!last || last.followUp) continue
    const since = daysBetween(last.date, now)
    if (since < days || since > MAX_AGE) continue
    const client = (s.clients || []).find((c) => c.id === clientId)
    if (!client?.phone) continue
    const car = client.cars?.find((c) => c.id === last.carId) || client.cars?.[0]
    out.push({ id: last.id, booking: last, client, car, since })
  }
  return out.sort((a, b) => a.since - b.since)
}

// Mensagem pronta: só o primeiro nome, o carro e o convite para agendar
export function followUpMessage({ client, car, since }) {
  const nome = firstName(client?.name)
  const carro = car?.model ? `o seu ${car.model}` : 'o seu carro'
  return `Oi${nome ? `, ${nome}` : ''}! Tudo bem? Aqui é da Movacar 😊\n` +
    `Já faz ${since} dias que lavamos ${carro}. Ele já está precisando de outra lavagem?\n` +
    `Tenho horários livres esta semana. Quer que eu já deixe agendado pra você?`
}
