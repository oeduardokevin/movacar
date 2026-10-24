-- =====================================================================
--  Movacar — Estoque da equipe e do parceiro
--  * Tabela de produtos: cada um tem um dono ('admin' = equipe, ou o id do parceiro)
--  * A equipe sincroniza o estoque junto com o resto do painel
--  * O parceiro salva e apaga só os produtos dele (partner_stock)
--  * A compra da equipe já vira gasto pelo próprio app (lançamento em Produtos);
--    a do parceiro fica só no histórico do produto e não entra no caixa da empresa
--  Rode DEPOIS do 006_etapas_fotos.sql. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.products (
  id text primary key,
  owner text not null default 'admin',
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists products_owner_idx on public.products(owner);
alter table public.products enable row level security; -- sem políticas: só as funções abaixo mexem

-- ---------------------------------------------------------------- gravar e apagar (agora com "products")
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
  else return; end if;
  insert into deletions(collection, id, at) values (c, i, now()) on conflict (collection, id) do update set at = now();
end $$;

-- ---------------------------------------------------------------- equipe: o painel passa a receber o estoque da empresa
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
    'deletions', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('c', collection, 'id', id)) from deletions where at > s), '[]'::jsonb) end
  );
end $$;

-- ---------------------------------------------------------------- parceiro: recebe o estoque dele junto com as lavagens
create or replace function app.partner_payload(p public.partners) returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'token', p.token,
    'partner', p.data - 'pin',
    'bookings', coalesce((select jsonb_agg(b.data) from bookings b where b.partner_id = p.id and b.status <> 'cancelado' and b.date >= (app.now_sp())::date - 1), '[]'::jsonb),
    'clients', coalesce((select jsonb_agg(distinct jsonb_build_object('id', c.id, 'name', c.data->>'name', 'phone', c.data->>'phone', 'cars', c.data->'cars', 'addresses', '[]'::jsonb))
                 from bookings b join clients c on c.id = b.client_id where b.partner_id = p.id and b.date >= (app.now_sp())::date - 1), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(t.data) from transactions t where t.partner_id = p.id and t.date >= date_trunc('month', app.now_sp())::date - 31), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x.data || jsonb_build_object('id', x.id, 'owner', x.owner)) from products x where x.owner = p.id), '[]'::jsonb)
  )
$$;

-- parceiro salva ou apaga um produto do estoque DELE (o servidor confere o dono e limita os tamanhos)
create or replace function public.partner_stock(p_token uuid, p_action text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare pr partners; v_id text := coalesce(p->>'id', ''); v_owner text; d jsonb;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into pr from partners where token = p_token and coalesce((data->>'active')::boolean, true);
  if not found then raise exception 'SESSAO_INVALIDA'; end if;
  if v_id !~ '^[A-Za-z0-9_-]{4,40}$' then raise exception 'DADOS_INVALIDOS'; end if;
  select owner into v_owner from products where id = v_id;
  if v_owner is not null and v_owner <> pr.id then raise exception 'NAO_ENCONTRADO'; end if;

  if p_action = 'save' then
    if length(trim(coalesce(p->>'name', ''))) < 1 or pg_column_size(p) > 20000 then raise exception 'DADOS_INVALIDOS'; end if;
    if v_owner is null and (select count(*) from products where owner = pr.id) >= 200 then raise exception 'DADOS_INVALIDOS'; end if;
    d := jsonb_build_object(
      'id', v_id, 'owner', pr.id,
      'name', left(trim(p->>'name'), 80), 'group', left(coalesce(p->>'group', ''), 30), 'pack', left(coalesce(p->>'pack', ''), 40),
      'price', greatest(0, least(100000, coalesce((p->>'price')::numeric, 0))),
      'qty', greatest(0, least(100000, coalesce((p->>'qty')::numeric, 0))),
      'min', greatest(0, least(100000, coalesce((p->>'min')::numeric, 0))),
      'low', coalesce((p->>'low')::boolean, false), 'had', coalesce((p->>'had')::boolean, false),
      'supplier', left(coalesce(p->>'supplier', ''), 60),
      'link', case when coalesce(p->>'link', '') ~* '^https?://' then left(p->>'link', 300) else '' end,
      'note', left(coalesce(p->>'note', ''), 300),
      'purchases', coalesce((select jsonb_agg(t.e) from (select e from jsonb_array_elements(case when jsonb_typeof(p->'purchases') = 'array' then p->'purchases' else '[]'::jsonb end) e limit 30) t), '[]'::jsonb),
      'createdAt', coalesce(nullif(p->>'createdAt', ''), v_now), 'updatedAt', v_now);
    perform app.upsert('products', d);
  elsif p_action = 'remove' then
    if v_owner is not null then perform app.remove('products', v_id); end if;
  else raise exception 'ACAO_INVALIDA'; end if;
  return app.partner_payload(pr);
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'DADOS_INVALIDOS';
end $$;

-- ---------------------------------------------------------------- permissões
revoke all on all functions in schema app from public, anon, authenticated;
revoke execute on function public.partner_stock(uuid, text, jsonb) from public, authenticated;
grant execute on function public.partner_stock(uuid, text, jsonb) to anon;
grant execute on function public.admin_load(uuid, timestamptz) to anon;
revoke execute on function public.admin_load(uuid, timestamptz) from authenticated;
