# Movacar — site + plataforma de agendamento

Site de vendas e app de agendamento (PWA) para a lavagem de carro a domicílio.
Tudo em um só projeto:

| Parte | Endereço dentro do app | Para quem |
|---|---|---|
| Site de vendas | `#/` | Quem ainda não conhece vocês |
| Agendamento em 4 etapas | `#/app/agendar` | Cliente (não precisa de conta antes) |
| Área do cliente | `#/app/inicio` | Cliente: próximas lavagens, status ao vivo, histórico, carros |
| Painel da equipe | `#/app/painel` | Vocês: agenda, clientes, financeiro, parceiros, configurações |
| Área do parceiro | `#/app/parceiro` | Lavadores autônomos (modelo Uber) |

## Marca

A pasta `marca-movacar/` tem a logo oficial em SVG (vetor, para gráfica, uniforme e adesivo)
e PNG (redes sociais e WhatsApp):

- `movacar-logo` e `movacar-logo-branco` → logo completa (fundo claro / fundo escuro)
- `movacar-simbolo` → só o símbolo: um "m" cuja perna do meio virou uma gota d'água
- `movacar-icone-app` e `movacar-icone-aqua` → ícone para app, perfil do Instagram e WhatsApp
- `movacar-apresentacao.png` → resumo com cores e fontes

Cores: Tinta `#0B1B24`, Água `#10B3C8`, Sol `#FFB020`, Névoa `#EEF4F6`.
Fontes: Bricolage Grotesque (títulos) e Figtree (textos), ambas gratuitas no Google Fonts.

## Tema claro e escuro

No site, o botão com sol/lua no topo troca o tema com uma transição em círculo. No app, a troca fica em Perfil (cliente) e em Mais (equipe e parceiro); no computador, também no menu lateral.
A escolha fica salva no aparelho. Na primeira visita, o site e o app abrem no tema claro, mesmo que o celular esteja no modo escuro.

## Acompanhamento da lavagem e fotos de antes e depois
O cliente vê a lavagem acontecer no app, sem a equipe precisar tocar em cada etapa.

- **No Modo rua:** depois de "Cheguei no local", o botão principal vira **Tirar foto de antes**. Com a foto enviada, aparece **Iniciar serviço**. No fim, **Tirar foto de depois** e então **Finalizar serviço**. Dá para seguir sem foto pelo atalho "Iniciar sem foto" / "Finalizar sem foto" (por exemplo, sem sinal).
- **Etapas pelo relógio:** a partir do "Iniciar serviço" o app do cliente mostra 4 etapas, que avançam sozinhas pelo tempo previsto da lavagem:

  | Etapa | 30 min (hatch) | 40 min (demais) |
  |---|---|---|
  | Rodas e pré-lavagem | 7 min | 9 min |
  | Lavagem e secagem | 9 min | 12 min |
  | Interior e vidros | 9 min | 12 min |
  | Finalizando | até a equipe finalizar | até a equipe finalizar |

  As fatias ficam em `WASH_STAGES`, no `src/config.js`. Se mudar lá, mude também em `app.wash_cuts()` (arquivo `supabase/migrations/006_etapas_fotos.sql`), que é quem dispara os avisos.
- **Avisos no celular do cliente:** começamos (com a foto de antes), etapa 2, etapa 3, finalizando e carro pronto (com a foto de depois). A foto aparece grande no Android; no iPhone vem só o texto e a foto fica no app.
- **Histórico:** cada lavagem guarda o antes e depois em "Minhas lavagens". A equipe vê as mesmas fotos ao abrir o agendamento no painel.
- **Onde as fotos ficam:** na pasta `lavagens` do Supabase Storage. O link de cada foto tem um nome sorteado e só aparece para o cliente dono da lavagem e para a equipe, mas quem tiver o link consegue abrir a imagem.

**Para ativar no servidor** (uma vez): abra o Supabase › SQL Editor, cole o conteúdo de `supabase/migrations/006_etapas_fotos.sql` e clique em Run. Sem isso as etapas já aparecem no app, mas o envio de fotos e os avisos de etapa não funcionam.

## Estoque (equipe e parceiro)
Menu **Estoque**: o que temos, o que está acabando e o que falta comprar.

- **Cadastrar:** "Novo produto" (nome, embalagem, preço de cada, quantos tem). Com quantidade 0 ele entra como "Ainda não temos", na lista de compras. "Começar com o kit inicial" abre os 12 produtos reais da compra de abertura (lista `STARTER_KIT` em `src/config.js`): você só ajusta quantos tem de cada um. Os já comprados entram **sem preço e sem lançar gasto**, porque essa compra já está no Financeiro; os que faltam (V80, V-Mol e escovas) entram com 0 e o preço do anúncio, e é o botão "Comprar" que lança o gasto. Cada produto leva o **link de compra** do Mercado Livre, que aparece na lista, na tela de compra e no "Copiar lista".
- **No dia a dia:** os botões − e + corrigem a contagem. "Está acabando" manda o produto para a lista de compras sem zerar a contagem.
- **Comprar:** informa quantidade, preço e forma de pagamento. Soma no estoque e, para a equipe, lança a saída em Gastos e no Financeiro (categoria Produtos). Dá para desfazer no aviso que aparece.
- **Lista de compras:** filtro "Para comprar", com o total aproximado e o botão "Copiar lista" para colar no WhatsApp.
- **Parceiro:** tem o estoque dele, separado. As compras do parceiro ficam no controle dele e não entram no caixa da empresa.

**Sincronização entre aparelhos:** já ativa (a atualização `supabase/migrations/007_estoque.sql` foi aplicada em 05/10/2026).

## Formatação de números (valores, telefone, CEP, placa…)

Todo número digitado no site ou no app passa por uma máscara, e todo número mostrado passa por um formatador. Fica tudo em `src/lib/format.js`.

- **Valores em R$:** campo com "R$" fixo e os números entrando pelos centavos, como na maquininha (digite `5359` e aparece `53,59`; acima de mil, `1.234,56`). Vale para Financeiro, Gastos, Estoque, edição de agendamento e Configurações. No "Adicional ou desconto", o botão de sinal troca entre + e −.
- **Telefone:** `(31) 99999-9999`. Aceita número colado ou preenchido com `+55`.
- **CEP:** `00000-000`. **Placa:** `ABC-1234` ou Mercosul `ABC1D23`, sempre em maiúsculas.
- **Chave Pix:** segue o tipo escolhido (celular, CPF `000.000.000-00`, CNPJ `00.000.000/0000-00`, e-mail em minúsculas).
- **Percentuais, km, quantidades e minutos:** só números, vírgula decimal, com limite (ex.: % até 100).
- **Planilhas exportadas (CSV):** valores sempre com duas casas e vírgula.

Para um campo novo, use `MoneyInput` ou `NumberInput` de `src/components/ui.jsx` e leia o valor com `parseBR()`.

## Agenda da equipe no celular
No celular a agenda abre em **Lista**: as lavagens em cartões, agrupadas por dia e por semana, a partir do dia escolhido na faixa da semana. "Só pendentes" esconde as concluídas.
As outras visões são **Dia** e **3 dias** (linha do tempo, já aberta na hora atual) e **Mês** (grade com pontinhos e, embaixo, as lavagens do dia tocado). O botão "+" cria um agendamento no dia selecionado.
No computador continuam Dia, Semana, Mês e Ano.

## Avisos (notificações)
O convite para ligar os avisos aparece só com o app instalado (tela inicial do celular ou área de trabalho), na primeira vez que a pessoa abre por lá, no mesmo formato da apresentação inicial. No navegador ele não aparece: a apresentação termina ensinando a instalar.
Depois de instalado, o ajuste fica em Perfil › Avisos no celular (cliente), em Mais (parceiro) e em Configurações › Avisos (equipe), com "Enviar teste" e "Desligar".

## Versão online (para testar e mandar para outras pessoas)

O site e o app estão publicados na Vercel e ligados a um banco de dados online (Supabase):

- **Link:** https://movacar.com.br
- **Agendar direto:** mesmo link + `#/app/agendar`
- **Entrar:** mesmo link + `#/app/entrar`

No celular, abra o link no navegador e toque em **"Adicionar à tela inicial"** para usar como app.

### Como cada pessoa entra

| Quem | Como entra |
|---|---|
| **Cliente** | Não precisa criar conta. Agenda pelo site e a conta fica aberta naquele celular. Em outro aparelho, entra com o WhatsApp + o código do agendamento (ex.: `MV1A2B`). |
| **Equipe (painel)** | Aba "Equipe", com a **senha da equipe** (enviada na conversa). Troque em Configurações → Senha do painel. |
| **Parceiro** | Vocês cadastram o parceiro no painel (Parceiros → Novo parceiro) com WhatsApp e PIN. Ele entra na aba "Parceiro". |

### Como os dados funcionam

- Tudo que o cliente agenda **cai no painel da equipe** em até 15 segundos, em qualquer aparelho.
- A agenda mostra só os horários livres de verdade: se dois clientes tentarem o mesmo horário, o segundo recebe aviso para escolher outro.
- O servidor recalcula o preço da lavagem (o cliente não consegue mudar o valor).
- O painel funciona sem internet por alguns minutos: as alterações ficam guardadas e sobem quando a conexão volta (veja o selo "Sincronizado" no menu).
- Parceiro vê só as lavagens enviadas para ele. Cliente vê só as dele.

### Onde fica cada coisa

- **Vercel:** projeto `movacar` (hospedagem do site).
- **Supabase:** projeto `movacar` (banco de dados), na organização "Finora". As tabelas só são acessadas por funções seguras (`supabase/migrations/`).

## Modo demonstração (sem internet)

O arquivo **`ABRIR-SITE.html`** continua funcionando com dois cliques, com dados de exemplo salvos só no aparelho:

- **Equipe:** PIN `1234` · **Cliente:** `(31) 99123-4501` · **Parceiro:** `(31) 98111-0001`, PIN `1111`

## O que editar primeiro

Arquivo `plataforma/src/config.js`:

- `BRAND.whatsapp` → número real com DDI e DDD, só números (ex.: `5531987654321`)
- `BRAND.instagram`

Preços, área grátis (4 km), R$ por km extra, horários e dias de atendimento mudam no painel, em **Configurações**.

## Para publicar uma nova versão

Precisa do Node.js (https://nodejs.org). Dentro da pasta `plataforma`:

```bash
npm install
npm run dev            # abre em modo de desenvolvimento para editar
npm run build          # gera dist/ (modo online, se o arquivo .env estiver configurado)
npm run build:single   # gera dist-arquivo-unico/index.html (modo demonstração)
```

Para o modo online, copie `.env.example` para `.env.local` e preencha as duas chaves do Supabase
(a chave "publishable" é pública, pode ficar no site). Ou peça para o Claude publicar de novo.

## Estrutura

```
plataforma/
  src/config.js            ← marca, contato, preços, regiões
  src/site/                ← site de vendas (landing page)
  src/app/client/          ← agendamento e área do cliente
  src/app/admin/           ← painel: agenda, clientes, financeiro, parceiros, config
  src/app/partner/         ← área do parceiro autônomo
  src/lib/store.js         ← dados do app (modo online com Supabase ou demonstração local)
  src/lib/remote.js        ← conexão com o Supabase
  src/lib/geo.js           ← cálculo de distância e taxa
  src/lib/schedule.js      ← horários livres
  src/components/          ← botões, vidro líquido, gráficos
  public/                  ← ícones, manifest e service worker do app (PWA)
  supabase/migrations/     ← banco de dados online (tabelas e funções seguras)
```

## Sobre a distância

A distância é estimada em linha reta a partir de Justinópolis × 1,3 (fator de rua), pela
região escolhida ou pelo GPS do cliente. Para cobrar exatamente como o Uber (distância real
de rua), o próximo passo é ligar uma API de rotas (Google Maps ou OpenRouteService).

## Abertura do app e tela de login
- **Tela de abertura:** ao abrir o app (app.movacar.com.br ou o app instalado) a logo se desenha sobre o fundo da marca e "voa" até o lugar dela na tela de login. Dura em torno de 1 segundo; se a internet estiver ruim, aparece o aviso com "Tentar de novo" depois de 9 s. O site (movacar.com.br) abre direto, sem abertura. O desenho fica no `index.html` (aparece antes do app carregar); a saída fica em `src/lib/splash.js`.
- **Depois de agendar:** "Acompanhar minha lavagem" usa a mesma tela (`LaunchScreen`) com a mensagem "Preparando sua lavagem…".
- **Teclado do celular:** o login não dá mais zoom nem "puxa" a tela. iPhone: zoom automático desligado no `index.html`; todos os campos têm 16 px. Com o teclado aberto, o topo encolhe (`src/lib/keyboard.js`) para o campo e o botão Entrar ficarem à vista, e a tela volta ao lugar quando o teclado fecha.
- Login refeito: erro junto do campo (com o cursor já nele), botão de mostrar senha, teclado numérico para PIN, preenchimento automático e animações que respeitam "reduzir movimento".

## Previsão de caixa (Financeiro)
No Financeiro, o bloco **Previsão de caixa** mostra, para o mês ou para o ano: lavagens **agendadas** (ainda por fazer), **a receber** (feitas e sem pagamento), **já recebido** e as **entradas previstas** (soma dos três), com o saldo previsto. No mês, lista as próximas lavagens; no ano, um gráfico mês a mês de recebido x previsto. Usa o valor cheio de cada lavagem; canceladas não entram, e o saldo só desconta os gastos já lançados.


## Agenda: abertura em 02/11, 1h30 entre lavagens e "Outra data" (06/10/2026)

- **Abertura da agenda:** o cliente só consegue agendar a partir de **02/11/2026** (`bookingStart` em `src/config.js`, editável em Configurações > Horários > "Agenda aberta a partir de"). Antes disso a tela de agendamento já mostra os dias a partir de 02/11, com o aviso "Começamos a atender em 2 de novembro". A equipe continua marcando em qualquer data pelo painel.
- **1h30 entre lavagens:** o intervalo entre horários passou para 90 min (09:00, 10:30, 12:00, 13:30, 15:00, 16:30). O mesmo valor vale como espaço mínimo entre o começo de uma lavagem e o da próxima, inclusive quando a equipe marca um horário fora da grade. Regra em `availableSlots` (`src/lib/schedule.js`) e repetida no servidor.
- **Outra data:** no fim da tira de dias há o botão "Outra data", que abre um calendário com visão de **Mês** e de **Ano** (`src/app/client/DatePicker.jsx`). Só ficam clicáveis os dias com horário livre; ao tocar no dia aparecem os horários. Dá para agendar até 1 ano à frente.
- **Servidor:** migração `supabase/migrations/008_agenda_abertura.sql` **já aplicada** em 06/10/2026 (recusa datas fechadas com `DATA_FECHADA`, aplica o 1h30 e devolve os horários ocupados de 1 ano).

## Barra lateral do painel (06/10/2026)

- O "Sair" não sai mais da barra em telas baixas: a lista de menus rola e o rodapé fica sempre visível.
- Botão redondo na borda da barra para recolher (só ícones) e abrir de novo, com animação. A escolha fica salva no aparelho.

### Correção e sábado (06/10/2026, à tarde)

- **Data de abertura valendo para todos na tela de agendar:** antes, com a equipe logada no navegador, a tela pública mostrava os dias desde hoje. Agora a tela de agendamento segue sempre a regra do cliente (a partir de 02/11); só o painel ("Novo agendamento" e edição) marca em qualquer data.
- **Sábado das 8h às 14h:** sábado entrou nos dias de atendimento com horário próprio (`dayHours` em `src/config.js`, editável em Configurações > Horários > "Horário de sábado"). Com 1h30 de intervalo: 08:00, 09:30, 11:00 e 12:30. Segunda a sexta segue das 9h às 18h.
- Configuração do servidor atualizada (`supabase/migrations/009_sabado.sql`, já aplicada).

## Meta Pixel e aviso de cookies (06/10/2026)

- **Pixel:** conjunto de dados "Movacar", ID `1331640450714496` (`BRAND.metaPixel` em `src/config.js`; vazio desliga). Código em `src/lib/pixel.js`.
- **Eventos:** PageView (site, agendamento e entrada), InitiateCheckout (entrou no agendamento), Lead (carro e endereço informados, chegou no horário), **Schedule (agendamento confirmado, com valor)** e Contact (link do WhatsApp).
- **Aviso de cookies** (`src/components/Consent.jsx`): o pixel só carrega depois do "Aceitar". A resposta vale para o site e para o app (cookie no domínio principal).
- **Sem medição** com equipe ou parceiro logado e fora dos domínios oficiais. Para testar em outro endereço: `localStorage.setItem('movacar-pixel-debug', '1')`.
- Configuração da campanha: `anuncios/configuracao-campanha-meta-ads.md`.

## Promoção de primeira lavagem (06/10/2026)

> **Atualizado em 14/10/2026:** R$ 20 de desconto em cada categoria (hatch pequeno R$ 50, sedã/SUV R$ 70, grande porte R$ 90) para lavagens de **20/10 a 01/12/2026**, uma vez por cliente. No site aparece "de 20/10 a 01/12". Migração `016_promo_20_10_a_01_12.sql`, **já aplicada**. As datas antigas abaixo (01/11 a 30/11) ficam só como histórico.

- **Regra (atualizada em 06/10, à noite):** R$ 50 no hatch pequeno e R$ 60 nos demais veículos, uma vez por cliente (pelo WhatsApp), para lavagens marcadas de 01/11 a 30/11/2026. Deslocamento acima de 4 km e "carro muito sujo" continuam somando.
- **Onde muda:** `settings.promo` (`src/config.js` e Configurações > Preços > "Promoção de primeira lavagem": ligar, preço e datas). Regra em `src/lib/promo.js`.
- **No site:** faixa amarela no topo e cartão na seção de preços. **No agendamento:** aviso no primeiro passo; ao escolher uma data dentro do período, o resumo mostra o preço cheio riscado e o desconto.
- **Servidor:** `supabase/migrations/010_promo_primeira_lavagem.sql`, **já aplicada**. É o servidor que decide o preço; se o WhatsApp já tiver lavagem, ele recusa com `PROMO_USADA` e o app refaz a conta no preço normal antes de a pessoa confirmar.
- **Fim:** depois da data final a promoção some do site sozinha.
- Criativo e texto do anúncio: `anuncios/promo-novembro/`.

## Link do agendamento e confirmação pelo WhatsApp (06/10/2026)

- **Link:** cada agendamento tem um link (`https://app.movacar.com.br/#/app/entrar?codigo=MV…&tel=31…`) que entra na conta do cliente sozinho, com a animação de abertura, e já abre aquela lavagem em "Minhas lavagens". Montado por `bookingLink` em `src/lib/hosts.js`; a entrada automática fica em `src/app/Login.jsx`.
- **Onde aparece:** no painel, ao abrir os detalhes de um agendamento, seção **"Enviar ao cliente"**: o link com botão de copiar, **"Confirmar no WhatsApp"** (abre a conversa com o número do cliente e a mensagem pronta, com dia, local, carro, total e o link) e "Enviar só o link". Dá para ver a mensagem antes de enviar. O botão direito na lavagem também tem "Copiar link do cliente".
- **Depois de enviar a confirmação**, o aviso na tela oferece "Marcar como confirmado".
- **Cuidados:** o link funciona como a chave da conta do cliente (usa o WhatsApp e o código da lavagem, os mesmos dados do login manual): mande só para o próprio cliente. Com a equipe logada no aparelho, o link apenas preenche os campos, sem trocar a sessão. Agendamento feito sem login num WhatsApp que já tinha conta não tem link.
- Sem mudança no servidor: usa o login por WhatsApp + código que já existia.

## Valor e horário livres no "Novo agendamento" (06/10/2026)

- **Valor da lavagem:** o painel já traz o preço padrão do porte, mas o campo é editável (preço de parente, combinado, cortesia). "Voltar ao padrão" desfaz. O deslocamento continua somando por fora. Vale só para aquela lavagem; a tabela de preços não muda.
- **Horário livre:** na lista de horários, a última opção é **"Outro horário…"**, que abre um campo para digitar qualquer hora (ex.: 18:00). O painel avisa, sem travar, se o horário cai fora do expediente, num dia sem atendimento ou a menos de 1h30 de outra lavagem. Em **Remarcar** há o campo "Ou outro horário".
- **Agenda:** a grade do dia e da semana estica sozinha para mostrar lavagens marcadas fora do expediente.
- **Para o cliente nada muda:** no site e no app ele continua vendo só os horários padrão. Uma lavagem marcada fora de hora pela equipe bloqueia os horários vizinhos normalmente.
- Correção: clicar num espaço vazio da grade da agenda dava erro desde a mudança do sábado; voltou a abrir o "Novo agendamento" no horário clicado.
- Código: `NewBookingSheet` em `src/app/admin/shared.jsx`, `timeWarnings` em `src/lib/schedule.js`, grade em `src/app/admin/Calendar.jsx`. Sem mudança no servidor.

## CEP no painel (06/10/2026)

- **Onde:** "Novo agendamento", "Novo cliente" (em Clientes) e na edição de um agendamento. Ao completar os 8 números, o painel busca rua, bairro e cidade e deixa o cursor no campo Número.
- **Novo cliente** ganhou o bloco "Endereço (opcional)": com ele o cadastro já mostra a distância da base e o deslocamento, e o endereço entra pronto quando for agendar para esse cliente.
- **Avisos:** CEP não encontrado, CEP de fora de Minas e CEP geral de cidade pequena (nesse caso só a cidade entra; rua e bairro são digitados). Sem internet, dá para digitar o endereço na mão como antes.
- O CEP fica guardado junto com o endereço do cliente e da lavagem.
- Código: `src/components/CepField.jsx` (usa a mesma consulta do agendamento do cliente, `lookupCEP` em `src/lib/geo.js`). Sem mudança no servidor.

## Promoção com um preço por categoria (06/10/2026)

- **Mudou:** a primeira lavagem deixou de ser R$ 50 para qualquer carro. Agora é **R$ 50 no hatch pequeno** (no lugar de R$ 70) e **R$ 60 nos demais veículos** (no lugar de R$ 80).
- **Onde se muda:** Configurações > Preços > "Promoção de primeira lavagem", um campo por categoria. No código, `settings.promo.prices` (`P` e `M`) em `src/config.js`; `promo.price` guarda o menor dos dois (o "a partir de").
- **No site:** a faixa do topo diz "a partir de R$ 50" e o cartão da promoção mostra os dois preços, cada um levando ao agendamento já com o porte escolhido. **No agendamento:** o aviso mostra os dois preços e o resumo aplica o do porte do carro.
- **Servidor:** `supabase/migrations/011_promo_por_categoria.sql`, **já aplicada** (quem decide o preço é o servidor). Se os dois preços forem iguais, o site volta sozinho ao texto de preço único.
- **Anúncio:** criativos e texto refeitos em `anuncios/promo-novembro/` com os dois preços.
- Ajuste: as duas datas da promoção em Configurações saíam para fora do cartão; agora cabem, inclusive no celular.

## Barra de baixo que recolhe ao rolar e botão do Modo Rua (07/10/2026)

- **Barra flutuante do celular (todas as áreas: equipe, cliente e parceiro):** ao rolar a tela para baixo ela recolhe e fica só a aba atual, no canto esquerdo; ao rolar para cima, ou ao tocar nela, abre de novo. O botão "+" do cliente continua no lugar. Numa tela que mora em "Mais" (Financeiro, Gastos, Estoque…), a barra recolhida mostra o nome dessa tela.
- **Modo Rua:** o bloco "Ir até o cliente / Cheguei / Iniciar / Finalizar" não fica mais fixo sobre a tela. Agora vem logo depois dos dados do cliente e rola junto com a página.
- **Troca de tela:** a tela nova passa a abrir do topo (antes abria na altura em que a anterior estava rolada).
- Com "reduzir movimento" ligado no aparelho, a barra muda de estado sem animação.
- Código: `src/lib/scrollAway.js` (direção da rolagem), `Shell` em `src/app/AppRoot.jsx`, bloco `.dock` em `src/app/app.css`, `.street-action` em `src/app/street/street.css`.

## Nova tela de "Agendado!" e vídeo para anúncio (08/10/2026)

- **Tela de agendado (site e app):** no topo, um mapa ilustrado com a base Movacar (São João Batista) e o endereço do cliente, ligados pela rota, e a distância. Embaixo vêm o check animado com confetes, "Agendado!", o dia e o horário, o status do pedido e o cartão "Equipe Movacar" com **Acompanhar** e **WhatsApp**. Por fim, o resumo (data, duração, local, pagamento "No final" e total com o preço cheio riscado na promoção), o aviso "Você só paga depois de ver o carro pronto", o código da lavagem e "Adicionar à minha agenda".
- **O mapa** não usa servidor de mapas: as ruas são desenhadas, mas a direção entre a base e o cliente é a real (vem das coordenadas). "Ver no mapa" abre a rota no Google Maps. Sem as coordenadas do cliente, mostra só a base. No iPhone com o app instalado, o mapa cresce a altura da barra de status, para os pinos não ficarem embaixo do relógio nem do botão "Ver no mapa".
- Código: `src/components/RouteMap.jsx` e o bloco `if (done)` em `src/app/client/Booking.jsx`; estilos `.dn-*` e `.rm-*` em `src/app/client/booking.css`.
- **Vídeo para Reels/Stories:** `anuncios/video-reels/` (vídeo, capa, roteiro de narração com tempos, sons sugeridos e texto do anúncio). A fonte animada está em `anuncios/video-reels/fonte/video.html`; abra com `?play` no fim do endereço para ver a prévia.

## Deslocamento grátis até 4 km (08/10/2026)

- A área sem taxa caiu de 8 km para **4 km**. Acima disso continua R$ 2,00 por km.
- Já está valendo no servidor (Configurações > Área e deslocamento > "Raio grátis" = 4). O padrão em `src/config.js` também é 4.
- No site, "Sem taxa até X km" (topo) e "Até X km, sem taxa" (Como funciona) agora seguem a configuração, em vez de texto fixo.
- O cartão final do vídeo de anúncio diz "+ deslocamento acima de 4 km".

## Site no Google: páginas prontas, páginas de serviço e de cidades (15/10/2026)
- O `npm run build` agora gera o HTML **pronto** das páginas públicas (o Google lê o texto sem rodar JavaScript):
  `vite build` → `vite build --ssr src/entry-server.jsx` → `node scripts/prerender.mjs`. Na Vercel isso roda sozinho.
  Precisa do pacote `jsdom` (já está no `package.json`; o `npm install` e a Vercel instalam).
- Páginas novas (textos em `src/site/content.js`, tela em `src/site/SeoPage.jsx`):
  - `/estetica-automotiva-a-domicilio-bh` e `/lavagem-de-carro-a-domicilio-bh`
  - `/lavagem-de-carro-a-domicilio/ribeirao-das-neves`, `/vespasiano`, `/santa-luzia`, `/contagem`
  Para incluir outra cidade, acrescente um item em `CITIES` (content.js) e rode o build.
- Cada página tem título, descrição, endereço canônico e dados para o Google (empresa, telefone, horário, área,
  preços R$ 70–110, Instagram, perguntas frequentes e "você está em"). O `dist/sitemap.xml` sai junto.
- Perguntas frequentes da página inicial também ficam em `content.js` (`homeFaq`).
- A promoção não entra no HTML pronto (para não ficar desatualizada no Google); ela aparece quando o site carrega.
- Em `app.movacar.com.br` e nas telas `#/...`, um script pequeno limpa a página pronta antes de desenhar o app.
- `src/lib/ssr.js`: `STILL` desliga a animação de entrada do topo quando a página já veio pronta.

## Água e energia do cliente (15/10/2026)
- Por enquanto usamos a torneira **e a tomada** do cliente. No agendamento a pergunta virou
  "Tem torneira e tomada perto do carro?"; se a resposta for "Não", aparece que combinamos pelo WhatsApp antes.
- Mesmo texto no Modo Rua, na tela do parceiro, no painel (detalhes e formulário), na abertura do app e no checklist.
  Os valores salvos continuam `cliente` / `nossa` (`WATER` em `src/config.js`), então nada antigo quebra.

## Avaliação no Google no fim de cada lavagem (15/10/2026)
- Link em `BRAND.googleReview` (`src/config.js`): https://g.page/r/CagDSZqgbB-SECE/review
- **Modo Rua, tela de cobrança:** cartão "Peça a avaliação no Google" com o botão **Enviar**, que abre o WhatsApp
  do cliente com a mensagem e o link prontos (sem telefone cadastrado: "Copiar link").
- **Mensagem de "carro pronto" no WhatsApp** (menu do agendamento no painel): termina com o pedido e o link.
- **App do cliente:** botão "Avaliar no Google" no cartão "Lavagem concluída" e o link abaixo da nota no histórico.
- Vai para todos os clientes, qualquer que seja a nota: o Google proíbe pedir avaliação só para quem gostou.

## Horário, almoço e desconto da 1ª lavagem sem data (16/10/2026)
- Horário: segunda a sábado, das 8h às 17h, com **pausa para almoço das 13h às 14h** (`settings.lunch = { start: 13, end: 14 }`).
  Nenhuma lavagem é oferecida atravessando o almoço; os horários da tarde começam às 14h. Dá para mudar ou desligar em
  Configurações > Horários > "Pausa para almoço". O site e os dados do Google mostram 08:00–13:00 e 14:00–17:00.
- Promoção da 1ª lavagem (R$ 20 de desconto em todas as categorias): **último dia vazio = vale para sempre**.
  O servidor (client_book) aceita `promo.end` vazio desde a migração 017. O site mostra o desconto também na página
  pronta para o Google e numa pergunta frequente.
- Cartão de visita com o selo "R$ 20 OFF na 1ª lavagem" no verso (`impressos/v2/89x50mm`).
- (16/10, depois) **6 lavagens por dia com 1 equipe:** último horário de início às 17h (`lastStart: 17`), terminando até
  18h30 (`latestEnd: 18.5`), sem folga nem deslocamento extra na agenda (`safetyMin: 0`, `travelBuffer: 0`).
  Horários: 8:00, 9:30, 11:00, 14:00, 15:30 e 17:00 (hatch). Sedã/SUV vai até 15:30; grande porte não começa às 11:00
  (passaria do almoço). Ajustável em Configurações > Horários > "Último horário de início".
- (16/10, ajuste final) **20 min de deslocamento entre carros** e **horários fixos**: 8:00 · 9:50 · 11:40 · 14:00 · 15:50
  (`fixedSlots`, `travelBuffer: 20`). Almoço das 13:10 às 14:00 (`lunch: { start: '13:10', end: '14:00' }`).
  Cabem 5 hatch por dia, terminando por volta de 17:20. Sedã/SUV não pega 11:40 (passaria do almoço); grande porte só
  8:00, 9:50 e 14:00. Editável em Configurações > Horários > "Horários fixos".

## Antecedência mínima de 24 horas (26/10/2026)
O cliente só consegue agendar pelo site e pelo app com pelo menos **24 horas** de antecedência. Por exemplo, quem agenda às 21h de segunda só vê horários a partir de quarta às 8h, porque terça já não tem horário depois das 21h. Quem agenda às 10h de segunda vê terça a partir das 11:40.

- **Onde mudar:** Configurações › Horários › "Antecedência mínima" (de 0 a 72 horas). O valor fica em `settings.minAdvanceHours`.
- **No servidor:** o `client_book` recusa com o erro `ANTECEDENCIA` qualquer agendamento abaixo desse limite, contando no horário de Brasília (`supabase/migrations/018_antecedencia_24h.sql`, já aplicada).
- **Equipe:** pelo painel, continua podendo marcar em qualquer horário.

## Folgas e bloqueios (26/10/2026)
Em Configurações › Horários, o primeiro cartão é **Folgas e bloqueios**:
- **Escolher a data:** toque num dos próximos dias ou em "outra data".
- **O que bloquear:** "Dia inteiro" ou "Só alguns horários" (toque nos horários). Dá para escrever um motivo, que só a equipe vê.
- **Salvar:** salva na hora, sem precisar do botão Salvar da página. A lista embaixo mostra as datas bloqueadas, e a lixeira libera de novo.
- **No site e no app do cliente:** um dia inteiro bloqueado some da agenda, e os horários bloqueados não aparecem.
- **No servidor:** o `client_book` recusa com o erro `HORARIO_BLOQUEADO` (`supabase/migrations/019_folgas_bloqueios.sql`, já aplicada).
- **No painel da equipe:** ainda dá para marcar num horário bloqueado, para um encaixe combinado. Nesse caso aparece um aviso amarelo.
- **Lavagem já marcada:** o bloqueio não cancela nada. O cartão avisa quem está marcado para remarcar pela agenda.
- **Onde fica:** os dados ficam em `settings.blocks`. Datas que já passaram são apagadas sozinhas no próximo bloqueio.
