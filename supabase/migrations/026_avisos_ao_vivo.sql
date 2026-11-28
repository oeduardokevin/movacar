-- =====================================================================
--  026 · Avisos "ao vivo" (o mais perto da Dynamic Island num app web)
--  1. Lembrete da lavagem 24 h antes do horário (antes era às 19 h da
--     véspera). Quem marcou em cima da hora continua recebendo às 19 h.
--  2. Resumo do dia para a equipe às 7 h: quantas lavagens, valor e horários.
--  3. Lavagem em andamento também avisa a equipe e o parceiro (não só o
--     cliente): o mesmo aviso vai sendo atualizado no início, em cada etapa
--     e no ✓ concluída, com "2ª de 4 hoje" e a próxima.
--  4. O aviso leva o placar do dia (para o número no ícone do app) e o
--     horário de início da lavagem.
--  Depende da função push-status com os eventos novos (31/10/2026).
-- =====================================================================

-- ---------------------------------------------------------------- dados do aviso
create or replace function public.push_ctx(p_secret text, p_booking text, p_sub text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare bk bookings; cl clients; pr partners; v_car jsonb;
  v_base text := 'https://zlbjckgjmfxgibzlcjbg.supabase.co/storage/v1/object/public/lavagens/';
begin
  if p_secret is null or p_secret <> (select value from app.secrets where key = 'push_secret') then raise exception 'ACAO_INVALIDA'; end if;
  if p_booking is not null then
    select * into bk from bookings where id = p_booking;
    if found then
      select * into cl from clients where id = bk.client_id;
      if bk.partner_id is not null then select * into pr from partners where id = bk.partner_id; end if;
      select e into v_car from jsonb_array_elements(coalesce(cl.data->'cars','[]'::jsonb)) e where e->>'id' = bk.data->>'carId' limit 1;
    end if;
  end if;
  return jsonb_build_object(
    'vapid', jsonb_build_object('public', (select value from app.secrets where key = 'vapid_public'), 'private', (select value from app.secrets where key = 'vapid_private')),
    'today', to_char(app.now_sp(), 'YYYY-MM-DD'),
    'booking', case when bk.id is null then null else jsonb_build_object(
      'id', bk.id, 'code', bk.code, 'status', bk.status, 'date', bk.date, 'start', bk.data->>'start', 'minutes', bk.data->'minutes',
      'total', bk.data->'total', 'size', bk.data->>'size', 'extras', bk.data->'extras', 'notes', bk.data->>'notes',
      'district', bk.data#>>'{address,district}', 'street', bk.data#>>'{address,street}', 'number', bk.data#>>'{address,number}',
      'payMethod', bk.data#>>'{payment,method}', 'workMinutes', bk.data->'workMinutes', 'cancelledBy', bk.data->>'cancelledBy',
      'rating', bk.data->'rating', 'ratingComment', bk.data->>'ratingComment',
      'car', v_car->>'model', 'color', v_car->>'color',
      'startedAt', bk.data->>'startedAt', 'finishedAt', bk.data->>'finishedAt', 'arrivedAt', bk.data->>'arrivedAt',
      -- só links da nossa pasta de fotos entram no aviso
      'photoBefore', case when (bk.data#>>'{photos,antes,url}') like v_base || '%' then bk.data#>>'{photos,antes,url}' end,
      'photoAfter', case when (bk.data#>>'{photos,depois,url}') like v_base || '%' then bk.data#>>'{photos,depois,url}' end,
      'name', coalesce(cl.data->>'name', ''), 'partnerId', bk.partner_id, 'partnerName', pr.data->>'name',
      'commission', coalesce((pr.data->>'commission')::numeric, (select (data->>'partnerCommission')::numeric from settings where id = 1), 70)) end,
    -- as lavagens do mesmo dia (placar "2 de 4", a próxima e o resumo da manhã); só primeiro nome e bairro
    'day', case when bk.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'start', x.data->>'start', 'status', x.status, 'total', x.data->'total',
        'partnerId', x.partner_id, 'name', split_part(trim(coalesce(c2.data->>'name', '')), ' ', 1), 'district', x.data#>>'{address,district}')
        order by x.data->>'start')
      from bookings x left join clients c2 on c2.id = x.client_id
      where x.date = bk.date and x.status <> 'cancelado'), '[]'::jsonb) end,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'sub', sub)) from push_subs
      where (p_sub is not null and id = p_sub)
         or (p_sub is null and bk.id is not null and (
              (kind = 'client' and client_id = bk.client_id)
           or kind = 'admin'
           or (kind = 'partner' and client_id = bk.partner_id)))), '[]'::jsonb)
  );
end $$;
revoke all on function public.push_ctx(text, text, text) from public, anon, authenticated;
grant execute on function public.push_ctx(text, text, text) to service_role;

-- ---------------------------------------------------------------- lembretes (cron a cada 10 min)
create or replace function app.push_reminders() returns void
language plpgsql security definer set search_path = public, app as $$
declare r record; n timestamp := app.now_sp(); v_first text;
begin
  -- 1 hora antes
  for r in select b.id from bookings b
    where b.date = n::date and b.status in ('agendado','confirmado')
      and (b.date + (b.data->>'start')::time) between n + interval '45 minutes' and n + interval '75 minutes'
      and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'lembrete') loop
    insert into app.push_sent(booking_id, event) values (r.id, 'lembrete') on conflict do nothing;
    perform app.push_send('lembrete', r.id);
  end loop;
  -- 24 horas antes (janela de 40 min; o cron passa a cada 10)
  for r in select b.id from bookings b
    where b.date between n::date and n::date + 2 and b.status in ('agendado','confirmado')
      and (b.date + (b.data->>'start')::time) between n + interval '23 hours 40 minutes' and n + interval '24 hours 20 minutes'
      and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'vespera') loop
    insert into app.push_sent(booking_id, event) values (r.id, 'vespera') on conflict do nothing;
    perform app.push_send('vespera', r.id);
  end loop;
  -- reserva: marcou com menos de 24 h e é para amanhã → às 19 h, como antes
  if extract(hour from n) = 19 then
    for r in select b.id from bookings b
      where b.date = n::date + 1 and b.status in ('agendado','confirmado')
        and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'vespera') loop
      insert into app.push_sent(booking_id, event) values (r.id, 'vespera') on conflict do nothing;
      perform app.push_send('vespera', r.id);
    end loop;
  end if;
  -- resumo do dia para a equipe, às 7 h
  if extract(hour from n) = 7 and not exists (select 1 from app.push_sent s where s.booking_id = 'dia:' || n::date and s.event = 'resumo') then
    select b.id into v_first from bookings b
      where b.date = n::date and b.status <> 'cancelado' order by b.data->>'start' limit 1;
    if v_first is not null then
      insert into app.push_sent(booking_id, event) values ('dia:' || n::date, 'resumo') on conflict do nothing;
      perform app.push_send('resumo', v_first);
    end if;
  end if;
  -- retorno: 5 dias depois da última lavagem concluída, às 10 h (só para a equipe)
  if extract(hour from n) = 10 then
    for r in select b.id from bookings b
      where b.status = 'concluido' and b.date = n::date - 5
        and b.data->'followUp' is null
        and not exists (select 1 from bookings x where x.client_id = b.client_id and x.id <> b.id and x.status <> 'cancelado'
                          and (x.date > b.date or (x.date = b.date and x.data->>'start' > b.data->>'start')))
        and not exists (select 1 from subscriptions s where s.client_id = b.client_id and s.status in ('ativa','pausada'))
        and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'retorno') loop
      insert into app.push_sent(booking_id, event) values (r.id, 'retorno') on conflict do nothing;
      perform app.push_send('retorno', r.id);
    end loop;
  end if;
  delete from app.push_sent where at < now() - interval '30 days';
end $$;

-- ---------------------------------------------------------------- etapas (cron a cada minuto)
-- Agora também para a equipe e o parceiro (antes só ia se o cliente tivesse os avisos ligados)
create or replace function app.push_stages() returns void
language plpgsql security definer set search_path = public, app as $$
declare r record; d record; v_el numeric; v_tot numeric; v_last text; v_min numeric;
begin
  for r in select b.id, b.data from bookings b
    where b.status = 'em_lavagem' and b.data->>'startedAt' is not null
      and (b.data->>'startedAt')::timestamptz > now() - interval '8 hours'
      and exists (select 1 from push_subs s where (s.kind = 'client' and s.client_id = b.client_id)
                                            or s.kind = 'admin'
                                            or (s.kind = 'partner' and s.client_id = b.partner_id)) loop
    v_tot := greatest(20, coalesce(nullif(r.data->>'minutes', '')::numeric, 60));
    v_el := extract(epoch from (now() - (r.data->>'startedAt')::timestamptz)) / 60;
    v_last := null;
    for d in select c.id from app.wash_cuts() c
      where v_el >= round(c.cut * v_tot)
        and not exists (select 1 from app.push_sent s where s.booking_id = r.id and s.event = 'etapa:' || c.id)
      order by c.pos loop
      insert into app.push_sent(booking_id, event) values (r.id, 'etapa:' || d.id) on conflict do nothing;
      v_last := d.id; -- se atrasou e pulou etapas, avisa só a mais recente
    end loop;
    if v_last is not null then perform app.push_send('etapa:' || v_last, r.id); end if;
  end loop;

  -- chegou e ainda não começou: lembrete aos 10 e aos 20 minutos
  for r in select b.id, b.data from bookings b
    where b.status = 'chegou' and b.data->>'arrivedAt' is not null
      and (b.data->>'arrivedAt')::timestamptz between now() - interval '3 hours' and now() - interval '10 minutes' loop
    v_min := extract(epoch from (now() - (r.data->>'arrivedAt')::timestamptz)) / 60;
    if v_min >= 20 and not exists (select 1 from app.push_sent s where s.booking_id = r.id and s.event = 'comecar2') then
      insert into app.push_sent(booking_id, event) values (r.id, 'comecar'), (r.id, 'comecar2') on conflict do nothing;
      perform app.push_send('comecar', r.id);
    elsif not exists (select 1 from app.push_sent s where s.booking_id = r.id and s.event = 'comecar') then
      insert into app.push_sent(booking_id, event) values (r.id, 'comecar') on conflict do nothing;
      perform app.push_send('comecar', r.id);
    end if;
  end loop;
exception when others then
  null; -- aviso nunca pode travar nada
end $$;
