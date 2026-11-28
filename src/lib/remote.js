// =====================================================================
//  Conexão com o banco online (Supabase). Só funções RPC: as tabelas
//  não podem ser lidas direto com a chave pública.
// =====================================================================
// Chave "publishable" do Supabase: é pública por design (RLS + funções RPC protegem os dados),
// por isso pode ficar aqui como respaldo caso as variáveis de ambiente não estejam configuradas na Vercel.
// VITE_DEMO=1 força o modo demonstração (dados só no aparelho), útil para testar sem mexer no banco real
const DEMO = import.meta.env.VITE_DEMO === '1'
const URL_ = DEMO ? '' : import.meta.env.VITE_SUPABASE_URL || 'https://zlbjckgjmfxgibzlcjbg.supabase.co'
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_ykkNIeIk1FzVIPuvWBBDng__MXDHLkp'

export const REMOTE = Boolean(URL_ && KEY_)

const MESSAGES = {
  SESSAO_INVALIDA: 'Sua sessão expirou. Entre de novo.',
  HORARIO_OCUPADO: 'Esse horário acabou de ser reservado. Escolha outro.',
  DADOS_INVALIDOS: 'Confira os dados e tente de novo.',
  PROMO_USADA: 'A promoção vale só para a primeira lavagem de cada cliente. Atualizamos o valor para o preço normal.',
  DATA_FECHADA: 'Esse dia não está aberto para agendamento. Escolha outra data.',
  HORARIO_BLOQUEADO: 'Esse horário não está mais disponível. Escolha outro.',
  ANTECEDENCIA: 'Agendamos com pelo menos 24 horas de antecedência. Escolha um horário mais à frente.',
  NAO_ENCONTRADO: 'Não encontramos. Confira os dados.',
  MUITAS_TENTATIVAS: 'Muitas tentativas. Espere 15 minutos e tente de novo.',
  SENHA_INCORRETA: 'Senha incorreta.',
  NAO_PODE_CANCELAR: 'Faltam menos de 2 horas. Para cancelar, fale com a equipe no WhatsApp.',
  NAO_PODE_AVALIAR: 'Só dá para avaliar depois da lavagem concluída.',
  FOTO_INDISPONIVEL: 'As fotos ainda não estão ativadas no servidor. Avise a equipe.',
  FOTO_LIMITE: 'Limite de fotos desta lavagem atingido. Fale com a equipe.',
  FOTO_NAO_ENVIADA: 'A foto não chegou ao servidor. Tente de novo.',
  NAO_PODE_PAGAR: 'Esse pagamento já foi registrado.',
  STATUS_INVALIDO: 'Esse passo já foi atualizado. Puxe para atualizar.',
  PAUSADO: 'Seu cadastro está pausado. Fale com a equipe.',
  SENHA_CURTA: 'A senha precisa ter pelo menos 8 caracteres.',
  TENTE_MAIS_TARDE: 'Muitos cadastros agora. Tente de novo em alguns minutos.',
  ACAO_INVALIDA: 'Ação não permitida.',
  PLANO_FECHADO: 'Os planos mensais ainda não estão abertos. Fale com a gente no WhatsApp.',
  PLANO_LONGE: 'Por enquanto o plano mensal atende até 15 km da nossa base. Fale com a gente no WhatsApp.',
  PAGAMENTO_INDISPONIVEL: 'O pagamento online ainda não está ativo. Fale com a gente no WhatsApp para assinar.',
}

export class RpcError extends Error {
  constructor(code, offline = false) {
    super(MESSAGES[code] || (offline ? 'Sem conexão. Verifique a internet e tente de novo.' : 'Algo deu errado. Tente de novo.'))
    this.code = code
    this.offline = offline
  }
}

export async function rpc(name, args = {}) {
  let res
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: KEY_, Authorization: `Bearer ${KEY_}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(args),
    })
  } catch (e) {
    throw new RpcError('OFFLINE', true)
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch (e) { data = text }
  if (!res.ok) throw new RpcError(data?.message || `HTTP_${res.status}`)
  return data
}

// Fotos de antes e depois. O servidor libera um endereço único por foto (photo_slot);
// só com ele o envio é aceito. Devolve o link público da imagem.
export async function uploadPhoto(path, blob) {
  let res
  try {
    res = await fetch(`${URL_}/storage/v1/object/lavagens/${path}`, {
      method: 'POST',
      headers: { apikey: KEY_, Authorization: `Bearer ${KEY_}`, 'Content-Type': 'image/jpeg', 'cache-control': 'max-age=31536000', 'x-upsert': 'false' },
      body: blob,
    })
  } catch (e) {
    throw new RpcError('OFFLINE', true)
  }
  if (!res.ok) throw new RpcError('FOTO_NAO_ENVIADA')
  return photoUrl(path)
}
export const photoUrl = (path) => `${URL_}/storage/v1/object/public/lavagens/${path}`

// Funções do servidor (Edge Functions). Hoje: mp-assinatura (cobrança recorrente no Mercado Pago).
export async function callFunction(name, body) {
  let res
  try {
    res = await fetch(`${URL_}/functions/v1/${name}`, {
      method: 'POST',
      headers: { apikey: KEY_, Authorization: `Bearer ${KEY_}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (e) {
    throw new RpcError('OFFLINE', true)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || data?.error) throw new RpcError(data?.error || `HTTP_${res.status}`)
  return data
}
