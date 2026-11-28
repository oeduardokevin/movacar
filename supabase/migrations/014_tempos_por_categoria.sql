-- =====================================================================
--  014 · Tempo de lavagem por categoria + folga de segurança + lavagem pesada (10/10/2026)
--  Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
--
--  Medido nas primeiras lavagens (Gol G5: 1h40; Idea Adventure muito sujo: 3h):
--    - durations:    tempo do serviço por categoria (P 1h30, M 2h, G 3h). É o que o app usa para
--                    avançar as etapas que o cliente acompanha e os avisos no celular.
--    - dirtyMinutes: tempo a mais quando o cliente marca "carro muito sujo" (P +45, M +60, G +90).
--    - safetyMin:    folga de 20 min depois de cada lavagem, só na agenda (não entra nas etapas).
--  O cliente não vê esses tempos no site.
--
--  client_book passa a calcular a duração no servidor (não confia no número enviado pelo app)
--  e a somar a folga ao conferir se o horário está livre. A janela dos avisos de etapa vai de 4 h para 8 h.
-- =====================================================================

update public.settings
   set data = data
     || jsonb_build_object('safetyMin', coalesce((data->>'safetyMin')::int, 20))
     || jsonb_build_object('durations', coalesce(data->'durations', '{}'::jsonb) || '{"P": 90, "M": 120, "G": 180, "XG": 180}'::jsonb)
     || jsonb_build_object('dirtyMinutes', coalesce(data->'dirtyMinutes', '{}'::jsonb) || '{"P": 45, "M": 60, "G": 90, "XG": 90}'::jsonb),
       updated_at = now()
 where id = 1;

do $mig$
declare d text;
begin
  -- 1) client_book: duração calculada pelo porte (+ tempo da lavagem pesada) e folga de segurança na agenda
  d := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  if position('dirtyMinutes' in d) = 0 then
    d := replace(d,
      $q$v_minutes int := greatest(30, least(180, coalesce((b->>'minutes')::int, 60)));$q$,
      $q$v_minutes int := greatest(30, least(480,
                 coalesce(nullif(st#>>array['durations', case when b->>'size' = 'XG' then 'G' else b->>'size' end], '')::int, (b->>'minutes')::int, 60)
                 + case when (b->'extras') ? 'sujo' then coalesce(nullif(st#>>array['dirtyMinutes', case when b->>'size' = 'XG' then 'G' else b->>'size' end], '')::int, 0) else 0 end));$q$);
    d := replace(d,
      $q$v_buffer int := coalesce((st->>'travelBuffer')::int, 30);$q$,
      $q$v_buffer int := coalesce((st->>'travelBuffer')::int, 30) + coalesce((st->>'safetyMin')::int, 0);   -- deslocamento + folga de segurança$q$);
    execute d;
  end if;

  -- 2) avisos de etapa: lavagens de até 4h30 (grande porte muito sujo) continuam recebendo avisos
  d := pg_get_functiondef('app.push_stages()'::regprocedure);
  if position($q$interval '4 hours'$q$ in d) > 0 then
    d := replace(d, $q$interval '4 hours'$q$, $q$interval '8 hours'$q$);
    execute d;
  end if;
end $mig$;

-- 3) agendamentos ainda por fazer passam a ocupar o tempo novo na agenda
update public.bookings b
   set data = jsonb_set(b.data, '{minutes}', to_jsonb(
         coalesce((s.data#>>array['durations', case when b.data->>'size' = 'XG' then 'G' else b.data->>'size' end])::int, 90)
         + case when (b.data->'extras') ? 'sujo' then coalesce((s.data#>>array['dirtyMinutes', case when b.data->>'size' = 'XG' then 'G' else b.data->>'size' end])::int, 0) else 0 end)),
       updated_at = now()
  from public.settings s
 where s.id = 1
   and b.status in ('agendado', 'confirmado')
   and b.date >= (app.now_sp())::date
   and coalesce((b.data->>'minutes')::int, 0) < coalesce((s.data#>>array['durations', case when b.data->>'size' = 'XG' then 'G' else b.data->>'size' end])::int, 90);
