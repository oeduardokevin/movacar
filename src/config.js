// =====================================================================
//  CONFIGURAÇÃO DA EMPRESA — edite aqui nome, contato, área e preços.
//  Preços, horários e taxa também podem ser alterados no painel da equipe
//  (Configurações). O que for salvo no painel tem prioridade sobre este arquivo.
// =====================================================================

export const BRAND = {
  name: 'Movacar',
  short: 'Movacar',
  tagline: 'Lavagem completa onde seu carro estiver',
  // WhatsApp oficial de atendimento (DDI + DDD, só números): (31) 99915-0767
  whatsapp: '5531999150767',
  instagram: 'movacarbrasil',
  // Link para o cliente avaliar a Movacar no Google (Perfil da Empresa). Vai no fim de toda lavagem.
  googleReview: 'https://g.page/r/CagDSZqgbB-SECE/review',
  // Postagens do Instagram que aparecem no site (código depois de /p/ ou /reel/ no link), da mais nova para a mais antiga. Atualizado em 26/10/2026.
  instagramPosts: ['DexcLicvZBT', 'De66dJlEVfV', 'De4vHTVh20z', 'De4ujYlsqhJ', 'De2m2B2jxoY', 'De2mbAfPz0z'],
  // Meta Pixel (conjunto de dados "Movacar" no Gerenciador de Eventos). Vazio = sem pixel. Ver src/lib/pixel.js
  metaPixel: '1331640450714496',
  // Microsoft Clarity (mapa de cliques e gravação de sessões). Vazio = desligado. Ver src/lib/clarity.js
  clarity: 'yxcwc6q0ab',
  city: 'Belo Horizonte e região, MG',
  area: 'Belo Horizonte e região',
  neighborhood: 'São João Batista', // bairro de onde as equipes saem (Venda Nova, Belo Horizonte)
}

// Casas dos 3 sócios (uso interno, os endereços NUNCA aparecem no site). Coordenadas do Google Maps.
// Os três vão juntos em todo atendimento: o Gol sai do São João Batista, busca os outros dois e segue para o cliente.
// Regra do deslocamento (decidida em 29/10/2026): a distância cobrada é a da casa MAIS DISTANTE do cliente,
// para a taxa cobrir o trajeto inteiro, sem Uber e sem prejuízo. Ver drivingKm em src/lib/geo.js.
export const HOUSES = [
  { id: 'justinopolis', lat: -19.7930707, lng: -44.0104605 }, // Av. Guaratiba, 128 — Botafogo (Justinópolis), Ribeirão das Neves
  { id: 'piratininga', lat: -19.8101937, lng: -43.9897657 }, // R. Pedra da Várzea, 93 — Piratininga, BH
  { id: 'sao-joao-batista', lat: -19.8197423, lng: -43.9714831 }, // R. Clarice Lispector, 40 — São João Batista, BH (onde o Gol fica)
]

// Ponto de saída do Gol (São João Batista): usado no mapa do cliente, no "Ver no mapa" e para puxar a busca de endereço para a região.
// A taxa NÃO sai daqui: sai da casa mais distante (HOUSES acima).
export const BASE = { lat: HOUSES[2].lat, lng: HOUSES[2].lng }

export const DEFAULT_SETTINGS = {
  freeKm: 4,            // até 4 km: sem taxa de deslocamento (era 8 até 08/10/2026)
  // Custo do deslocamento (Gol G5 1.0 flex a gasolina, R$ 6,30/L), conferido em 06/10/2026:
  //   consumo real adotado 9 km/l (Inmetro urbano ~11-12; descontados ar-condicionado, ladeiras de BH,
  //   3 pessoas + material) -> R$ 0,70 por km rodado. Ida e volta = 2 km por km de distância -> R$ 1,40.
  //   + desgaste (pneus, óleo, freios, revisão, depreciação) ~ R$ 0,30/km rodado -> R$ 0,60.  Total: R$ 2,00 por km.
  //   Mesmo com consumo de 8 km/l (R$ 1,58 só de gasolina) a taxa de R$ 2,00 não dá prejuízo.
  feePerKm: 2,          // R$ por km de distância além dos km grátis (já cobre ida e volta)
  feeEnabled: true,     // desligue se ainda não quiser cobrar deslocamento
  maxKm: 40,            // distância máxima atendida (cobre BH inteira)
  roadFactor: 1.3,      // linha reta x 1,3 ≈ distância de rua
  openDays: [1, 2, 3, 4, 5, 6], // 0=dom … 6=sáb (seg a sáb)
  // Horário próprio de um dia da semana (o resto usa openHour/closeHour). Ex.: { 6: { open: 8, close: 14 } }.
  // Hoje: segunda a sábado, das 8h às 17h, todos iguais.
  dayHours: {},
  openHour: 8,
  closeHour: 17,
  // Pausa para almoço (horas cheias). Nenhuma lavagem é marcada atravessando esse intervalo. null = sem pausa.
  lunch: { start: '13:10', end: '14:00' },
  // Horários fixos de início (com 20 min de deslocamento entre carros): 5 lavagens de hatch por dia.
  // Vazio = horários de X em X minutos (slotStep).
  fixedSlots: ['08:00', '09:50', '11:40', '14:00', '15:50'],
  // Último horário de início (17h) e hora máxima para a lavagem terminar (18h30). Vazio = termina até o fechamento.
  lastStart: 17,
  latestEnd: 18.5,
  // 90 min = um agendamento a cada 1h30 (09:00, 10:30, 12:00, 13:30, 15:00, 16:30). O intervalo vale também
  // como espaço mínimo entre duas lavagens da mesma equipe (ver availableSlots em src/lib/schedule.js).
  slotStep: 90,         // minutos entre horários oferecidos
  bookingStart: '2026-10-20', // primeiro dia que o cliente consegue agendar (AAAA-MM-DD). Vazio = hoje.
  blocks: {},          // folgas e bloqueios: { 'AAAA-MM-DD': { all: true } | { times: ['08:00'] } } (Configurações › Horários)
  minAdvanceHours: 24,  // antecedência mínima (em horas) para o cliente agendar pelo site/app. A equipe marca em qualquer horário.
  travelBuffer: 20,     // minutos de deslocamento entre um carro e outro
  safetyMin: 0,         // folga de segurança depois de cada lavagem (só na agenda; não entra nas etapas do cliente)
  // Tempo do serviço por categoria (medido nas primeiras lavagens, 10/10/2026). É o que avança as etapas
  // que o cliente acompanha. "Carro muito sujo" soma dirtyMinutes. O cliente não vê esses tempos no site.
  durations: { P: 90, M: 120, SUV: 150, G: 180 },
  dirtyMinutes: { P: 45, M: 60, SUV: 75, G: 90 },
  teams: 1,             // quantas equipes (3 pessoas por carro) atendem ao mesmo tempo
  // Promoção de primeira lavagem: R$ 20 de desconto em cada categoria (Hatch 50, Sedã 70, SUV 90, Grande 110), uma vez
  // por cliente (pelo WhatsApp), para lavagens marcadas dentro do período. Deslocamento e "carro muito sujo" continuam à parte.
  // `price` é o menor dos preços (o "a partir de").
  promo: { active: true, price: 50, prices: { P: 50, M: 70, SUV: 90, G: 110 }, start: '2026-10-20', end: '' }, // end vazio = sem data para acabar
  adminPin: '1234',     // TROQUE no painel > Configurações
  split: { attendance: 10, company: 10 }, // % do faturamento (resto divide entre quem lavou)
  partnerCommission: 70, // % que o parceiro autônomo recebe por lavagem
  // Parceiros de indicação (oficinas, concessionárias, lojas): quanto cada um recebe.
  //   bySize: por cliente novo que faz a 1ª lavagem e paga, conforme a categoria do carro
  //     (hatch R$ 10 e as demais categorias R$ 15, combinado em 30/10/2026)
  //   plan: a mais quando esse cliente assina um plano · bonus: extra no mês em que o parceiro chega a bonusAt clientes (0 desliga)
  referral: { bySize: { P: 10, M: 15, SUV: 15, G: 15 }, plan: 30, bonusAt: 10, bonus: 50 },
  // Pix da empresa (QR Code com valor no Modo Rua). Preencha em Configurações.
  pixKey: '',
  pixKeyType: 'celular', // celular | cpf | cnpj | email | aleatoria
  pixName: 'MOVACAR',
  pixCity: 'BELO HORIZONTE',
  // Pix pelo Mercado Pago: QR com o valor e confirmação automática quando o cliente paga (tem a taxa do Pix do MP).
  // Desligado: QR da chave acima, sem taxa, e a equipe confirma na mão.
  pixAuto: true,
  // Taxas da maquininha (%), descontadas do que a empresa recebe
  cardFees: { credito: 0, debito: 0 },
  partnerPaysCardFee: true, // repasse do parceiro calculado sobre o valor já sem a taxa
  // Planos mensais (27/10/2026): preço por porte, deslocamento cobrado à parte (por visita × visitas do mês).
  // Plano só até maxKm da base. No 1º mês, quem nunca lavou ganha o mesmo desconto da 1ª lavagem.
  plans: {
    active: true,
    maxKm: 15,
    freqs: {
      quinzenal: { label: 'Quinzenal', visits: 2, prices: { P: 125, M: 159, SUV: 195, G: 229 } },
      semanal: { label: 'Semanal', visits: 4, prices: { P: 239, M: 299, SUV: 369, G: 435 } },
    },
  },
}

// Plano padrão: Lavagem Completa (externa + rodas + pretinho + vidros + aspiração + painel)
// Quatro categorias (desde 29/10/2026): hatch R$ 70, sedã e picape compacta R$ 90, SUV R$ 110, grande porte R$ 130.
// (De 08/10 a 29/10/2026 eram três: hatch 70, "sedã e SUV" 90 e grande porte 110. Os SUVs saíram do M porque davam prejuízo.)
// Os ids P, M e G continuam os mesmos (agendamentos e carros antigos seguem valendo); SUV é o id novo.
// `short` é o nome curto (botões apertados, como a calculadora). `models` são os atalhos de modelo que aparecem no agendamento depois de escolher a categoria.
export const SIZES = [
  { id: 'P', name: 'Hatch', short: 'Hatch', desc: 'Compactos de 2 volumes', examples: 'Mobi, Kwid, HB20, Onix, Polo, Argo', models: ['Onix', 'HB20', 'Polo', 'Argo', 'Mobi', 'Kwid'], price: 70, minutes: 90, dirtyMinutes: 45 },
  { id: 'M', name: 'Sedã e picape compacta', short: 'Sedã', desc: 'Sedãs e picapes pequenas', examples: 'Onix Plus, HB20S, Virtus, Corolla, Strada, Saveiro', models: ['Onix Plus', 'HB20S', 'Virtus', 'Corolla', 'Strada', 'Saveiro'], price: 90, minutes: 120, dirtyMinutes: 60 },
  { id: 'SUV', name: 'SUV', short: 'SUV', desc: 'SUVs compactos e médios', examples: 'T-Cross, Creta, Kicks, Tracker, Renegade, Compass', models: ['T-Cross', 'Creta', 'Kicks', 'Tracker', 'Renegade', 'Compass'], price: 110, minutes: 150, dirtyMinutes: 75 },
  { id: 'G', name: 'Grande porte', short: 'Grande', desc: 'Picapes médias, vans e SUVs grandes', examples: 'Hilux, S10, Ranger, Toro, SW4, Spin', models: ['Hilux', 'S10', 'Ranger', 'Toro', 'SW4', 'Spin'], price: 130, minutes: 180, dirtyMinutes: 90 },
]
// Id da categoria. O porte antigo "XG" (Grande) conta como "Grande porte"; id desconhecido cai no M.
export const sizeKey = (id) => (SIZES.some((x) => x.id === id) ? id : id === 'XG' ? 'G' : 'M')

// Água e energia: por enquanto usamos a torneira e a tomada do cliente.
// Sem uma das duas, a equipe combina pelo WhatsApp antes de ir.
export const WATER = {
  cliente: { label: 'Tem torneira e tomada', short: 'Torneira e tomada ok', text: 'Usamos a sua água e a sua tomada' },
  nossa: { label: 'Falta torneira ou tomada', short: 'Combinar água/energia', text: 'Combinamos pelo WhatsApp antes' },
}

export const SERVICE = {
  id: 'completa',
  name: 'Lavagem Completa',
  // O que está incluso (site, agendamento e app). Atualizado em 10/10/2026.
  outside: ['Pré-lavagem', 'Lavagem com shampoo neutro', 'Limpeza das rodas', 'Limpeza das caixas de roda', 'Pretinho nos pneus'],
  inside: ['Aspiração', 'Painel frontal', 'Laterais das portas dianteiras e traseiras', 'Câmbio e freio de mão', 'Vidros'],
  steps: [
    'Foto de antes no app e conferência de avarias',
    'Limpeza das rodas e das caixas de roda',
    'Pré-lavagem para soltar barro e areia',
    'Lavagem com shampoo neutro e secagem com microfibra',
    'Pretinho nos pneus',
    'Aspiração de bancos, carpetes e porta-malas',
    'Limpeza do painel frontal',
    'Laterais das portas dianteiras e traseiras',
    'Câmbio e freio de mão',
    'Vidros por dentro e por fora',
    'Foto de depois no seu app',
  ],
}

// Etapas que o cliente acompanha no app enquanto o carro é lavado.
// Ninguém clica nelas: avançam sozinhas pelo relógio, a partir do "Iniciar serviço".
// "share" é a fatia do tempo previsto da lavagem (settings.durations: 1h30 no hatch, 2h no sedã, 2h30 no SUV, 3h no grande porte,
// mais o tempo extra do "carro muito sujo"):  1h30 -> 20 · 27 · 27 · 16 min      2h -> 26 · 36 · 36 · 22 min
// Base: tempos médios de lavagem à mão (rodas ~15%, lavagem e secagem ~40%, interior ~30%, acabamento ~12%)
// ajustados para uma equipe de três.
// A última ("Finalizando") fica ativa até a equipe tocar em "Finalizar serviço" no Modo rua.
// Se mudar as fatias aqui, mude também em app.wash_cuts() no banco (migração 006): é ele que dispara os avisos.
export const WASH_STAGES = [
  { id: 'rodas', name: 'Rodas e pré-lavagem', short: 'Rodas', desc: 'Rodas e caixas de roda, depois a pré-lavagem para soltar barro e areia.', share: 0.22 },
  { id: 'lavagem', name: 'Lavagem e secagem', short: 'Lavagem', desc: 'Shampoo neutro com dois baldes, enxágue e secagem com microfibra.', share: 0.30 },
  { id: 'interior', name: 'Interior e vidros', short: 'Interior', desc: 'Aspiração, painel frontal, laterais das portas, câmbio, freio de mão e vidros.', share: 0.30 },
  { id: 'final', name: 'Finalizando', short: 'Acabamento', desc: 'Pretinho nos pneus e conferência final.', share: 0.18 },
]

export const EXTRAS = [
  { id: 'sujo', name: 'Carro muito sujo', desc: 'Barro, pelo de animal, areia', price: 30 },
]

export const COMING_SOON = [
  { name: 'Lavagem a seco', desc: 'Quase sem água, ideal para garagem de prédio' },
  { name: 'Higienização de bancos', desc: 'Extratora para tecido e couro' },
]

// ---------------------------------------------------------------- estoque
export const STOCK_GROUPS = ['Químicos', 'Panos e acessórios', 'Equipamentos']
// Kit de partida para o Estoque (botão "Começar com o kit inicial"): os produtos reais da compra de
// abertura (Mercado Livre, 05/10/2026). Os já comprados entram SEM preço, porque o gasto já está lançado
// no Financeiro (empréstimo do Mercado Pago); a quantidade vem da nota e é ajustada na hora de cadastrar.
// Os que ainda faltam entram com 0 e o preço de referência do anúncio, para o botão "Comprar" lançar o gasto.
const ML = 'https://produto.mercadolivre.com.br/'
export const STARTER_KIT = [
  { name: 'Shampoo V-Floc Vonixx', pack: 'frasco 500 ml', group: 'Químicos', qty: 1, supplier: 'Mercado Livre', note: 'Shampoo neutro concentrado, para a lavagem do dia a dia.', link: `${ML}MLB-4284468831-shampoo-automotivo-concentrado-neutro-vonixx-v-floc-500ml-brilho-_JM` },
  { name: 'Shampoo V-Mol Vonixx', pack: 'galão 1,5 L', group: 'Químicos', qty: 0, price: 45.81, supplier: 'Mercado Livre · Tintas Gonçalves', note: 'Limpeza pesada: barro e sujeira grossa.', link: 'https://www.mercadolivre.com.br/shampoo-automotivo-limpeza-pesada-barro-vmol-vonixx-15l/up/MLBU1742280281' },
  { name: 'Sintra Fast Vonixx', pack: 'frasco 500 ml', group: 'Químicos', qty: 1, supplier: 'Mercado Livre', note: 'Limpador bactericida para o interior: painel, portas e bancos.', link: `${ML}MLB-4600754012-sintra-fast-limpeza-automotiva-bactericida-vonixx-500ml-_JM` },
  { name: 'Restaurax Vonixx', pack: 'kit 500 ml com aplicador e luvas', group: 'Químicos', qty: 1, supplier: 'Mercado Livre', note: 'Restaurador de plásticos: acabamento do interior e dos plásticos externos.', link: `${ML}MLB-1745952398-restaurax-restaurador-de-plasticos-vonixx-aplicador-luvas-preto-_JM` },
  { name: 'Limpa vidros Glazy Vonixx', pack: 'frasco 500 ml', group: 'Químicos', qty: 1, supplier: 'Mercado Livre', link: `${ML}MLB-3765717679-limpa-vidros-glazy-500ml-redutor-risco-4em1-vonixx-expolitus-_JM` },
  { name: 'Pretinho Revox Vonixx', pack: 'kit 500 ml com aplicador', group: 'Químicos', qty: 1, supplier: 'Mercado Livre', note: 'Selante de pneus.', link: `${ML}MLB-4525758148-revox-vonixx-pretinho-selante-pneus-500ml-aplicador-kit-_JM` },
  { name: 'Selante sintético V80 Vonixx', pack: 'frasco 500 ml', group: 'Químicos', qty: 0, price: 43.28, supplier: 'Mercado Livre · RJ Imports', note: 'Proteção e brilho da pintura depois da lavagem.', link: 'https://www.mercadolivre.com.br/selante-sintetico-v80-vonixx-automotivo/p/MLB26329703' },
  { name: 'Toalha de secagem Vonixx 50x90', pack: 'microfibra 350 gsm, azul', group: 'Panos e acessórios', qty: 1, supplier: 'Mercado Livre', link: `${ML}MLB-4168476307-toalha-microfibra-secagem-automotiva-50x90cm-350gsm-vonixx-cor-azul-_JM` },
  { name: 'Toalhas de microfibra 40x40 + aplicadores', pack: 'kit com 2 toalhas e 2 aplicadores', group: 'Panos e acessórios', qty: 2, supplier: 'Mercado Livre', link: `${ML}MLB-5362488136-kit-2-toalha-microfibra-40x40-2-aplicadores-vonixx-limpeza-automotiva-sortido-_JM` },
  { name: 'Luva de microfibra + pincel de detalhamento', pack: 'kit com luva 25x18 e pincel', group: 'Panos e acessórios', qty: 1, supplier: 'Mercado Livre', link: `${ML}MLB-6008086600-luva-de-microfibra-25x18-nao-risca-pincel-de-detalhamento-_JM` },
  { name: 'Escovas de pneu, roda e caixa de roda', pack: 'kit de escovas', group: 'Panos e acessórios', qty: 0, price: 44.92, supplier: 'Mercado Livre · GF Utilidades', link: '' },
  { name: 'Aspirador portátil WAP Car', pack: '180 W, 12 V, cabo de 3,7 m', group: 'Equipamentos', qty: 1, supplier: 'Mercado Livre', link: `${ML}MLB-3629696107-aspirador-automotivo-portatil-wap-car-filtro-hepa-cabo-de-37m-180w-12v2-cinza-escuro-12v-_JM` },
]

// "Anúncios" = o que foi gasto no Gerenciador de Anúncios (Facebook/Instagram). É a base do custo por agendamento em Relatórios.
export const EXPENSE_CATEGORIES = ['Produtos', 'Combustível', 'Anúncios', 'Equipamento', 'Uniforme', 'Marketing', 'Indicações', 'Manutenção', 'Taxas e impostos', 'Taxa de cartão', 'Repasse a parceiro', 'Outros']
export const AD_CATEGORY = 'Anúncios'

// De onde o cliente veio (campo "Como conheceu a Movacar?"). O id é o que fica gravado; não mude os ids.
// O servidor (client_book) só aceita estes ids: se criar um novo, inclua também na migração.
export const ORIGINS = [
  // label: painel da equipe · short: gráficos e etiquetas · ask: botão que o cliente vê no agendamento
  { id: 'anuncio', label: 'Anúncio no Facebook ou Instagram', short: 'Anúncio', ask: 'Anúncio' },
  { id: 'instagram', label: 'Perfil da Movacar no Instagram', short: 'Instagram', ask: 'Instagram' },
  { id: 'google', label: 'Google', short: 'Google', ask: 'Google' },
  { id: 'indicacao', label: 'Indicação de alguém', short: 'Indicação', ask: 'Indicação' },
  { id: 'rua', label: 'Viu a gente trabalhando', short: 'Na rua', ask: 'Vi vocês lavando' },
  { id: 'parceiro', label: 'Oficina ou loja parceira', short: 'Parceiro', ask: 'Oficina ou loja' },
  { id: 'outro', label: 'Outro', short: 'Outro', ask: 'Outro' },
]
export const originInfo = (id) => ORIGINS.find((o) => o.id === id) || null
// Categoria de gasto em que entram os pagamentos aos parceiros de indicação
export const REFERRAL_CATEGORY = 'Indicações'
// Tipos de parceiro de indicação
export const REFERRER_KINDS = [
  { id: 'oficina', label: 'Oficina' },
  { id: 'concessionaria', label: 'Concessionária' },
  { id: 'loja', label: 'Loja de seminovos' },
  { id: 'outro', label: 'Outro' },
]
export const PAYMENT_METHODS = ['Pix', 'Cartão', 'Dinheiro']
// Formas de cobrança no Modo Rua (na hora da entrega)
export const CHARGE_METHODS = ['Pix', 'Crédito', 'Débito', 'Dinheiro']
export const ALL_METHODS = ['Pix', 'Crédito', 'Débito', 'Cartão', 'Dinheiro']
// Unidades para o controle de produtos
export const UNITS = ['un', 'L', 'ml', 'kg', 'g', 'cx', 'pct']
