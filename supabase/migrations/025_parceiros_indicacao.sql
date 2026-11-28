-- =====================================================================
--  025 · Parceiros de indicação: oficinas, concessionárias, lojas (30/10/2026)
--  - Tabela "referrers": cada parceiro tem um código (ex.: ZECAR10) que vai
--    no link e no QR Code: movacar.com.br/?parceiro=ZECAR10
--  - O agendamento pelo site aceita a origem "parceiro" e guarda o código
--    (booking.ref e, no cliente novo, client.ref), só se o código existir.
--  - referrer_public(código): devolve só o nome do parceiro, para o site
--    mostrar "Indicação de Oficina do Zé". Nada de telefone ou chave Pix.
--  - Painel da equipe: a tabela entra no admin_load / admin_sync.
--  Pode rodar mais de uma vez. Troca só trechos das funções que estão no ar
--  (mesmo jeito da 023 e da 024).
-- =====================================================================

create table if not exists public.referrers (
  id text primary key,
  code text unique,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.referrers enable row level security; -- sem políticas: só as funções mexem

do $$
declare d text; n text;
  old_ok constant text := $o$(case when p#>>'{booking,origin}' in ('anuncio','instagram','google','indicacao','rua','outro') then jsonb_build_object('origin', p#>>'{booking,origin}') else '{}'::jsonb end)$o$;
  new_ok constant text := $o$(case when p#>>'{booking,origin}' in ('anuncio','instagram','google','indicacao','rua','outro','parceiro') then jsonb_build_object('origin', p#>>'{booking,origin}') else '{}'::jsonb end
       || case when exists (select 1 from referrers r where r.code = upper(p#>>'{booking,ref}') and coalesce(r.data->>'active', 'true') <> 'false')
               then jsonb_build_object('ref', upper(p#>>'{booking,ref}')) else '{}'::jsonb end)$o$;
begin
  -- 1) app.upsert: grava parceiros (o código fica numa coluna própria, único)
  d := pg_get_functiondef('app.upsert(text, jsonb)'::regprocedure);
  if position($x$c = 'referrers'$x$ in d) = 0 then
    n := replace(d, $a$  end if;
  delete from deletions where collection = c and id = i;$a$, $b$  elsif c = 'referrers' then
    insert into referrers(id, code, data, updated_at) values (i, nullif(upper(trim(coalesce(d->>'code',''))), ''), d, now())
    on conflict (id) do update set code = excluded.code, data = excluded.data, updated_at = now();
  end if;
  delete from deletions where collection = c and id = i;$b$);
    if n = d then raise exception 'app.upsert: trecho não encontrado (a função mudou?)'; end if;
    execute n;
  end if;

  -- 2) app.remove
  d := pg_get_functiondef('app.remove(text, text)'::regprocedure);
  if position($x$c = 'referrers'$x$ in d) = 0 then
    n := replace(d, $a$  elsif c = 'subscriptions' then delete from subscriptions where id = i;$a$,
                    $b$  elsif c = 'subscriptions' then delete from subscriptions where id = i;
  elsif c = 'referrers' then delete from referrers where id = i;$b$);
    if n = d then raise exception 'app.remove: trecho não encontrado (a função mudou?)'; end if;
    execute n;
  end if;

  -- 3) admin_load: a equipe recebe os parceiros
  d := pg_get_functiondef('public.admin_load(uuid, timestamptz)'::regprocedure);
  if position($x$'referrers'$x$ in d) = 0 then
    n := replace(d, $a$    'deletions', case$a$, $b$    'referrers', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from referrers where updated_at > s), '[]'::jsonb),
    'deletions', case$b$);
    if n = d then raise exception 'admin_load: trecho não encontrado (a função mudou?)'; end if;
    execute n;
  end if;

  -- 4) client_book: aceita "parceiro" e guarda o código (no cliente novo e na lavagem)
  d := pg_get_functiondef('public.client_book(jsonb)'::regprocedure);
  if position('{booking,ref}' in d) = 0 then
    n := replace(d, old_ok, new_ok);
    if (length(n) - length(replace(n, '{booking,ref}', ''))) / length('{booking,ref}') <> 4 then
      raise exception 'client_book: trecho da 024 não encontrado (a função mudou?)';
    end if;
    execute n;
  end if;
end $$;

-- 5) Nome do parceiro pelo código (público: só o nome e o tipo)
create or replace function public.referrer_public(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', r.code, 'name', left(coalesce(r.data->>'name', ''), 60), 'kind', coalesce(r.data->>'kind', ''))
    from referrers r
   where r.code = upper(trim(coalesce(p_code, ''))) and coalesce(r.data->>'active', 'true') <> 'false'
   limit 1
$$;

revoke all on all functions in schema app from public, anon, authenticated;
revoke execute on function public.referrer_public(text) from public;
grant execute on function public.referrer_public(text) to anon, authenticated;
grant execute on function public.admin_load(uuid, timestamptz), public.admin_sync(uuid, jsonb), public.client_book(jsonb) to anon, authenticated;
