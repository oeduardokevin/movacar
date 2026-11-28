-- =====================================================================
--  008 · Agenda: data de abertura, 1h30 entre lavagens e agendamento até 1 ano à frente
--  Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
--
--  O que muda:
--   1. O cliente só agenda a partir de settings.bookingStart (02/11/2026) e em dia com atendimento.
--   2. Cada lavagem ocupa pelo menos o "intervalo entre horários" (settings.slotStep, 90 min),
--      então duas lavagens da mesma equipe ficam com 1h30 entre um começo e o outro.
--   3. O cliente pode escolher uma data até 1 ano à frente (antes eram 70 dias) e o app
--      recebe os horários ocupados desse período todo.
--  A equipe continua marcando em qualquer data pelo painel.
-- =====================================================================

update public.settings
   set data = data || jsonb_build_object('slotStep', 90, 'bookingStart', coalesce(nullif(data->>'bookingStart',''), '2026-11-02')), updated_at = now()
 where id = 1;

-- ---------------------------------------------------------------- horários ocupados: 1 ano
create or replace function public.get_public() returns jsonb language sql security definer set search_path = public, app as $$
  select jsonb_build_object(
    'settings', (select data - 'adminPin' from settings where id = 1),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'date', data->>'date', 'start', data->>'start', 'minutes', (data->>'minutes')::int))
             from bookings where status <> 'cancelado' and date between (app.now_sp())::date - 1 and (app.now_sp())::date + 366), '[]'::jsonb),
    'vapidPublic', (select value from app.secrets where key = 'vapid_public'),
    'server_time', now()
  )
$$;

-- ---------------------------------------------------------------- agendamento do cliente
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
  v_step int := greatest(0, coalesce((st->>'slotStep')::int, 30));          -- intervalo entre horários = espaço mínimo entre lavagens
  v_today date := (app.now_sp())::date;
  v_first date := greatest(v_today, coalesce(nullif(st->>'bookingStart','')::date, v_today));   -- agenda aberta a partir de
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
  if v_size not in ('P','M','G','XG') or v_date is null or v_start !~ '^\d{2}:\d{2}$' then raise exception 'DADOS_INVALIDOS'; end if;
  -- só dentro do período liberado (até 1 ano à frente) e em dia da semana com atendimento
  if v_date < v_first or v_date > v_today + 366
     or (jsonb_typeof(st->'openDays') = 'array' and not (st->'openDays') @> to_jsonb(extract(dow from v_date)::int)) then raise exception 'DATA_FECHADA'; end if;
  if v_price <= 0 then v_price := case v_size when 'P' then 70 when 'M' then 80 when 'G' then 100 else 120 end; end if;

  -- um agendamento por vez: sem horário duplicado, sem código duplicado, sem cliente duplicado
  perform pg_advisory_xact_lock(hashtext('movacar_bookings'));

  select count(*) into v_overlap from bookings x
   where x.date = v_date and x.status <> 'cancelado'
     and (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) < s_min + greatest(v_minutes + v_buffer, v_step)
     and s_min < (split_part(x.data->>'start', ':', 1)::int * 60 + split_part(x.data->>'start', ':', 2)::int) + greatest(coalesce((x.data->>'minutes')::int, 60) + v_buffer, v_step);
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
