-- =====================================================================
--  Movacar — Modo Rua, tempo de serviço, taxa de cartão e notificações push
--  * Novo passo "chegou" (equipe no local) entre "a caminho" e "lavando"
--  * Marca saída, chegada, início, fim e minutos de serviço na lavagem
--  * Pagamento registra a taxa do cartão e recalcula o repasse do parceiro
--  * Inscrições de notificação do cliente + gatilho que chama a função de envio
-- =====================================================================
create extension if not exists pg_net;

-- ---------------------------------------------------------------- inscrições push
create table if not exists public.push_subs (
  id text primary key,
  client_id text not null,
  sub jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_client_idx on public.push_subs(client_id);
alter table public.push_subs enable row level security;

-- segredo interno entre o banco e a função de envio (gerado aqui, nunca sai do servidor)
insert into app.secrets(key, value) values ('push_secret', encode(extensions.gen_random_bytes(24), 'hex')) on conflict (key) do nothing;

-- ---------------------------------------------------------------- público: chave pública do push
create or replace function public.get_public() returns jsonb language sql security definer set search_path = public, app as $$
  select jsonb_build_object(
    'settings', (select data - 'adminPin' from settings where id = 1),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'date', data->>'date', 'start', data->>'start', 'minutes', (data->>'minutes')::int))
             from bookings where status <> 'cancelado' and date between (app.now_sp())::date - 1 and (app.now_sp())::date + 70), '[]'::jsonb),
    'vapidPublic', (select value from app.secrets where key = 'vapid_public'),
    'server_time', now()
  )
$$;

-- ---------------------------------------------------------------- cliente: ativar avisos
create or replace function public.client_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients; bk bookings; v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_ep text;
begin
  select * into c from clients where token = p_token;
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
  if p_action in ('cancel','rate') then
    select * into bk from bookings where id = p->>'id' and client_id = c.id;
    if not found then raise exception 'NAO_ENCONTRADO'; end if;
  end if;
  if p_action = 'cancel' then
    if bk.status not in ('agendado','confirmado') or (bk.date + (bk.data->>'start')::time) < app.now_sp() + interval '2 hours' then raise exception 'NAO_PODE_CANCELAR'; end if;
    perform app.upsert('bookings', bk.data || jsonb_build_object('status','cancelado','history', coalesce(bk.data->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('status','cancelado','at', v_now))));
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
    v_ep := p#>>'{sub,endpoint}';
    if v_ep is null or v_ep !~ '^https://' or length(v_ep) > 1000 or (p#>>'{sub,keys,p256dh}') is null or (p#>>'{sub,keys,auth}') is null then raise exception 'DADOS_INVALIDOS'; end if;
    insert into push_subs(id, client_id, sub) values (md5(v_ep), c.id, jsonb_build_object('endpoint', v_ep, 'keys', p#>'{sub,keys}'))
    on conflict (id) do update set client_id = excluded.client_id, sub = excluded.sub, created_at = now();
    -- no máximo 5 aparelhos por cliente
    delete from push_subs where client_id = c.id and id not in (select id from push_subs where client_id = c.id order by created_at desc limit 5);
  elsif p_action = 'push_unsubscribe' then
    delete from push_subs where client_id = c.id and id = md5(coalesce(p->>'endpoint',''));
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.client_payload((select x from clients x where x.id = c.id));
end $$;

-- ---------------------------------------------------------------- parceiro: fluxo com "chegou", tempos e taxa
create or replace function public.partner_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  pr partners; bk bookings; cl clients; tx transactions;
  st jsonb := (select data from settings where id = 1);
  flow text[] := array['agendado','confirmado','a_caminho','chegou','em_lavagem','concluido'];
  cur int; nxt text; pct numeric; extra jsonb := '{}'::jsonb;
  v_total numeric; v_method text; v_fee_pct numeric := 0; v_fee numeric := 0; v_base numeric;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_today text := to_char(app.now_sp(), 'YYYY-MM-DD');
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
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
    -- repasse sobre o valor líquido quando a taxa é dividida com o parceiro
    v_base := case when coalesce((st->>'partnerPaysCardFee')::boolean, true) then v_total - v_fee else v_total end;
    for tx in select * from transactions where booking_id = bk.id and data->>'category' = 'Repasse a parceiro' loop
      perform app.upsert('transactions', tx.data || jsonb_build_object('amount', round(v_base * pct / 100, 2)));
    end loop;
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.partner_payload(pr);
end $$;

-- ---------------------------------------------------------------- gatilho: status mudou -> avisa o cliente
create or replace function app.push_notify() returns trigger language plpgsql security definer set search_path = public, app as $$
begin
  if new.status is distinct from old.status and new.status in ('a_caminho','chegou','em_lavagem','concluido')
     and exists (select 1 from push_subs where client_id = new.client_id) then
    perform net.http_post(
      url := 'https://zlbjckgjmfxgibzlcjbg.supabase.co/functions/v1/push-status',
      body := jsonb_build_object('booking', new.id, 'secret', (select value from app.secrets where key = 'push_secret')),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 8000);
  end if;
  return new;
end $$;
drop trigger if exists bookings_push on public.bookings;
create trigger bookings_push after update of status on public.bookings for each row execute function app.push_notify();

-- ---------------------------------------------------------------- usadas SÓ pela função de envio (chave de serviço)
create or replace function public.push_context(p_secret text, p_booking text) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare bk bookings; cl clients;
begin
  if p_secret is null or p_secret <> (select value from app.secrets where key = 'push_secret') then raise exception 'ACAO_INVALIDA'; end if;
  select * into bk from bookings where id = p_booking;
  if found then select * into cl from clients where id = bk.client_id; end if;
  return jsonb_build_object(
    'vapid', jsonb_build_object('public', (select value from app.secrets where key = 'vapid_public'), 'private', (select value from app.secrets where key = 'vapid_private')),
    'booking', case when bk.id is null then null else jsonb_build_object('id', bk.id, 'code', bk.code, 'status', bk.status, 'total', bk.data->'total',
      'workMinutes', bk.data->'workMinutes', 'car', (select e->>'model' from jsonb_array_elements(coalesce(cl.data->'cars','[]'::jsonb)) e where e->>'id' = bk.data->>'carId' limit 1),
      'name', split_part(coalesce(cl.data->>'name',''), ' ', 1)) end,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'sub', sub)) from push_subs where client_id = bk.client_id), '[]'::jsonb)
  );
end $$;

create or replace function public.push_set_vapid(p_secret text, p_public text, p_private text) returns boolean language plpgsql security definer set search_path = public, app as $$
begin
  if p_secret is null or p_secret <> (select value from app.secrets where key = 'push_secret') then raise exception 'ACAO_INVALIDA'; end if;
  if exists (select 1 from app.secrets where key = 'vapid_private') then return false; end if;
  insert into app.secrets(key, value) values ('vapid_public', p_public), ('vapid_private', p_private) on conflict (key) do nothing;
  return true;
end $$;

create or replace function public.push_drop(p_secret text, p_ids text[]) returns void language plpgsql security definer set search_path = public, app as $$
begin
  if p_secret is null or p_secret <> (select value from app.secrets where key = 'push_secret') then raise exception 'ACAO_INVALIDA'; end if;
  delete from push_subs where id = any(p_ids);
end $$;

-- ---------------------------------------------------------------- permissões
revoke all on function app.push_notify() from public, anon, authenticated;
revoke execute on function public.push_context(text, text), public.push_set_vapid(text, text, text), public.push_drop(text, text[]) from public, anon, authenticated;
grant execute on function public.push_context(text, text), public.push_set_vapid(text, text, text), public.push_drop(text, text[]) to service_role;
grant execute on function public.get_public(), public.client_action(uuid, text, jsonb), public.partner_action(uuid, text, jsonb) to anon;
revoke execute on function public.get_public(), public.client_action(uuid, text, jsonb), public.partner_action(uuid, text, jsonb) from authenticated;

-- ---------------------------------------------------------------- 1ª execução: cria as chaves do push
-- (a função push-status precisa estar publicada antes; se não estiver, nada acontece)
select net.http_post(
  url := 'https://zlbjckgjmfxgibzlcjbg.supabase.co/functions/v1/push-status',
  body := jsonb_build_object('secret', (select value from app.secrets where key = 'push_secret')),
  headers := '{"Content-Type": "application/json"}'::jsonb);
