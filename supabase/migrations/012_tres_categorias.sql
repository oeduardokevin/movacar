-- =====================================================================
--  012 · Três categorias de preço (08/10/2026)
--        Hatch pequeno (P) R$ 70 · Sedã e SUV (M) R$ 90 · Grande porte (G) R$ 110
--  Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
--
--  - client_book (migração 011) já cobra settings.prices[porte], então basta trocar os preços.
--  - XG é o porte antigo "Grande": segue o G, para aparelhos com o app desatualizado.
--  - Promoção de primeira lavagem: o G passa a ter preço próprio (R$ 60, igual ao M), e o servidor
--    passa a usá-lo para G e XG (trecho do client_book trocado no fim deste arquivo).
--  - Agendamentos já marcados mantêm o valor combinado.
-- =====================================================================

update public.settings
   set data = jsonb_set(
                jsonb_set(data, '{prices}', coalesce(data->'prices', '{}'::jsonb) || '{"P": 70, "M": 90, "G": 110, "XG": 110}'::jsonb),
                '{promo,prices}', coalesce(data#>'{promo,prices}', '{}'::jsonb) || '{"G": 60, "XG": 60}'::jsonb),
       updated_at = now()
 where id = 1;

-- Promoção: o grande porte (G e XG) passa a usar o próprio preço da promoção (prices.G).
-- Sem prices.G, vale o do M; sem nenhum dos dois, o preço único antigo. Troca só esse trecho do client_book da 011.
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  if position($q$when v_size in ('G','XG') then 'G'$q$ in d) = 0 then
    d := replace(d,
      $q$v_pp := coalesce(nullif(v_promo#>>array['prices', case when v_size = 'P' then 'P' else 'M' end], '')::numeric,$q$,
      $q$v_pp := coalesce(nullif(v_promo#>>array['prices', case when v_size = 'P' then 'P' when v_size in ('G','XG') then 'G' else 'M' end], '')::numeric,
                   nullif(v_promo#>>'{prices,M}', '')::numeric,$q$);
    execute d;
  end if;
end $mig$;
