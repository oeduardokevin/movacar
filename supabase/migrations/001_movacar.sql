-- =====================================================================
--  Movacar — banco de dados (Supabase / Postgres)
--  Tabelas guardam cada registro do app como JSON (data) + colunas de busca.
--  Acesso SOMENTE por funções (RPC). RLS ligada sem políticas = ninguém lê
--  as tabelas direto com a chave pública.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table if not exists public.settings (id int primary key default 1, data jsonb not null default '{}', updated_at timestamptz not null default now());
create table if not exists public.clients (id text primary key, phone text, token uuid, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.partners (id text primary key, phone text, token uuid, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.bookings (id text primary key, code text, client_id text, partner_id text, date date, status text, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.transactions (id text primary key, booking_id text, partner_id text, date date, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.applications (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.deletions (collection text not null, id text not null, at timestamptz not null default now(), primary key (collection, id));
create table if not exists app.secrets (key text primary key, value text not null);
create table if not exists app.admin_sessions (token uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '30 days');
create table if not exists app.login_failures (at timestamptz not null default now(), kind text not null);

create index if not exists clients_phone_idx on public.clients(phone);
create index if not exists clients_token_idx on public.clients(token);
create index if not exists partners_phone_idx on public.partners(phone);
create index if not exists bookings_date_idx on public.bookings(date);
create index if not exists bookings_client_idx on public.bookings(client_id);
create index if not exists bookings_partner_idx on public.bookings(partner_id);
create index if not exists bookings_code_idx on public.bookings(code);
create index if not exists tx_partner_idx on public.transactions(partner_id);

alter table public.settings enable row level security;
alter table public.clients enable row level security;
alter table public.partners enable row level security;
alter table public.bookings enable row level security;
alter table public.transactions enable row level security;
alter table public.applications enable row level security;
alter table public.deletions enable row level security;

insert into public.settings (id, data) values (1, '{}') on conflict do nothing;

-- ---------------------------------------------------------------- helpers (schema privado)
create or replace function app.now_sp() returns timestamp language sql stable as $$ select (now() at time zone 'America/Sao_Paulo') $$;

create or replace function app.check_admin(p_token uuid) returns void language plpgsql security definer set search_path = public, app as $$
begin
  if p_token is null or not exists (select 1 from app.admin_sessions where token = p_token and expires_at > now()) then
    raise exception 'SESSAO_INVALIDA' using errcode = 'P0001';
  end if;
end $$;

create or replace function app.too_many_failures(p_kind text) returns boolean language sql security definer set search_path = app as $$
  select count(*) >= 10 from app.login_failures where kind = p_kind and at > now() - interval '15 minutes'
$$;

create or replace function app.upsert(c text, d jsonb) returns void language plpgsql security definer set search_path = public, app as $$
declare i text := d->>'id';
begin
  if i is null then return; end if;
  if c = 'clients' then
    insert into clients(id, phone, data, updated_at) values (i, regexp_replace(coalesce(d->>'phone',''), '\D', '', 'g'), d, now())
    on conflict (id) do update set phone = excluded.phone, data = excluded.data, updated_at = now();
  elsif c = 'partners' then
    insert into partners(id, phone, data, updated_at) values (i, regexp_replace(coalesce(d->>'phone',''), '\D', '', 'g'), d, now())
    on conflict (id) do update set phone = excluded.phone, data = excluded.data, updated_at = now();
  elsif c = 'bookings' then
    insert into bookings(id, code, client_id, partner_id, date, status, data, updated_at)
    values (i, d->>'code', d->>'clientId', nullif(d->>'partnerId',''), (d->>'date')::date, d->>'status', d, now())
    on conflict (id) do update set code = excluded.code, client_id = excluded.client_id, partner_id = excluded.partner_id,
      date = excluded.date, status = excluded.status, data = excluded.data, updated_at = now();
  elsif c = 'transactions' then
    insert into transactions(id, booking_id, partner_id, date, data, updated_at)
    values (i, d->>'bookingId', d->>'partnerId', (d->>'date')::date, d, now())
    on conflict (id) do update set booking_id = excluded.booking_id, partner_id = excluded.partner_id, date = excluded.date, data = excluded.data, updated_at = now();
  elsif c = 'applications' then
    insert into applications(id, data, updated_at) values (i, d, now())
    on conflict (id) do update set data = excluded.data, updated_at = now();
  end if;
  delete from deletions where collection = c and id = i;
end $$;

create or replace function app.remove(c text, i text) returns void language plpgsql security definer set search_path = public, app as $$
begin
  if c = 'clients' then delete from clients where id = i;
  elsif c = 'partners' then delete from partners where id = i;
  elsif c = 'bookings' then delete from bookings where id = i;
  elsif c = 'transactions' then delete from transactions where id = i;
  elsif c = 'applications' then delete from applications where id = i;
  else return; end if;
  insert into deletions(collection, id, at) values (c, i, now()) on conflict (collection, id) do update set at = now();
end $$;

create or replace function app.new_code() returns text language plpgsql as $$
declare c text;
begin
  loop
    c := 'MV' || upper(substr(md5(random()::text), 1, 4));
    exit when not exists (select 1 from public.bookings where code = c);
  end loop;
  return c;
end $$;

-- cliente sem notas internas da equipe
create or replace function app.client_public(d jsonb) returns jsonb language sql immutable as $$ select d - 'notes' - 'tags' $$;

create or replace function app.client_payload(p_client public.clients) returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'token', p_client.token,
    'client', app.client_public(p_client.data),
    'bookings', coalesce((select jsonb_agg(b.data order by b.date desc) from bookings b where b.client_id = p_client.id), '[]'::jsonb)
  )
$$;

create or replace function app.partner_payload(p public.partners) returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'token', p.token,
    'partner', p.data - 'pin',
    'bookings', coalesce((select jsonb_agg(b.data) from bookings b where b.partner_id = p.id and b.status <> 'cancelado' and b.date >= (app.now_sp())::date - 1), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(distinct jsonb_build_object('id', c.id, 'name', c.data->>'name', 'phone', c.data->>'phone', 'cars', c.data->'cars', 'addresses', '[]'::jsonb))
                 from bookings b join clients c on c.id = b.client_id where b.partner_id = p.id and b.date >= (app.now_sp())::date - 1), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(t.data) from transactions t where t.partner_id = p.id and t.date >= date_trunc('month', app.now_sp())::date - 31), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------- PÚBLICO
create or replace function public.get_public() returns jsonb language sql security definer set search_path = public, app as $$
  select jsonb_build_object(
    'settings', (select data - 'adminPin' from settings where id = 1),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'date', data->>'date', 'start', data->>'start', 'minutes', (data->>'minutes')::int))
             from bookings where status <> 'cancelado' and date between (app.now_sp())::date - 1 and (app.now_sp())::date + 70), '[]'::jsonb),
    'server_time', now()
  )
$$;

create or replace function public.apply_partner(p jsonb) returns boolean language plpgsql security definer set search_path = public, app as $$
declare i text := 'a_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
begin
  if length(coalesce(p->>'name','')) < 3 or length(regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g')) < 10 then raise exception 'DADOS_INVALIDOS'; end if;
  if (select count(*) from applications where updated_at > now() - interval '1 hour') > 30 then raise exception 'TENTE_MAIS_TARDE'; end if;
  perform app.upsert('applications', jsonb_build_object(
    'id', i, 'name', left(p->>'name', 80), 'phone', regexp_replace(p->>'phone', '\D', '', 'g'), 'district', left(coalesce(p->>'district',''), 80),
    'hasKit', left(coalesce(p->>'hasKit',''), 40), 'experience', left(coalesce(p->>'experience',''), 120), 'status', 'nova', 'createdAt', now()));
  return true;
end $$;

-- ---------------------------------------------------------------- CLIENTE
-- Agendamento feito pelo cliente. Recalcula preço, confere o horário e cria/atualiza o cliente.
create or replace function public.client_book(p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  st jsonb := (select data from settings where id = 1);
  v_phone text := regexp_replace(coalesce(p#>>'{client,phone}',''), '\D', '', 'g');
  v_name text := left(trim(coalesce(p#>>'{client,name}','')), 80);
  v_token uuid := nullif(p->>'token','')::uuid;
  c clients;
  authorized boolean := false;
  b jsonb := p->'booking';
  v_size text := b->>'size';
  v_date date := (b->>'date')::date;
  v_start text := b->>'start';
  v_minutes int := greatest(30, least(180, coalesce((b->>'minutes')::int, 60)));
  v_buffer int := coalesce((st->>'travelBuffer')::int, 30);
  v_teams int := greatest(1, coalesce((st->>'teams')::int, 1));
  s_min int := split_part(v_start, ':', 1)::int * 60 + split_part(v_start, ':', 2)::int;
  v_overlap int;
  v_price numeric := coalesce((st#>>array['prices', v_size])::numeric, 0);
  v_fee numeric := greatest(0, coalesce((b->>'fee')::numeric, 0));
  v_extra numeric := case when (b->'extras') ? 'sujo' then 30 else 0 end;
  v_car jsonb := p->'car';
  v_car_id text;
  v_addr jsonb := p->'address';
  v_id text := 'b_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  v_code text := app.new_code();
  v_booking jsonb;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if length(v_phone) < 10 or length(v_name) < 2 then raise exception 'DADOS_INVALIDOS'; end if;
  if v_size not in ('P','M','G','XG') or v_date is null or v_date < (app.now_sp())::date or v_date > (app.now_sp())::date + 70 then raise exception 'DADOS_INVALIDOS'; end if;
  if v_price <= 0 then v_price := case v_size when 'P' then 70 when 'M' then 80 when 'G' then 100 else 120 end; end if;

  -- horário ainda livre?
  select count(*) into v_overlap from bookings x
   where x.date = v_date and x.status <> 'cancelado'
     and (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) < s_min + v_minutes + v_buffer
     and s_min < (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) + coalesce((x.data->>'minutes')::int, 60) + v_buffer;
  if v_overlap >= v_teams then raise exception 'HORARIO_OCUPADO'; end if;

  -- cliente
  if v_token is not null then select * into c from clients where token = v_token; authorized := found; end if;
  if not authorized then
    select * into c from clients where phone = v_phone order by updated_at desc limit 1;
    if not found then
      insert into clients(id, phone, token, data) values ('c_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12), v_phone, gen_random_uuid(),
        jsonb_build_object('name', v_name, 'phone', v_phone, 'email', '', 'notes', '', 'tags', '[]'::jsonb, 'cars', '[]'::jsonb, 'addresses', '[]'::jsonb, 'createdAt', v_now))
      returning * into c;
      update clients set data = data || jsonb_build_object('id', c.id) where id = c.id returning * into c;
      authorized := true;
    end if;
  end if;
  if c.token is null then update clients set token = gen_random_uuid() where id = c.id returning * into c; end if;

  -- carro
  v_car_id := v_car->>'id';
  if v_car_id is null or not exists (select 1 from jsonb_array_elements(c.data->'cars') e where e->>'id' = v_car_id) then
    v_car_id := 'car_' || substr(md5(random()::text), 1, 10);
    c.data := jsonb_set(c.data, '{cars}', coalesce(c.data->'cars','[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'id', v_car_id, 'model', left(coalesce(nullif(v_car->>'model',''), 'Carro'), 40), 'color', left(coalesce(v_car->>'color',''), 30), 'size', v_size, 'plate', '')));
  end if;
  -- endereço (guarda o último usado)
  if v_addr is not null and not exists (select 1 from jsonb_array_elements(c.data->'addresses') e where e->>'street' = v_addr->>'street' and e->>'number' = v_addr->>'number') then
    c.data := jsonb_set(c.data, '{addresses}', coalesce(c.data->'addresses','[]'::jsonb) || jsonb_build_array(v_addr || jsonb_build_object('id', 'ad_' || substr(md5(random()::text), 1, 10))));
  end if;
  if authorized then c.data := c.data || jsonb_build_object('name', v_name); end if;
  perform app.upsert('clients', c.data || jsonb_build_object('id', c.id));

  v_booking := jsonb_build_object(
    'id', v_id, 'code', v_code, 'clientId', c.id, 'carId', v_car_id, 'size', v_size,
    'price', v_price, 'fee', v_fee, 'extras', coalesce(b->'extras','[]'::jsonb), 'total', v_price + v_fee + v_extra,
    'date', v_date, 'start', v_start, 'minutes', v_minutes, 'address', coalesce(v_addr, '{}'::jsonb), 'km', b->'km',
    'notes', left(coalesce(b->>'notes',''), 300), 'status', 'agendado', 'partnerId', null,
    'payment', jsonb_build_object('method', coalesce(b->>'paymentMethod','Pix'), 'status', 'pendente', 'paidAt', null),
    'createdAt', v_now, 'history', jsonb_build_array(jsonb_build_object('status', 'agendado', 'at', v_now)));
  perform app.upsert('bookings', v_booking);

  if authorized then
    return app.client_payload((select x from clients x where x.id = c.id)) || jsonb_build_object('booking', v_booking);
  end if;
  -- telefone já cadastrado em outro aparelho: agenda, mas não expõe os dados da conta
  return jsonb_build_object('booking', v_booking, 'needsLogin', true);
end $$;

create or replace function public.client_session(p_token uuid) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients;
begin
  select * into c from clients where token = p_token;
  if not found then return null; end if;
  return app.client_payload(c);
end $$;

create or replace function public.client_login(p_phone text, p_code text) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients; v_phone text := regexp_replace(coalesce(p_phone,''), '\D', '', 'g');
begin
  if app.too_many_failures('client') then raise exception 'MUITAS_TENTATIVAS'; end if;
  select cl.* into c from clients cl join bookings b on b.client_id = cl.id
   where cl.phone = v_phone and upper(b.code) = upper(trim(coalesce(p_code,''))) limit 1;
  if not found then insert into app.login_failures(kind) values ('client'); raise exception 'NAO_ENCONTRADO'; end if;
  if c.token is null then update clients set token = gen_random_uuid() where id = c.id returning * into c; end if;
  return app.client_payload(c);
end $$;

create or replace function public.client_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients; bk bookings; v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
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
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.client_payload((select x from clients x where x.id = c.id));
end $$;

-- ---------------------------------------------------------------- PARCEIRO
create or replace function public.partner_login(p_phone text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare pr partners; v_phone text := regexp_replace(coalesce(p_phone,''), '\D', '', 'g');
begin
  if app.too_many_failures('partner') then raise exception 'MUITAS_TENTATIVAS'; end if;
  select * into pr from partners where phone = v_phone and data->>'pin' = coalesce(p_pin,'') limit 1;
  if not found then insert into app.login_failures(kind) values ('partner'); raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce((pr.data->>'active')::boolean, true) = false then raise exception 'PAUSADO'; end if;
  update partners set token = gen_random_uuid() where id = pr.id returning * into pr;
  return app.partner_payload(pr);
end $$;

create or replace function public.partner_session(p_token uuid) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare pr partners;
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then return null; end if;
  return app.partner_payload(pr);
end $$;

create or replace function public.partner_action(p_token uuid, p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  pr partners; bk bookings; cl clients;
  flow text[] := array['agendado','confirmado','a_caminho','em_lavagem','concluido'];
  cur int; nxt text; pct numeric;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_today text := to_char(app.now_sp(), 'YYYY-MM-DD');
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
  select * into bk from bookings where id = p->>'id' and partner_id = pr.id;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  select * into cl from clients where id = bk.client_id;
  if p_action = 'status' then
    cur := array_position(flow, bk.status); nxt := p->>'status';
    if cur is null or array_position(flow, nxt) is distinct from cur + 1 then raise exception 'STATUS_INVALIDO'; end if;
    perform app.upsert('bookings', bk.data || jsonb_build_object('status', nxt, 'history', coalesce(bk.data->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', nxt, 'at', v_now))));
    if nxt = 'concluido' and not exists (select 1 from transactions where booking_id = bk.id and data->>'category' = 'Repasse a parceiro') then
      pct := coalesce((pr.data->>'commission')::numeric, 70);
      perform app.upsert('transactions', jsonb_build_object('id', 't_' || substr(md5(random()::text), 1, 12), 'type', 'saida', 'category', 'Repasse a parceiro',
        'amount', round((bk.data->>'total')::numeric * pct / 100, 2), 'description', 'Repasse ' || (pr.data->>'name') || ' · ' || bk.code,
        'date', bk.date, 'method', 'Pix', 'bookingId', bk.id, 'partnerId', pr.id));
    end if;
  elsif p_action = 'pay' then
    if bk.status <> 'concluido' or bk.data#>>'{payment,status}' = 'pago' then raise exception 'NAO_PODE_PAGAR'; end if;
    perform app.upsert('bookings', bk.data || jsonb_build_object('payment', jsonb_build_object('method', coalesce(p->>'method','Pix'), 'status', 'pago', 'paidAt', v_now)));
    perform app.upsert('transactions', jsonb_build_object('id', 't_' || substr(md5(random()::text), 1, 12), 'type', 'entrada', 'category', 'Lavagem',
      'amount', (bk.data->>'total')::numeric, 'description', bk.code || ' · ' || coalesce(cl.data->>'name','Cliente'), 'date', v_today,
      'method', coalesce(p->>'method','Pix'), 'bookingId', bk.id));
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.partner_payload(pr);
end $$;

-- ---------------------------------------------------------------- EQUIPE (admin)
create or replace function public.admin_login(p_password text) returns uuid language plpgsql security definer set search_path = public, app, extensions as $$
declare h text := (select value from app.secrets where key = 'admin_hash'); t uuid;
begin
  if app.too_many_failures('admin') then raise exception 'MUITAS_TENTATIVAS'; end if;
  if h is null or extensions.crypt(coalesce(p_password,''), h) <> h then
    insert into app.login_failures(kind) values ('admin'); raise exception 'SENHA_INCORRETA';
  end if;
  delete from app.admin_sessions where expires_at < now();
  insert into app.admin_sessions default values returning token into t;
  return t;
end $$;

create or replace function public.admin_logout(p_token uuid) returns void language sql security definer set search_path = app as $$
  delete from app.admin_sessions where token = p_token
$$;

create or replace function public.admin_password(p_token uuid, p_new text) returns boolean language plpgsql security definer set search_path = public, app, extensions as $$
begin
  perform app.check_admin(p_token);
  if length(coalesce(p_new,'')) < 8 then raise exception 'SENHA_CURTA'; end if;
  insert into app.secrets(key, value) values ('admin_hash', extensions.crypt(p_new, extensions.gen_salt('bf')))
  on conflict (key) do update set value = excluded.value;
  delete from app.admin_sessions where token <> p_token;
  return true;
end $$;

create or replace function public.admin_load(p_token uuid, p_since timestamptz default null) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare s timestamptz := coalesce(p_since, '-infinity'::timestamptz);
begin
  perform app.check_admin(p_token);
  return jsonb_build_object(
    'server_time', now(),
    'settings', (select case when updated_at > s then data end from settings where id = 1),
    'clients', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from clients where updated_at > s), '[]'::jsonb),
    'partners', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from partners where updated_at > s), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(data) from bookings where updated_at > s), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(data) from transactions where updated_at > s), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(data) from applications where updated_at > s), '[]'::jsonb),
    'deletions', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('c', collection, 'id', id)) from deletions where at > s), '[]'::jsonb) end
  );
end $$;

create or replace function public.admin_sync(p_token uuid, p_ops jsonb) returns timestamptz language plpgsql security definer set search_path = public, app as $$
declare op jsonb;
begin
  perform app.check_admin(p_token);
  for op in select * from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) loop
    if op->>'c' = 'settings' then
      update settings set data = (op->'data') - 'adminPin', updated_at = now() where id = 1;
    elsif op->>'op' = 'delete' then
      perform app.remove(op->>'c', op->>'id');
    else
      perform app.upsert(op->>'c', op->'data');
    end if;
  end loop;
  return now();
end $$;

-- ---------------------------------------------------------------- permissões
revoke all on all functions in schema app from public, anon, authenticated;
revoke execute on all functions in schema public from public;
grant usage on schema public to anon, authenticated;
grant execute on function public.get_public(), public.apply_partner(jsonb), public.client_book(jsonb), public.client_session(uuid),
  public.client_login(text, text), public.client_action(uuid, text, jsonb), public.partner_login(text, text), public.partner_session(uuid),
  public.partner_action(uuid, text, jsonb), public.admin_login(text), public.admin_logout(uuid), public.admin_password(uuid, text),
  public.admin_load(uuid, timestamptz), public.admin_sync(uuid, jsonb) to anon, authenticated;
