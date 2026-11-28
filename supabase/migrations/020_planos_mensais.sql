-- =====================================================================
--  020 · Planos mensais (quinzenal e semanal) com cobrança recorrente
--  no Mercado Pago + lembrete de retorno (5 dias depois da lavagem).
--
--  - settings.plans: preços por porte e frequência, raio máximo do plano.
--  - subscriptions: uma linha por assinatura (dados em jsonb, como as outras coleções).
--  - client_subscribe(p): o site calcula e mostra; o servidor RECALCULA o valor
--    (plano + deslocamento × visitas − desconto da 1ª lavagem para quem nunca lavou).
--  - plan_status(id): a tela de volta do pagamento consulta o andamento.
--  - mp_sub_event / mp_sub_read / mp_check_admin: só a função do Mercado Pago
--    (service_role) chama. Atualizam status, pagamentos e lançam no Financeiro.
-- =====================================================================

-- ---------------------------------------------------------------- preços padrão
update settings set data = jsonb_set(data, '{plans}', coalesce(data->'plans', '{
  "active": true,
  "maxKm": 15,
  "freqs": {
    "quinzenal": { "label": "Quinzenal", "visits": 2, "prices": { "P": 125, "M": 159, "G": 195 } },
    "semanal":   { "label": "Semanal",   "visits": 4, "prices": { "P": 239, "M": 299, "G": 369 } }
  }
}'::jsonb), true), updated_at = now()
where id = 1;

-- ---------------------------------------------------------------- tabela
create table if not exists public.subscriptions (
  id text primary key,
  client_id text,
  status text not null default 'aguardando_pagamento',  -- aguardando_pagamento | ativa | pausada | cancelada
  mp_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create index if not exists subscriptions_client_idx on public.subscriptions(client_id);
create index if not exists subscriptions_mp_idx on public.subscriptions(mp_id);

-- ---------------------------------------------------------------- coleção no sync da equipe
create or replace function app.upsert(c text, d jsonb) returns void language plpgsql security definer set search_path = public, app as $$
declare i text := d->>'id'; v_code text;
begin
  if i is null then return; end if;
  if c = 'clients' then
    insert into clients(id, phone, data, updated_at) values (i, regexp_replace(coalesce(d->>'phone',''), '\D', '', 'g'), d, now())
    on conflict (id) do update set phone = excluded.phone, data = excluded.data, updated_at = now();
  elsif c = 'partners' then
    insert into partners(id, phone, data, updated_at) values (i, regexp_replace(coalesce(d->>'phone',''), '\D', '', 'g'), d, now())
    on conflict (id) do update set phone = excluded.phone, data = excluded.data, updated_at = now();
  elsif c = 'bookings' then
    perform pg_advisory_xact_lock(hashtext('movacar_bookings'));
    v_code := nullif(upper(trim(coalesce(d->>'code',''))), '');
    if v_code is null or exists (select 1 from bookings where code = v_code and id <> i) then
      v_code := app.new_code();
    end if;
    d := jsonb_set(d, '{code}', to_jsonb(v_code));
    insert into bookings(id, code, client_id, partner_id, date, status, data, updated_at)
    values (i, v_code, d->>'clientId', nullif(d->>'partnerId',''), (d->>'date')::date, d->>'status', d, now())
    on conflict (id) do update set code = excluded.code, client_id = excluded.client_id, partner_id = excluded.partner_id,
      date = excluded.date, status = excluded.status, data = excluded.data, updated_at = now();
  elsif c = 'transactions' then
    insert into transactions(id, booking_id, partner_id, date, data, updated_at)
    values (i, d->>'bookingId', d->>'partnerId', (d->>'date')::date, d, now())
    on conflict (id) do update set booking_id = excluded.booking_id, partner_id = excluded.partner_id, date = excluded.date, data = excluded.data, updated_at = now();
  elsif c = 'applications' then
    insert into applications(id, data, updated_at) values (i, d, now())
    on conflict (id) do update set data = excluded.data, updated_at = now();
  elsif c = 'products' then
    insert into products(id, owner, data, updated_at) values (i, coalesce(nullif(d->>'owner',''), 'admin'), d, now())
    on conflict (id) do update set owner = excluded.owner, data = excluded.data, updated_at = now();
  elsif c = 'subscriptions' then
    -- a equipe edita observações, horário fixo e status local; o vínculo com o Mercado Pago (mp_id) nunca é apagado por aqui
    insert into subscriptions(id, client_id, status, mp_id, data, updated_at)
    values (i, d->>'clientId', coalesce(nullif(d->>'status',''), 'aguardando_pagamento'), nullif(d->>'mpId',''), d, now())
    -- status: vale o mais recente entre a equipe (statusBy = equipe) e o Mercado Pago, para um aparelho desatualizado não desfazer um pagamento
    on conflict (id) do update set client_id = excluded.client_id,
      status = case when excluded.data->>'statusBy' = 'equipe'
                     and coalesce(nullif(excluded.data->>'statusAt','')::timestamptz, '-infinity') >= coalesce(nullif(subscriptions.data->>'statusAt','')::timestamptz, '-infinity')
                    then excluded.status else subscriptions.status end,
      mp_id = coalesce(excluded.mp_id, subscriptions.mp_id),
      data = excluded.data || jsonb_build_object(
        'mpId', coalesce(excluded.mp_id, subscriptions.mp_id),
        'payments', coalesce(subscriptions.data->'payments', excluded.data->'payments', '[]'::jsonb),
        'status', case when excluded.data->>'statusBy' = 'equipe'
                        and coalesce(nullif(excluded.data->>'statusAt','')::timestamptz, '-infinity') >= coalesce(nullif(subscriptions.data->>'statusAt','')::timestamptz, '-infinity')
                       then excluded.status else subscriptions.status end,
        'statusAt', greatest(subscriptions.data->>'statusAt', excluded.data->>'statusAt'),
        'initPoint', coalesce(excluded.data->'initPoint', subscriptions.data->'initPoint')),
      updated_at = now();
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
  elsif c = 'products' then delete from products where id = i;
  elsif c = 'subscriptions' then delete from subscriptions where id = i;
  else return; end if;
  insert into deletions(collection, id, at) values (c, i, now()) on conflict (collection, id) do update set at = now();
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
    'products', coalesce((select jsonb_agg(data || jsonb_build_object('id', id, 'owner', owner)) from products where owner = 'admin' and updated_at > s), '[]'::jsonb),
    'subscriptions', coalesce((select jsonb_agg(data || jsonb_build_object('id', id, 'status', status, 'mpId', mp_id)) from subscriptions where updated_at > s), '[]'::jsonb),
    'deletions', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('c', collection, 'id', id)) from deletions where at > s), '[]'::jsonb) end
  );
end $$;

-- ---------------------------------------------------------------- assinar (público)
create or replace function public.client_subscribe(p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  st jsonb := (select data from settings where id = 1);
  pl jsonb := st->'plans';
  v_phone text := regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g');
  v_name text := left(trim(coalesce(p->>'name','')), 80);
  v_email text := lower(left(trim(coalesce(p->>'email','')), 120));
  v_token uuid := nullif(p->>'token','')::uuid;
  v_freq text := p->>'freq';
  v_size text := p->>'size';
  v_km numeric := round(coalesce((p->>'km')::numeric, -1), 1);
  v_wd int := (p->>'weekday')::int;
  v_start text := p->>'start';
  v_visits int;
  v_price numeric;
  v_list numeric;                 -- quanto custaria em lavagens avulsas
  v_fee_visit numeric := 0;
  v_monthly numeric;
  v_disc numeric := 0;
  v_max numeric := coalesce(nullif(pl->>'maxKm','')::numeric, 15);
  v_new_client boolean;
  c clients;
  v_id text := 's_' || substr(md5(random()::text || clock_timestamp()::text), 1, 14);
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_sub jsonb;
begin
  if not coalesce((pl->>'active')::boolean, false) then raise exception 'PLANO_FECHADO'; end if;
  if length(v_phone) < 10 or length(v_name) < 2 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'DADOS_INVALIDOS'; end if;
  if v_size not in ('P','M','G') or pl#>array['freqs', v_freq] is null or v_start !~ '^\d{2}:\d{2}$' or v_wd is null then raise exception 'DADOS_INVALIDOS'; end if;
  if jsonb_typeof(st->'openDays') = 'array' and not (st->'openDays') @> to_jsonb(v_wd) then raise exception 'DADOS_INVALIDOS'; end if;
  if jsonb_typeof(st->'fixedSlots') = 'array' and jsonb_array_length(st->'fixedSlots') > 0 and not (st->'fixedSlots') ? v_start then raise exception 'DADOS_INVALIDOS'; end if;
  if v_km < 0 then raise exception 'DADOS_INVALIDOS'; end if;
  if v_km > v_max then raise exception 'PLANO_LONGE'; end if;
  -- no máximo 5 pedidos de assinatura por WhatsApp por dia (evita abuso)
  if (select count(*) from subscriptions where data->>'phone' = v_phone and created_at > now() - interval '1 day') >= 5 then raise exception 'TENTE_MAIS_TARDE'; end if;

  v_visits := greatest(1, coalesce((pl#>>array['freqs', v_freq, 'visits'])::int, 2));
  v_price := coalesce((pl#>>array['freqs', v_freq, 'prices', v_size])::numeric, 0);
  if v_price <= 0 then raise exception 'DADOS_INVALIDOS'; end if;
  v_list := coalesce((st#>>array['prices', v_size])::numeric, 0) * v_visits;
  if coalesce((st->>'feeEnabled')::boolean, true) then
    v_fee_visit := greatest(0, ceil(v_km - coalesce((st->>'freeKm')::numeric, 4))) * coalesce((st->>'feePerKm')::numeric, 0);
  end if;
  v_monthly := v_price + v_fee_visit * v_visits;

  -- desconto de boas-vindas: o mesmo da 1ª lavagem, só para quem nunca lavou nem assinou
  v_new_client := not exists (select 1 from bookings x left join clients cl on cl.id = x.data->>'clientId'
                               where x.status <> 'cancelado' and (cl.phone = v_phone or x.data->>'contactPhone' = v_phone or (v_token is not null and cl.token = v_token)))
              and not exists (select 1 from subscriptions s where s.data->>'phone' = v_phone and s.status in ('ativa','pausada','cancelada'));
  if v_new_client and coalesce((st#>>'{promo,active}')::boolean, false) then
    v_disc := greatest(0, coalesce((st#>>array['prices', v_size])::numeric, 0)
                        - coalesce(nullif(st#>>array['promo','prices', v_size], '')::numeric, (st#>>array['prices', v_size])::numeric));
  end if;

  -- cliente: pela conta logada ou pelo WhatsApp; não altera dados de uma conta existente sem login
  if v_token is not null then select * into c from clients where token = v_token; end if;
  if c.id is null then select * into c from clients where phone = v_phone order by updated_at desc limit 1; end if;
  if c.id is null then
    insert into clients(id, phone, token, data) values ('c_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12), v_phone, gen_random_uuid(),
      jsonb_build_object('name', v_name, 'phone', v_phone, 'email', v_email, 'notes', '', 'tags', '["Plano"]'::jsonb, 'cars', '[]'::jsonb, 'addresses', '[]'::jsonb, 'createdAt', v_now))
    returning * into c;
    update clients set data = data || jsonb_build_object('id', c.id) where id = c.id returning * into c;
  end if;

  v_sub := jsonb_build_object(
    'id', v_id, 'clientId', c.id, 'status', 'aguardando_pagamento',
    'name', v_name, 'phone', v_phone, 'email', v_email,
    'freq', v_freq, 'freqLabel', pl#>>array['freqs', v_freq, 'label'], 'visits', v_visits,
    'size', v_size, 'car', jsonb_build_object('model', left(coalesce(nullif(p#>>'{car,model}',''), 'Carro'), 40), 'color', left(coalesce(p#>>'{car,color}',''), 30)),
    'address', coalesce(p->'address', '{}'::jsonb), 'km', v_km,
    'weekday', v_wd, 'start', v_start,
    'price', v_price, 'listMonthly', v_list, 'feeVisit', v_fee_visit, 'fee', v_fee_visit * v_visits,
    'monthly', v_monthly, 'firstDiscount', v_disc, 'firstCharge', v_monthly - v_disc,
    'notes', left(coalesce(p->>'notes',''), 300), 'payments', '[]'::jsonb,
    'createdAt', v_now, 'history', jsonb_build_array(jsonb_build_object('status', 'aguardando_pagamento', 'at', v_now)));
  insert into subscriptions(id, client_id, status, data) values (v_id, c.id, 'aguardando_pagamento', v_sub);
  return v_sub - 'phone' - 'email';
end $$;

-- andamento para a tela de volta do pagamento (o id é aleatório e longo)
create or replace function public.plan_status(p_id text) returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'status', status, 'freqLabel', data->>'freqLabel', 'visits', data->'visits', 'size', data->>'size',
    'name', split_part(coalesce(data->>'name',''), ' ', 1), 'monthly', data->'monthly', 'firstCharge', data->'firstCharge',
    'weekday', data->'weekday', 'start', data->>'start', 'initPoint', data->>'initPoint')
  from subscriptions where id = p_id
$$;

-- ---------------------------------------------------------------- só para a função do Mercado Pago
create or replace function public.mp_sub_read(p_id text) returns jsonb language sql security definer set search_path = public as $$
  select data || jsonb_build_object('id', id, 'status', status, 'mpId', mp_id) from subscriptions where id = p_id or mp_id = p_id limit 1
$$;

create or replace function public.mp_check_admin(p_token uuid) returns boolean language sql security definer set search_path = app as $$
  select exists (select 1 from app.admin_sessions where token = p_token and expires_at > now())
$$;

-- Atualiza a assinatura (status/vínculo/dados) e, quando vier um pagamento aprovado, registra e lança no Financeiro.
create or replace function public.mp_sub_event(p_id text, p_status text default null, p_mp_id text default null, p_patch jsonb default '{}'::jsonb, p_payment jsonb default null)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare s subscriptions; v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_tx text;
begin
  select * into s from subscriptions where id = p_id or (p_mp_id is not null and mp_id = p_mp_id) limit 1 for update;
  if not found then return null; end if;
  s.data := s.data || coalesce(p_patch, '{}'::jsonb);
  if p_mp_id is not null then s.mp_id := p_mp_id; s.data := s.data || jsonb_build_object('mpId', p_mp_id); end if;
  if p_status is not null and p_status is distinct from s.status then
    s.status := p_status;
    s.data := s.data || jsonb_build_object('status', p_status, 'statusBy', 'mp', 'statusAt', v_now, 'history', coalesce(s.data->'history','[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', p_status, 'at', v_now)));
    if p_status = 'ativa' and s.data->>'activatedAt' is null then s.data := s.data || jsonb_build_object('activatedAt', v_now); end if;
  end if;
  if p_payment is not null and (p_payment->>'status') = 'approved'
     and not exists (select 1 from jsonb_array_elements(coalesce(s.data->'payments','[]'::jsonb)) e where e->>'id' = p_payment->>'id') then
    s.data := s.data || jsonb_build_object('payments', coalesce(s.data->'payments','[]'::jsonb) || jsonb_build_array(p_payment || jsonb_build_object('at', v_now)));
    v_tx := 't_mp_' || (p_payment->>'id');
    perform app.upsert('transactions', jsonb_build_object(
      'id', v_tx, 'type', 'entrada', 'category', 'Plano mensal', 'amount', (p_payment->>'amount')::numeric, 'method', 'Mercado Pago',
      'description', 'Plano ' || lower(coalesce(s.data->>'freqLabel','mensal')) || ' · ' || coalesce(s.data->>'name','Cliente'),
      'date', coalesce(nullif(left(p_payment->>'date', 10), ''), (app.now_sp())::date::text), 'subscriptionId', s.id));
  end if;
  update subscriptions set status = s.status, mp_id = s.mp_id, data = s.data || jsonb_build_object('id', s.id), updated_at = now() where id = s.id;
  return s.data || jsonb_build_object('id', s.id, 'status', s.status, 'mpId', s.mp_id);
end $$;

revoke all on function public.mp_sub_read(text) from public, anon, authenticated;
revoke all on function public.mp_check_admin(uuid) from public, anon, authenticated;
revoke all on function public.mp_sub_event(text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mp_sub_read(text) to service_role;
grant execute on function public.mp_check_admin(uuid) to service_role;
grant execute on function public.mp_sub_event(text, text, text, jsonb, jsonb) to service_role;
grant execute on function public.client_subscribe(jsonb) to anon, authenticated;
grant execute on function public.plan_status(text) to anon, authenticated;
