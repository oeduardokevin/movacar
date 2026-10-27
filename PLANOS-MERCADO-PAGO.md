# Planos mensais + Mercado Pago: como ativar

O código dos planos já está no site. As peças são:

- a página `/app/plano`;
- o "Planos mensais" no painel;
- os preços em Configurações › Preços;
- a seção "Planos mensais" na página inicial.

Para a cobrança automática funcionar, faltam 3 passos.

## 1. Banco (Supabase)
Aplicar, nesta ordem, as migrações:
- `supabase/migrations/020_planos_mensais.sql`: tabela de assinaturas, cálculo do plano no servidor e eventos do Mercado Pago;
- `supabase/migrations/021_aviso_retorno.sql`: aviso de retorno no celular da equipe, 5 dias depois da lavagem.

Para aplicar, o Claude faz com a sua autorização, ou você cola cada arquivo em Supabase › SQL Editor › Run.

## 2. Credencial do Mercado Pago
1. Entre em **mercadopago.com.br/developers** com a conta da Movacar e abra **Suas integrações**.
2. Clique em **Criar aplicação**:
   - nome: `Movacar Planos`;
   - tipo de pagamento: **Pagamentos online**;
   - produto: **Assinaturas**.
3. Abra a aplicação, vá em **Credenciais de produção** e copie o **Access Token**. Ele começa com `APP_USR-`.
   - **Não mande o token por mensagem para ninguém, nem para o Claude.**
4. No Supabase, abra o projeto movacar e vá em **Edge Functions › Secrets › Add new secret**:
   - Name `MP_ACCESS_TOKEN`, Value: o token copiado.
   - *(depois do passo 3)* Name `MP_WEBHOOK_SECRET`, Value: a assinatura secreta das notificações.

> Por que no Supabase e não na Vercel: a função que cria e cancela as assinaturas e recebe os avisos de pagamento roda no Supabase, ao lado do banco. Na Vercel o token ficaria num lugar que não usa ele, e seria preciso guardar também a chave mestra do banco lá.

## 3. Função e notificações
1. Publicar a função `supabase/functions/mp-assinatura` com **verify_jwt desligado**. O Claude faz isso pelo conector, com a sua autorização.
   - Publicar também a nova versão de `supabase/functions/push-status`, que tem o aviso "retorno" para a equipe.
2. No Mercado Pago, abra **Suas integrações › Movacar Planos › Webhooks › Configurar notificações**:
   - URL de produção: `https://zlbjckgjmfxgibzlcjbg.supabase.co/functions/v1/mp-assinatura`
   - Eventos: **Planos e assinaturas** (assinaturas e pagamentos autorizados).
   - Salve e copie a **assinatura secreta** para o secret `MP_WEBHOOK_SECRET` (passo 2).

## Como funciona
1. O cliente escolhe a frequência, o porte, o endereço, o dia e o horário fixo.
2. O site mostra o total:
   - plano + deslocamento por visita × visitas;
   - no 1º mês, R$ 20 de desconto para quem nunca lavou.
3. O servidor recalcula tudo e cria a assinatura "aguardando pagamento".
4. A função abre o checkout do Mercado Pago e o cliente paga com cartão.
   - O e-mail precisa ser o da conta Mercado Pago dele, ou ele cria uma conta na hora.
5. O Mercado Pago avisa a função:
   - a assinatura fica **Ativa**;
   - cada pagamento aprovado entra no Financeiro como "Plano mensal";
   - depois do 1º mês com desconto, a cobrança volta sozinha ao valor cheio.
6. No painel › Planos mensais:
   - **Gerar lavagens do mês** cria as visitas do horário fixo na agenda, já pagas pelo plano;
   - **Cancelar plano** também para a cobrança no Mercado Pago.

## Teste antes de divulgar
Use as **credenciais de teste** (Suas integrações › Credenciais de teste) e um comprador de teste. Assine um plano pelo site e confira:
- a assinatura ativa no painel;
- a entrada no Financeiro.

Depois troque para o token de produção.
