# Movacar — Pixel e configuração da campanha no Meta Ads

Feito em 06/10/2026.

## 1. Pixel

- **Conjunto de dados:** Movacar · **ID 1331640450714496**
- Era o "Pixel de Eduardo Kevin" (criado em 2023, vazio, sem nenhum evento). Foi renomeado para "Movacar" e ligado à conta de anúncios Movacar (3291493264475918).
- Os outros três conjuntos do portfólio (Rota Clara, Segredo do Sistema Nervoso, Order Store) são de outros projetos e não foram tocados.

### Eventos que o site envia

| Evento (nome na Meta) | Quando dispara | Dados |
|---|---|---|
| PageView (Visualização de página) | Abrir o site e as telas de agendamento e de entrada | — |
| InitiateCheckout (Iniciar finalização da compra) | A pessoa entrou no agendamento, por qualquer botão "Agendar" ou direto do anúncio | moeda BRL |
| Lead (Cadastro) | Informou carro e endereço dentro da área e chegou na escolha do horário | valor da lavagem, BRL |
| **Schedule (Agendar)** | **Agendamento confirmado** | valor total, BRL, id do agendamento |
| Contact (Contato) | Tocou num link do WhatsApp | — |

### Regras do pixel no site

- **Aviso de cookies:** o pixel só carrega depois que a pessoa toca em "Aceitar". Quem recusa ou ignora o aviso navega normalmente e não é medido. Isso segue a LGPD, mas faz a Meta enxergar menos conversões do que as reais.
- **Equipe e parceiros logados não são medidos**, para testes não virarem conversão.
- Só funciona em movacar.com.br e app.movacar.com.br. Não envia nome, telefone nem endereço.
- Código em `src/lib/pixel.js`; aviso em `src/components/Consent.jsx`; ID em `src/config.js` (`BRAND.metaPixel`).

### Como testar depois de publicar

1. Rode `SUBIR-PARA-VERCEL.cmd`.
2. No Gerenciador de Eventos, abra o conjunto **Movacar > Eventos de teste**, cole `https://movacar.com.br` e clique em abrir o site.
3. Use uma **janela anônima** (no seu navegador normal você está logado como equipe e nada é enviado).
4. Toque em **Aceitar** no aviso de cookies, clique em "Agendar" e avance até a escolha do horário. Devem aparecer PageView, InitiateCheckout e Lead.
5. Para ver o Schedule é preciso confirmar um agendamento de verdade; depois cancele pelo painel.

---

## 2. Configuração recomendada da campanha

Uma campanha, um conjunto de anúncios, três anúncios. Com pouco orçamento e pouca conversão, dividir em vários conjuntos só espalha o aprendizado.

### Campanha

| Campo | Valor |
|---|---|
| Objetivo | **Cadastros** (Leads) |
| Nome | Movacar · Agendamentos · BH |
| Orçamento da campanha (Advantage) | Ligado, **R$ 30 por dia** para começar |
| Teste A/B | Desligado |
| Categoria de anúncio especial | Nenhuma |

### Conjunto de anúncios

| Campo | Valor |
|---|---|
| Local da conversão | **Site** |
| Conjunto de dados (pixel) | **Movacar** (1331640450714496) |
| Evento de conversão | **Cadastro (Lead)** no começo; ver a regra abaixo |
| Meta de desempenho | Maximizar número de conversões |
| Meta de custo por resultado | Deixar em branco nas duas primeiras semanas |
| Atribuição | Padrão (clique em 7 dias, visualização em 1 dia) |
| Localização | Alfinete em **Venda Nova / São João Batista, Belo Horizonte**, raio de **10 km**, opção "pessoas que moram nesta localização" |
| Idade | 25 a 65+ |
| Público | **Advantage+**, sem interesses detalhados |
| Posicionamentos | **Advantage+** (automático) |
| Programação | Contínua, sem data de término |

### Anúncios (os 3 criativos)

| Campo | Valor |
|---|---|
| Formato | Imagem única, um anúncio por criativo |
| Mídia | Versão 4:5 no feed e 9:16 em Stories e Reels (substituir por posicionamento) |
| Texto, título e descrição | Os do arquivo `prompts-criativos-meta-ads.md` |
| Botão | **Reservar agora** |
| URL do site | `https://movacar.com.br/?utm_source=meta&utm_medium=pago&utm_campaign=agendamentos_bh&utm_content=NOME_DO_CRIATIVO` |
| Melhorias Advantage+ do criativo | Desligar as que alteram texto e imagem (para não mexer no preço nem na logo) |

### Qual evento otimizar

A regra da Meta é que um conjunto sai da fase de aprendizado com cerca de **50 conversões por semana**. A agenda da Movacar comporta no máximo **34 lavagens por semana** (6 por dia de segunda a sexta, 4 no sábado), então o evento Agendar nunca chegará a esse volume com uma equipe.

- **Comece otimizando por Cadastro (Lead):** é quem informou carro e endereço atendido e está escolhendo o horário. Acontece mais vezes e ainda é um interessado de verdade.
- **Acompanhe o Agendar como resultado real:** nas colunas do Gerenciador, adicione "Agendamentos" e "Custo por agendamento".
- **Troque para Agendar** só se passar de umas 25 a 30 confirmações por semana, o que só acontece com mais de uma equipe.

### Raio de 10 km

O raio da Meta é em linha reta; de carro a distância fica uns 30% maior. O deslocamento é grátis até 4 km e custa R$ 2,00 por km depois disso.

| Raio no anúncio | Distância de carro (aprox.) | Taxa para quem está na borda |
|---|---|---|
| 10 km | 13 km | R$ 10 |
| 15 km | 19,5 km | R$ 24 |
| 20 km | 26 km | R$ 36 |

Com 10 km a partir da base, o anúncio alcança Venda Nova, Pampulha e a região Norte, além de partes de Ribeirão das Neves, Santa Luzia e Vespasiano, e ninguém paga mais de R$ 10 de taxa numa lavagem de R$ 70. O Centro de BH fica a uns 11,5 km em linha reta, fora desse raio. Quando a agenda perto de casa estiver enchendo, aumente para 15 km.

### Orçamento

R$ 30 por dia (R$ 210 por semana) é um ponto de partida, não um cálculo: ainda não existe custo por agendamento real. Use a primeira semana para medir e decida com o número na mão. Referência: com ticket médio de R$ 75, cada agendamento que custar até R$ 15 em anúncio consome 20% da receita.

### Primeiras duas semanas

1. **Não mexa por 7 dias.** Trocar público, criativo ou orçamento reinicia o aprendizado.
2. Aumente o orçamento em passos de até 20% por vez.
3. Depois de 7 dias, pause o criativo com o pior custo por Cadastro e ponha um novo no lugar.
4. Compare sempre o número de agendamentos do painel da Movacar com o da Meta. O da Meta será menor, por causa do aviso de cookies.

### Quando ligar

A agenda abre para o cliente em 02/11, e o site já aceita reservas para essa data em diante. Ligar a campanha cerca de uma semana antes enche os primeiros dias. Os criativos não citam data.

---

## 3. O que ficou de fora

- **Política de privacidade:** o site ainda não tem uma página. Com pixel e aviso de cookies no ar, vale criar.
- **Verificação de domínio** na Meta (Configurações > Segurança da marca > Domínios): opcional, recomendada.
- **API de Conversões** (envio pelo servidor): recupera parte das conversões que o navegador bloqueia. O evento Agendar já vai com o id do agendamento, pronto para isso.
- **Correspondência avançada** (enviar telefone codificado para melhorar a atribuição): não ativada, porque envia dado pessoal para a Meta.

## Fontes

- https://www.adamigo.ai/blog/meta-ads-learning-phase-manage-volatility
- https://onlineroad.com.au/blog/meta-ads-for-local-service-businesses/
