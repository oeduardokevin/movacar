-- =====================================================================
--  018 · Antecedência mínima de 24 horas para o cliente agendar
--  O client_book recusa (erro ANTECEDENCIA) lavagens marcadas para menos de
--  settings.minAdvanceHours horas a partir de agora (horário de Brasília). Padrão: 24.
--  Vale para o site e o app do cliente. A equipe, pelo painel, continua marcando em qualquer horário.
--  Pode rodar mais de uma vez: só altera o client_book se a regra ainda não estiver nele.
-- =====================================================================

update public.settings
   set data = data || jsonb_build_object('minAdvanceHours', coalesce(nullif(data->>'minAdvanceHours','')::int, 24)),
       updated_at = now()
 where id = 1;

do $mig$
declare
  d text := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  anchor text := '  if v_price <= 0 then v_price :=';
begin
  if position('ANTECEDENCIA' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'client_book mudou: ponto de inserção não encontrado'; end if;
  d := replace(d, anchor,
    '  -- antecedência mínima (settings.minAdvanceHours, padrão 24 h) contada a partir de agora, no horário de Brasília' || chr(10) ||
    '  if (v_date + v_start::time) < app.now_sp() + make_interval(hours => greatest(0, coalesce(nullif(st->>''minAdvanceHours'','''')::int, 24))) then' || chr(10) ||
    '    raise exception ''ANTECEDENCIA'';' || chr(10) ||
    '  end if;' || chr(10) || anchor);
  execute d;
end
$mig$;
