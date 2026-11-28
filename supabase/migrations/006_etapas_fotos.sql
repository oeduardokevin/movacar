-- =====================================================================
--  Movacar — etapas da lavagem pelo relógio + fotos de antes e depois
--  * Fotos: a equipe tira no Modo rua, o cliente vê no app e fica no histórico
--  * Etapas: avançam sozinhas a partir do "Iniciar serviço"; o cliente recebe
--    um aviso a cada etapa (Lavagem e secagem, Interior e vidros, Finalizando)
--  * Os avisos de "começamos" e "carro pronto" passam a levar a foto
--  Rode DEPOIS do 005_codigos_isolamento.sql. Pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------- 1. onde as fotos ficam
-- Pasta pública de leitura (quem tem o link vê), com nome de arquivo sorteado e impossível de adivinhar.
-- Não dá para listar a pasta, e só envia foto quem recebeu uma "vaga" do servidor (photo_slot).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lavagens', 'lavagens', true, 4194304, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.photo_slots (
  path text primary key,
  booking_id text not null,
  kind text not null check (kind in ('antes', 'depois')),
  owner text not null,
  created_at timestamptz not null default now()
);
create index if not exists photo_slots_booking_idx on public.photo_slots(booking_id);
alter table public.photo_slots enable row level security; -- sem políticas: só as funções abaixo mexem

create or replace function public.photo_slot_ok(p_name text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from photo_slots where path = p_name and created_at > now() - interval '15 minutes')
$$;

drop policy if exists "lavagens_envio_com_vaga" on storage.objects;
create policy "lavagens_envio_com_vaga" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'lavagens' and public.photo_slot_ok(name));

-- ---------------------------------------------------------------- 2. equipe e parceiro: pedir a vaga da foto
create or replace function public.photo_slot(p_token uuid, p_booking text, p_kind text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare bk bookings; v_owner text; v_path text;
begin
  if p_kind is null or p_kind not in ('antes', 'depois') then raise exception 'DADOS_INVALIDOS'; end if;
  if p_token is not null and exists (select 1 from app.admin_sessions where token = p_token and expires_at > now()) then
    v_owner := 'admin';
    select * into bk from bookings where id = p_booking;
  else
    select 'partner:' || id into v_owner from partners where token = p_token and coalesce((data->>'active')::boolean, true);
    if v_owner is null then raise exception 'SESSAO_INVALIDA'; end if;
    select * into bk from bookings where id = p_booking and partner_id = substr(v_owner, 9);
  end if;
  if bk.id is null then raise exception 'NAO_ENCONTRADO'; end if;
  if bk.status = 'cancelado' then raise exception 'ACAO_INVALIDA'; end if;
  -- no máximo 12 envios por lavagem (trocar a foto conta)
  if (select count(*) from photo_slots where booking_id = bk.id) >= 12 then raise exception 'FOTO_LIMITE'; end if;
  v_path := regexp_replace(bk.id, '[^a-zA-Z0-9_-]', '', 'g') || '/' || p_kind || '-' || encode(extensions.gen_random_bytes(16), 'hex') || '.jpg';
  insert into photo_slots(path, booking_id, kind, owner) values (v_path, bk.id, p_kind, v_owner);
  return jsonb_build_object('path', v_path);
end $$;

-- parceiro: depois de enviar, grava a foto na lavagem (a equipe grava pela sincronização normal)
create or replace function public.photo_save(p_token uuid, p_booking text, p_kind text, p_path text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare pr partners; bk bookings;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
  select * into bk from bookings where id = p_booking and partner_id = pr.id;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if not exists (select 1 from photo_slots where path = p_path and booking_id = bk.id and kind = p_kind and owner = 'partner:' || pr.id) then raise exception 'DADOS_INVALIDOS'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'lavagens' and name = p_path) then raise exception 'FOTO_NAO_ENVIADA'; end if;
  perform app.upsert('bookings', jsonb_set(bk.data, '{photos}', coalesce(bk.data->'photos', '{}'::jsonb) || jsonb_build_object(p_kind,
    jsonb_build_object('url', 'https://zlbjckgjmfxgibzlcjbg.supabase.co/storage/v1/object/public/lavagens/' || p_path, 'at', v_now))));
  return app.partner_payload(pr);
end $$;

-- ---------------------------------------------------------------- 3. etapas pelo relógio
-- Em que fração do tempo previsto cada etapa começa. São as mesmas fatias de WASH_STAGES em src/config.js
-- (rodas 22% · lavagem 30% · interior 30% · finalizando 18%). Se mudar lá, mude aqui.
create or replace function app.wash_cuts() returns table(pos int, id text, cut numeric) language sql immutable as $$
  values (2, 'lavagem', 0.22), (3, 'interior', 0.52), (4, 'final', 0.82)
$$;

-- Roda a cada minuto: quem está sendo lavado e acabou de entrar em uma etapa nova recebe o aviso.
-- "Finalizando" é a última: fica valendo até a equipe tocar em "Finalizar serviço".
create or replace function app.push_stages() returns void language plpgsql security definer set search_path = public, app as $$
declare r record; d record; v_el numeric; v_tot numeric; v_last text;
begin
  for r in select b.id, b.data from bookings b
    where b.status = 'em_lavagem' and b.data->>'startedAt' is not null
      and (b.data->>'startedAt')::timestamptz > now() - interval '4 hours'
      and exists (select 1 from push_subs s where s.kind = 'client' and s.client_id = b.client_id) loop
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
exception when others then
  null; -- aviso nunca pode travar nada
end $$;
select cron.schedule('movacar-etapas', '* * * * *', 'select app.push_stages()');
-- faxina diária: histórico do agendador e vagas de foto antigas
select cron.schedule('movacar-faxina', '17 6 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'; delete from public.photo_slots where created_at < now() - interval '2 days'$$);

-- ---------------------------------------------------------------- 4. gatilho de avisos: + foto que chega depois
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
  else
    -- A foto normalmente é tirada antes de tocar em "Iniciar"/"Finalizar" e vai junto naquele aviso.
    -- Se chegar depois, ganha um aviso próprio.
    if new.status = 'em_lavagem' and (new.data#>>'{photos,antes,url}') is not null
       and (new.data#>>'{photos,antes,url}') is distinct from (old.data#>>'{photos,antes,url}') then perform app.push_send('foto_antes', new.id); end if;
    if new.status = 'concluido' and (new.data#>>'{photos,depois,url}') is not null
       and (new.data#>>'{photos,depois,url}') is distinct from (old.data#>>'{photos,depois,url}') then perform app.push_send('foto_depois', new.id); end if;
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

-- ---------------------------------------------------------------- 5. contexto dos avisos: + fotos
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
      -- só links da nossa pasta de fotos entram no aviso
      'photoBefore', case when (bk.data#>>'{photos,antes,url}') like v_base || '%' then bk.data#>>'{photos,antes,url}' end,
      'photoAfter', case when (bk.data#>>'{photos,depois,url}') like v_base || '%' then bk.data#>>'{photos,depois,url}' end,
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

-- ---------------------------------------------------------------- 6. permissões
revoke all on all functions in schema app from public, anon, authenticated;
revoke execute on function public.push_ctx(text, text, text) from public, anon, authenticated;
grant execute on function public.push_ctx(text, text, text) to service_role;
revoke execute on function public.photo_slot(uuid, text, text), public.photo_save(uuid, text, text, text) from public, authenticated;
grant execute on function public.photo_slot(uuid, text, text), public.photo_save(uuid, text, text, text) to anon;
grant execute on function public.photo_slot_ok(text) to anon, authenticated;
