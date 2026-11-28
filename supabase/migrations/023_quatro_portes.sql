-- =====================================================================
--  023 · Quatro categorias de carro (29/10/2026)
--  Os SUVs davam prejuízo no preço do sedã. Agora:
--    P   Hatch                    R$ 70  (1ª lavagem R$ 50)
--    M   Sedã e picape compacta   R$ 90  (1ª lavagem R$ 70)
--    SUV SUV                      R$ 110 (1ª lavagem R$ 90)   <- categoria nova
--    G   Grande porte             R$ 130 (1ª lavagem R$ 110)
--  Desconto da 1ª lavagem continua R$ 20 em todas. XG (porte antigo) segue o G.
--  Agendamentos e assinaturas que já existem NÃO mudam: cada um guardou o próprio preço.
--  Planos mensais: SUV fica com o preço que era do grande porte (195 / 369);
--  grande porte passa a 229 (quinzenal) e 435 (semanal).
--  Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Funções do servidor passam a aceitar o porte 'SUV'
--    (troca só os trechos que validam o porte, direto na versão que está no ar)
do $$
declare d text; n text;
begin
  -- agendamento pelo site/app
  d := pg_get_functiondef('public.client_book'::regproc);
  n := replace(d, $a$v_size not in ('P','M','G','XG')$a$, $b$v_size not in ('P','M','SUV','G','XG')$b$);
  n := replace(n, $a$case when v_size = 'P' then 'P' when v_size in ('G','XG') then 'G' else 'M' end$a$, $b$case when v_size = 'XG' then 'G' else v_size end$b$);
  n := replace(n, $a$case v_size when 'P' then 70 when 'M' then 80 when 'G' then 100 else 120 end$a$, $b$case v_size when 'P' then 70 when 'M' then 90 when 'SUV' then 110 else 130 end$b$);
  if n <> d then execute n; elsif position($c$'SUV'$c$ in d) = 0 then raise exception 'client_book: trecho não encontrado'; end if;

  -- assinatura do plano mensal
  d := pg_get_functiondef('public.client_subscribe'::regproc);
  n := replace(d, $a$v_size not in ('P','M','G')$a$, $b$v_size not in ('P','M','SUV','G')$b$);
  if n <> d then execute n; elsif position($c$'SUV'$c$ in d) = 0 then raise exception 'client_subscribe: trecho não encontrado'; end if;

  -- cliente cadastrando carro no perfil
  d := pg_get_functiondef('public.client_action'::regproc);
  n := replace(d, $a$p->>'size' in ('P','M','G','XG')$a$, $b$p->>'size' in ('P','M','SUV','G','XG')$b$);
  if n <> d then execute n; elsif position($c$'SUV'$c$ in d) = 0 then raise exception 'client_action: trecho não encontrado'; end if;
end $$;

-- 2) Preços, promoção, tempos e planos
update public.settings
   set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
         '{prices}', coalesce(data->'prices', '{}'::jsonb) || '{"P": 70, "M": 90, "SUV": 110, "G": 130, "XG": 130}'::jsonb),
         '{promo}', coalesce(data->'promo', '{"active": true, "start": "2026-10-20", "end": ""}'::jsonb)
                    || jsonb_build_object('price', 50, 'prices', coalesce(data#>'{promo,prices}', '{}'::jsonb) || '{"P": 50, "M": 70, "SUV": 90, "G": 110, "XG": 110}'::jsonb)),
         '{durations}', coalesce(data->'durations', '{"P": 90, "M": 120, "G": 180, "XG": 180}'::jsonb) || '{"SUV": 150}'::jsonb),
         '{dirtyMinutes}', coalesce(data->'dirtyMinutes', '{"P": 45, "M": 60, "G": 90, "XG": 90}'::jsonb) || '{"SUV": 75}'::jsonb),
         '{plans,freqs,quinzenal,prices}', coalesce(data#>'{plans,freqs,quinzenal,prices}', '{"P": 125, "M": 159}'::jsonb) || '{"SUV": 195, "G": 229}'::jsonb),
         '{plans,freqs,semanal,prices}', coalesce(data#>'{plans,freqs,semanal,prices}', '{"P": 239, "M": 299}'::jsonb) || '{"SUV": 369, "G": 435}'::jsonb),
       updated_at = now()
 where id = 1;
