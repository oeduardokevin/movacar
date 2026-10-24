-- =====================================================================
--  Movacar — Pacote de avisos (push) para cliente, equipe e parceiro
--  Equipe ........ nova lavagem agendada (valor e dia no título),
--                  cancelamento feito pelo cliente, nova avaliação
--  Parceiro ...... lavagem enviada para você, remarcação, cancelamento,
--                  lembrete 1 h antes
--  Cliente ....... confirmada, véspera (19 h), 1 h antes, a caminho,
--                  chegamos, começamos, pronto, remarcada, cancelada
--  Todos ......... aviso de teste ao ativar no aparelho
--  Rode DEPOIS do 003_modo_rua_push.sql.
-- =====================================================================
create extension if not exists pg_cron;

-- inscrições agora têm tipo: client | admin | partner (client_id = dono)
alter table public.push_subs add column if not exists kind text not null default 'client';
create index if not exists push_subs_kind_idx on public.push_subs(kind, client_id);

-- evita lembrete repetido
create table if not exists app.push_sent (booking_id text not null, event text not null, at timestamptz not null default now(), primary key (booking_id, event));

-- ---------------------------------------------------------------- helpers
create or replace function app.push_send(p_event text, p_booking text, p_sub text default null) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if not exists (select 1 from push_subs) then return; end if;
  perform net.http_post(
    url := 'https://zlbjckgjmfxgibzlcjbg.supabase.co/functions/v1/push-status',
    body := jsonb_build_object('event', p_event, 'booking', p_booking, 'sub', p_sub, 'secret', (select value from app.secrets where key = 'push_secret')),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 8000);
exception when others then
  null; -- aviso nunca pode travar um agendamento
end $$;

create or replace function app.push_save(p_kind text, p_owner text, p jsonb) returns text
language plpgsql security definer set search_path = public, app as $$
declare v_ep text := p->>'endpoint'; v_id text;
begin
  if v_ep is null or v_ep !~ '^https://' or length(v_ep) > 1000 or (p#>>'{keys,p256dh}') is null or (p#>>'{keys,auth}') is null then raise exception 'DADOS_INVALIDOS'; end if;
  v_id := md5(v_ep);
  insert into push_subs(id, client_id, kind, sub) values (v_id, p_owner, p_kind, jsonb_build_object('endpoint', v_ep, 'keys', p->'keys'))
  on conflict (id) do update set client_id = excluded.client_id, kind = excluded.kind, sub = excluded.sub, created_at = now();
  -- no máximo 8 aparelhos por pessoa
  delete from push_subs where kind = p_kind and client_id = p_owner
    and id not in (select id from push_subs where kind = p_kind and client_id = p_owner order by created_at desc limit 8);
  return v_id;
end $$;

-- ---------------------------------------------------------------- gatilho: o que muda gera aviso
create or replace function app.push_notify() returns trigger language plpgsql security definer set search_path = public, app as $$
begin
  if not exists (select 1 from push_subs) then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'cancelado' and coalesce(new.data->>'source', 'cliente') <> 'equipe' then perform app.push_send('nova', new.id); end if;
    if new.partner_id is not null and new.status <> 'cancelado' then perform app.push_send('atribuida', new.id); end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status in ('confirmado','a_caminho','chegou','em_lavagem','concluido') then perform app.push_send(new.status, new.id); end if;
    if new.status = 'cancelado' then perform app.push_send('cancelada', new.id); end if;
  end if;
  if new.partner_id is not null and new.partner_id is distinct from old.partner_id and new.status not in ('cancelado','concluido') then
    perform app.push_send('atribuida', new.id);
  end if;
  if new.status not in ('cancelado','concluido') and new.status = old.status
     and (new.date is distinct from old.date or (new.data->>'start') is distinct from (old.data->>'start')) then
    perform app.push_send('remarcada', new.id);
  end if;
  if (new.data->'rating') is not null and (old.data->'rating') is null then perform app.push_send('avaliacao', new.id); end if;
  return new;
end $$;
drop trigger if exists bookings_push on public.bookings;
create trigger bookings_push after insert or update on public.bookings for each row execute function app.push_notify();

-- ---------------------------------------------------------------- lembretes (rodam a cada 10 min)
create or replace function app.push_reminders() returns void language plpgsql security definer set search_path = public, app as $$
declare r record; n timestamp := app.now_sp();
begin
  -- 1 hora antes
  for r in select b.id from bookings b
    where b.date = n::date and b.status in ('agendado','confirmado')
      and (b.date + (b.data->>'start')::time) between n + interval '45 minutes' and n + interval '75 minutes'
      and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'lembrete') loop
    insert into app.push_sent(booking_id, event) values (r.id, 'lembrete') on conflict do nothing;
    perform app.push_send('lembrete', r.id);
  end loop;
  -- véspera, às 19 h
  if extract(hour from n) = 19 then
    for r in select b.id from bookings b
      where b.date = n::date + 1 and b.status in ('agendado','confirmado')
        and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'vespera') loop
      insert into app.push_sent(booking_id, event) values (r.id, 'vespera') on conflict do nothing;
      perform app.push_send('vespera', r.id);
    end loop;
  end if;
  delete from app.push_sent where at < now() - interval '30 days';
end $$;
select cron.schedule('movacar-lembretes', '*/10 * * * *', 'select app.push_reminders()');

-- ---------------------------------------------------------------- contexto para a função de envio (só chave de serviço)
create or replace function public.push_ctx(p_secret text, p_booking text, p_sub text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare bk bookings; cl clients; pr partners; v_car jsonb;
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
      'name', coalesce(cl.data->>'name', ''), 'partnerId', bk.partner_id, 'partnerName', pr.data->>'name',
      'commission', coalesce((pr.data->>'commission')::numeric, (select (data->>'partnerCommission')::numeric from settings where id = 1), 70)) end,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'sub', sub)) from push_subs
      where (p_sub is not null and id = p_sub)
         or (p_sub is null and bk.id is not null and (
              (kind = 'client' and client_id = bk.client_id)
           or kind = 'admin'
           or (kind = 'partner' and client_id = bk.partner_id)))), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------- equipe: ativar avisos no aparelho
create or replace function public.admin_push(p_token uuid, p_action text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare v_id text;
begin
  perform app.check_admin(p_token);
  if p_action = 'subscribe' then
    v_id := app.push_save('admin', 'admin', p->'sub');
    perform app.push_send('teste', null, v_id);
  elsif p_action = 'unsubscribe' then
    delete from push_subs where id = md5(coalesce(p->>'endpoint','')) and kind = 'admin';
  elsif p_action = 'test' then
    perform app.push_send('teste', null, md5(coalesce(p->>'endpoint','')));
  elsif p_action <> 'count' then raise exception 'ACAO_INVALIDA'; end if;
  return jsonb_build_object('devices', (select count(*) from push_subs where kind = 'admin'));
end $$;

-- ---------------------------------------------------------------- cliente: marca quem cancelou + teste
create or replace function public.client_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients; bk bookings; v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_id text;
begin
  select * into c from clients where token = p_token;
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
  if p_action in ('cancel','rate') then
    select * into bk from bookings where id = p->>'id' and client_id = c.id;
    if not found then raise exception 'NAO_ENCONTRADO'; end if;
  end if;
  if p_action = 'cancel' then
    if bk.status not in ('agendado','confirmado') or (bk.date + (bk.data->>'start')::time) < app.now_sp() + interval '2 hours' then raise exception 'NAO_PODE_CANCELAR'; end if;
    perform app.upsert('bookings', bk.data || jsonb_build_object('status','cancelado','cancelledBy','cliente','history', coalesce(bk.data->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('status','cancelado','at', v_now))));
  elsif p_action = 'rate' then
    if bk.status <> 'concluido' then raise exception 'NAO_PODE_AVALIAR'; end if;
    perform app.upsert('bookings', bk.data || jsonb_build_object('rating', least(5, greatest(1, (p->>'rating')::int)), 'ratingComment', left(coalesce(p->>'comment',''), 300)));
  elsif p_action = 'profile' then
    perform app.upsert('clients', c.data || jsonb_build_object('id', c.id, 'name', left(coalesce(nullif(trim(p->>'name'),''), c.data->>'name'), 80), 'email', left(coalesce(p->>'email',''), 120)));
  elsif p_action = 'add_car' then
    perform app.upsert('clients', c.data || jsonb_build_object('id', c.id, 'cars', coalesce(c.data->'cars','[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'id', 'car_' || substr(md5(random()::text), 1, 10), 'model', left(coalesce(p->>'model','Carro'), 40), 'color', left(coalesce(p->>'color',''), 30),
      'plate', left(coalesce(p->>'plate',''), 10), 'size', case when p->>'size' in ('P','M','G','XG') then p->>'size' else 'M' end))));
  elsif p_action = 'remove_car' then
    perform app.upsert('clients', c.data || jsonb_build_object('id', c.id, 'cars', coalesce((select jsonb_agg(e) from jsonb_array_elements(c.data->'cars') e where e->>'id' <> p->>'id'), '[]'::jsonb)));
  elsif p_action = 'push_subscribe' then
    v_id := app.push_save('client', c.id, p->'sub');
    perform app.push_send('teste', null, v_id);
  elsif p_action = 'push_unsubscribe' then
    delete from push_subs where client_id = c.id and kind = 'client' and id = md5(coalesce(p->>'endpoint',''));
  elsif p_action = 'push_test' then
    perform app.push_send('teste', null, (select id from push_subs where client_id = c.id and kind = 'client' and id = md5(coalesce(p->>'endpoint',''))));
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.client_payload((select x from clients x where x.id = c.id));
end $$;

-- ---------------------------------------------------------------- parceiro: avisos no aparelho
create or replace function public.partner_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  pr partners; bk bookings; cl clients; tx transactions; v_id text;
  st jsonb := (select data from settings where id = 1);
  flow text[] := array['agendado','confirmado','a_caminho','chegou','em_lavagem','concluido'];
  cur int; nxt text; pct numeric; extra jsonb := '{}'::jsonb;
  v_total numeric; v_method text; v_fee_pct numeric := 0; v_fee numeric := 0; v_base numeric;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_today text := to_char(app.now_sp(), 'YYYY-MM-DD');
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then raise exception 'SESSAO_INVALIDA'; end if;

  if p_action = 'push_subscribe' then
    v_id := app.push_save('partner', pr.id, p->'sub');
    perform app.push_send('teste', null, v_id);
    return app.partner_payload(pr);
  elsif p_action = 'push_unsubscribe' then
    delete from push_subs where client_id = pr.id and kind = 'partner' and id = md5(coalesce(p->>'endpoint',''));
    return app.partner_payload(pr);
  elsif p_action = 'push_test' then
    perform app.push_send('teste', null, (select id from push_subs where client_id = pr.id and kind = 'partner' and id = md5(coalesce(p->>'endpoint',''))));
    return app.partner_payload(pr);
  end if;

  select * into bk from bookings where id = p->>'id' and partner_id = pr.id;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  select * into cl from clients where id = bk.client_id;
  pct := coalesce((pr.data->>'commission')::numeric, 70);
  v_total := (bk.data->>'total')::numeric;

  if p_action = 'status' then
    cur := array_position(flow, bk.status); nxt := p->>'status';
    if cur is null or not (array_position(flow, nxt) = cur + 1 or (bk.status = 'a_caminho' and nxt = 'em_lavagem')) then raise exception 'STATUS_INVALIDO'; end if;
    if nxt = 'a_caminho' then extra := jsonb_build_object('departedAt', v_now);
    elsif nxt = 'chegou' then extra := jsonb_build_object('arrivedAt', v_now);
    elsif nxt = 'em_lavagem' then extra := jsonb_build_object('startedAt', v_now);
    elsif nxt = 'concluido' then
      extra := jsonb_build_object('finishedAt', v_now, 'workMinutes',
        case when bk.data->>'startedAt' is not null then greatest(1, round(extract(epoch from (now() - (bk.data->>'startedAt')::timestamptz)) / 60)) end);
    end if;
    perform app.upsert('bookings', bk.data || extra || jsonb_build_object('status', nxt, 'history', coalesce(bk.data->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', nxt, 'at', v_now))));
    if nxt = 'concluido' and not exists (select 1 from transactions where booking_id = bk.id and data->>'category' = 'Repasse a parceiro') then
      perform app.upsert('transactions', jsonb_build_object('id', 't_' || substr(md5(random()::text), 1, 12), 'type', 'saida', 'category', 'Repasse a parceiro',
        'amount', round(v_total * pct / 100, 2), 'description', 'Repasse ' || (pr.data->>'name') || ' · ' || bk.code,
        'date', bk.date, 'method', 'Pix', 'bookingId', bk.id, 'partnerId', pr.id));
    end if;

  elsif p_action = 'pay' then
    if bk.status <> 'concluido' or bk.data#>>'{payment,status}' = 'pago' then raise exception 'NAO_PODE_PAGAR'; end if;
    v_method := coalesce(nullif(p->>'method',''), 'Pix');
    if v_method not in ('Pix','Crédito','Débito','Cartão','Dinheiro') then raise exception 'DADOS_INVALIDOS'; end if;
    v_fee_pct := case when v_method in ('Crédito','Cartão') then coalesce((st#>>'{cardFees,credito}')::numeric, 0)
                      when v_method = 'Débito' then coalesce((st#>>'{cardFees,debito}')::numeric, 0) else 0 end;
    v_fee := round(v_total * v_fee_pct / 100, 2);
    perform app.upsert('bookings', bk.data || jsonb_build_object('payment', jsonb_build_object('method', v_method, 'status', 'pago', 'paidAt', v_now, 'fee', v_fee)));
    perform app.upsert('transactions', jsonb_build_object('id', 't_' || substr(md5(random()::text), 1, 12), 'type', 'entrada', 'category', 'Lavagem',
      'amount', v_total, 'description', bk.code || ' · ' || coalesce(cl.data->>'name','Cliente'), 'date', v_today, 'method', v_method, 'bookingId', bk.id));
    if v_fee > 0 then
      perform app.upsert('transactions', jsonb_build_object('id', 't_' || substr(md5(random()::text), 1, 12), 'type', 'saida', 'category', 'Taxa de cartão',
        'amount', v_fee, 'description', 'Taxa ' || v_method || ' · ' || bk.code, 'date', v_today, 'method', v_method, 'bookingId', bk.id));
    end if;
    v_base := case when coalesce((st->>'partnerPaysCardFee')::boolean, true) then v_total - v_fee else v_total end;
    for tx in select * from transactions where booking_id = bk.id and data->>'category' = 'Repasse a parceiro' loop
      perform app.upsert('transactions', tx.data || jsonb_build_object('amount', round(v_base * pct / 100, 2)));
    end loop;
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.partner_payload(pr);
end $$;

-- ---------------------------------------------------------------- permissões
revoke all on function app.push_send(text, text, text), app.push_save(text, text, jsonb), app.push_notify(), app.push_reminders() from public, anon, authenticated;
revoke execute on function public.push_ctx(text, text, text) from public, anon, authenticated;
grant execute on function public.push_ctx(text, text, text) to service_role;
revoke execute on function public.admin_push(uuid, text, jsonb) from public, authenticated;
grant execute on function public.admin_push(uuid, text, jsonb) to anon;
grant execute on function public.client_action(uuid, text, jsonb), public.partner_action(uuid, text, jsonb) to anon;
revoke execute on function public.client_action(uuid, text, jsonb), public.partner_action(uuid, text, jsonb) from authenticated;
