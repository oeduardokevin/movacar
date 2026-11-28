-- =====================================================================
-- 017 · Promoção de primeira lavagem sem data para acabar (16/10/2026)
-- promo.end vazio = vale para sempre (a partir de promo.start). Troca só a comparação
-- de datas do client_book; com promo.end preenchido continua igual.
-- (A pausa para almoço, settings.lunch, é só do app: o servidor não confere horário do dia.)
-- =====================================================================
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  if position($q$nullif(v_promo->>'end','') is null$q$ in d) = 0 then
    d := replace(d,
      $q$and v_date >= nullif(v_promo->>'start','')::date and v_date <= nullif(v_promo->>'end','')::date, false)$q$,
      $q$and v_date >= nullif(v_promo->>'start','')::date
              and (nullif(v_promo->>'end','') is null or v_date <= nullif(v_promo->>'end','')::date), false)$q$);
    if position($q$nullif(v_promo->>'end','') is null$q$ in d) = 0 then raise exception 'trecho da promoção não encontrado no client_book'; end if;
    execute d;
  end if;
end $mig$;
