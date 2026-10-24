-- =====================================================================
--  005 — códigos de agendamento únicos + isolamento entre clientes
--
--  1. Código do agendamento: único no banco (índice UNIQUE), 7 caracteres
--     (MV + 5 de um alfabeto sem 0/O/1/I), sorteado com gerador seguro.
--     Códigos antigos (MV + 4) continuam valendo.
--  2. app.upsert de agendamentos: se o código vier vazio ou já pertencer a
--     OUTRO agendamento (ex.: criado pela equipe offline), o servidor troca
--     por um código novo. Nunca grava duplicado.
--  3. Agendar é serializado (trava) para dois clientes não pegarem o mesmo
--     horário ao mesmo tempo nem o mesmo código.
--  4. Falha de segurança corrigida: agendar sem login com o WhatsApp de um
--     cliente já cadastrado gerava um código que servia para ENTRAR na conta
--     dele. Agora esse agendamento fica "sem login" (loginBlocked), não altera
--     os dados do cliente existente e o código dele não abre a conta.
--  5. Limite de tentativas errôneas por WhatsApp (e não global), para um
--     curioso não travar o login de todo mundo nem testar códigos à vontade.
-- =====================================================================

-- ---------------------------------------------------------------- 1. código
create or replace function app.new_code() returns text language plpgsql set search_path = public, extensions as $$
declare c text; i int; alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  loop
    c := 'MV';
    for i in 1..5 loop
      c := c || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.bookings where code = c);
  end loop;
  return c;
end $$;

drop index if exists public.bookings_code_idx;
create unique index if not exists bookings_code_uniq on public.bookings(code);

-- ---------------------------------------------------------------- 2. upsert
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
  end if;
  delete from deletions where collection = c and id = i;
end $$;

-- ---------------------------------------------------------------- 5. tentativas por WhatsApp
create or replace function app.too_many_failures(p_kind text) returns boolean language plpgsql security definer set search_path = app as $$
begin
  delete from app.login_failures where at < now() - interval '1 day';
  -- admin: limite geral; cliente/parceiro: limite por WhatsApp (kind = 'client:5531...')
  return (select count(*) from app.login_failures where kind = p_kind and at > now() - interval '15 minutes') >= case when p_kind like '%:%' then 6 else 10 end;
end $$;

create or replace function public.client_login(p_phone text, p_code text) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare c clients; v_phone text := regexp_replace(coalesce(p_phone,''), '\D', '', 'g'); v_kind text;
begin
  v_kind := 'client:' || v_phone;
  if app.too_many_failures(v_kind) then raise exception 'MUITAS_TENTATIVAS'; end if;
  select cl.* into c from clients cl join bookings b on b.client_id = cl.id
   where cl.phone = v_phone and v_phone <> ''
     and upper(b.code) = upper(trim(coalesce(p_code,'')))
     and coalesce(b.data->>'loginBlocked', 'false') <> 'true'   -- código de agendamento feito sem login não abre a conta
   limit 1;
  if not found then insert into app.login_failures(kind) values (v_kind); raise exception 'NAO_ENCONTRADO'; end if;
  if c.token is null then update clients set token = gen_random_uuid() where id = c.id returning * into c; end if;
  return app.client_payload(c);
end $$;

create or replace function public.partner_login(p_phone text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare pr partners; v_phone text := regexp_replace(coalesce(p_phone,''), '\D', '', 'g'); v_kind text;
begin
  v_kind := 'partner:' || v_phone;
  if app.too_many_failures(v_kind) then raise exception 'MUITAS_TENTATIVAS'; end if;
  select * into pr from partners where phone = v_phone and v_phone <> '' and data->>'pin' = coalesce(p_pin,'') limit 1;
  if not found then insert into app.login_failures(kind) values (v_kind); raise exception 'NAO_ENCONTRADO'; end if;
  if coalesce((pr.data->>'active')::boolean, true) = false then raise exception 'PAUSADO'; end if;
  update partners set token = gen_random_uuid() where id = pr.id returning * into pr;
  return app.partner_payload(pr);
end $$;

-- ---------------------------------------------------------------- 3 + 4. agendamento do cliente
create or replace function public.client_book(p jsonb) returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  st jsonb := (select data from settings where id = 1);
  v_phone text := regexp_replace(coalesce(p#>>'{client,phone}',''), '\D', '', 'g');
  v_name text := left(trim(coalesce(p#>>'{client,name}','')), 80);
  v_token uuid := nullif(p->>'token','')::uuid;
  c clients;
  authorized boolean := false;
  v_blocked boolean := false;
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
  v_code text;
  v_notes text := left(coalesce(b->>'notes',''), 300);
  v_booking jsonb;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if length(v_phone) < 10 or length(v_name) < 2 then raise exception 'DADOS_INVALIDOS'; end if;
  if v_size not in ('P','M','G','XG') or v_date is null or v_date < (app.now_sp())::date or v_date > (app.now_sp())::date + 70 then raise exception 'DADOS_INVALIDOS'; end if;
  if v_price <= 0 then v_price := case v_size when 'P' then 70 when 'M' then 80 when 'G' then 100 else 120 end; end if;

  -- um agendamento por vez: sem horário duplicado, sem código duplicado, sem cliente duplicado
  perform pg_advisory_xact_lock(hashtext('movacar_bookings'));

  select count(*) into v_overlap from bookings x
   where x.date = v_date and x.status <> 'cancelado'
     and (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) < s_min + v_minutes + v_buffer
     and s_min < (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) + coalesce((x.data->>'minutes')::int, 60) + v_buffer;
  if v_overlap >= v_teams then raise exception 'HORARIO_OCUPADO'; end if;

  v_code := app.new_code();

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
    else
      v_blocked := true;   -- telefone já tem conta e quem agenda não provou ser o dono
    end if;
  end if;
  if c.token is null then update clients set token = gen_random_uuid() where id = c.id returning * into c; end if;

  if v_blocked then
    -- não mexe na conta existente (carros, endereços, nome): guarda o que foi informado só no agendamento
    v_car_id := case when exists (select 1 from jsonb_array_elements(coalesce(c.data->'cars','[]'::jsonb)) e where e->>'id' = v_car->>'id') then v_car->>'id'
                     else c.data->'cars'->0->>'id' end;
    v_notes := left('[Sem login] Carro informado: ' || coalesce(nullif(v_car->>'model',''), 'não informado') || ' ' || coalesce(v_car->>'color','') ||
                    case when v_notes <> '' then ' · ' || v_notes else '' end, 300);
  else
    -- carro
    v_car_id := v_car->>'id';
    if v_car_id is null or not exists (select 1 from jsonb_array_elements(coalesce(c.data->'cars','[]'::jsonb)) e where e->>'id' = v_car_id) then
      v_car_id := 'car_' || substr(md5(random()::text), 1, 10);
      c.data := jsonb_set(c.data, '{cars}', coalesce(c.data->'cars','[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'id', v_car_id, 'model', left(coalesce(nullif(v_car->>'model',''), 'Carro'), 40), 'color', left(coalesce(v_car->>'color',''), 30), 'size', v_size, 'plate', '')));
    end if;
    -- endereço (guarda o último usado)
    if v_addr is not null and not exists (select 1 from jsonb_array_elements(coalesce(c.data->'addresses','[]'::jsonb)) e where e->>'street' = v_addr->>'street' and e->>'number' = v_addr->>'number') then
      c.data := jsonb_set(c.data, '{addresses}', coalesce(c.data->'addresses','[]'::jsonb) || jsonb_build_array(v_addr || jsonb_build_object('id', 'ad_' || substr(md5(random()::text), 1, 10))));
    end if;
    if authorized then c.data := c.data || jsonb_build_object('name', v_name); end if;
    perform app.upsert('clients', c.data || jsonb_build_object('id', c.id));
  end if;

  v_booking := jsonb_build_object(
    'id', v_id, 'code', v_code, 'clientId', c.id, 'carId', v_car_id, 'size', v_size,
    'price', v_price, 'fee', v_fee, 'extras', coalesce(b->'extras','[]'::jsonb), 'total', v_price + v_fee + v_extra,
    'date', v_date, 'start', v_start, 'minutes', v_minutes, 'address', coalesce(v_addr, '{}'::jsonb), 'km', b->'km',
    'notes', v_notes, 'status', 'agendado', 'partnerId', null,
    'payment', jsonb_build_object('method', coalesce(b->>'paymentMethod','Pix'), 'status', 'pendente', 'paidAt', null),
    'createdAt', v_now, 'history', jsonb_build_array(jsonb_build_object('status', 'agendado', 'at', v_now)))
    || case when v_blocked then jsonb_build_object('loginBlocked', true, 'contactName', v_name, 'contactPhone', v_phone) else '{}'::jsonb end;
  perform app.upsert('bookings', v_booking);
  v_booking := (select data from bookings where id = v_id);   -- já com o código final gravado

  if authorized then
    return app.client_payload((select x from clients x where x.id = c.id)) || jsonb_build_object('booking', v_booking);
  end if;
  -- telefone já cadastrado e sem prova de ser o dono: não devolve nenhum dado da conta
  return jsonb_build_object('booking', v_booking - 'loginBlocked' - 'contactName' - 'contactPhone', 'needsLogin', true);
end $$;

-- agendamentos feitos por terceiros (sem login) não aparecem dentro da conta do dono do WhatsApp
create or replace function app.client_payload(p_client public.clients) returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'token', p_client.token,
    'client', app.client_public(p_client.data),
    'bookings', coalesce((select jsonb_agg(b.data order by b.date desc) from bookings b
                           where b.client_id = p_client.id and coalesce(b.data->>'loginBlocked', 'false') <> 'true'), '[]'::jsonb)
  )
$$;

-- permissões continuam as mesmas: só funções públicas do app; schema app fechado
revoke all on all functions in schema app from public, anon, authenticated;
