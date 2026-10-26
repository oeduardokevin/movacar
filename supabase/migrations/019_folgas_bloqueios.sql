-- =====================================================================
--  019 · Folgas e bloqueios (Configurações › Horários)
--  settings.blocks = { 'AAAA-MM-DD': { "all": true, "note": "" } | { "times": ["08:00", "09:50"], "note": "" } }
--  O client_book recusa (erro HORARIO_BLOQUEADO) agendamento de cliente num dia inteiro bloqueado
--  ou num horário bloqueado. A equipe, pelo painel, continua podendo marcar (com aviso na tela).
--  Pode rodar mais de uma vez: só altera o client_book se a regra ainda não estiver nele.
-- =====================================================================

update public.settings
   set data = data || jsonb_build_object('blocks', coalesce(data->'blocks', '{}'::jsonb)),
       updated_at = now()
 where id = 1 and data->'blocks' is null;

do $mig$
declare
  d text := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  anchor text := '  if v_price <= 0 then v_price :=';
begin
  if position('HORARIO_BLOQUEADO' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'client_book mudou: ponto de inserção não encontrado'; end if;
  d := replace(d, anchor,
    '  -- folgas e bloqueios da equipe: dia inteiro (all) ou horários específicos (times)' || chr(10) ||
    '  if coalesce((st#>>array[''blocks'', v_date::text, ''all''])::boolean, false)' || chr(10) ||
    '     or coalesce((st#>array[''blocks'', v_date::text, ''times'']) ? v_start, false) then' || chr(10) ||
    '    raise exception ''HORARIO_BLOQUEADO'';' || chr(10) ||
    '  end if;' || chr(10) || anchor);
  execute d;
end
$mig$;
