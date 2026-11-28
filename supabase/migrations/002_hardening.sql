-- Ajustes apontados pelo verificador de segurança do Supabase
alter function app.now_sp() set search_path = pg_catalog;
alter function app.client_public(jsonb) set search_path = pg_catalog;
-- O app não usa login do Supabase Auth: só o papel anônimo chama as funções
revoke execute on function public.get_public(), public.apply_partner(jsonb), public.client_book(jsonb), public.client_session(uuid),
  public.client_login(text, text), public.client_action(uuid, text, jsonb), public.partner_login(text, text), public.partner_session(uuid),
  public.partner_action(uuid, text, jsonb), public.admin_login(text), public.admin_logout(uuid), public.admin_password(uuid, text),
  public.admin_load(uuid, timestamptz), public.admin_sync(uuid, jsonb) from authenticated;
