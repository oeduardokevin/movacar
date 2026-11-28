-- =====================================================================
--  022 · Lembrete de começar a lavagem
--  A equipe tocava em "Cheguei" e esquecia de tocar em "Iniciar serviço",
--  e o tempo da lavagem ficava errado. Agora, 10 e 20 minutos depois da
--  chegada, se ainda não começou, vai um aviso no celular de quem está
--  com a lavagem (equipe ou parceiro): tirar a foto de antes e iniciar.
--  Roda junto com as etapas (cron movacar-etapas, a cada minuto).
--  Depende da função push-status com o evento 'comecar' (28/10/2026).
-- =====================================================================
create or replace function app.push_stages() returns void language plpgsql security definer set search_path = public, app as $$
declare r record; d record; v_el numeric; v_tot numeric; v_last text; v_min numeric;
begin
  -- etapas da lavagem para o cliente (como antes)
  for r in select b.id, b.data from bookings b
    where b.status = 'em_lavagem' and b.data->>'startedAt' is not null
      and (b.data->>'startedAt')::timestamptz > now() - interval '8 hours'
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

  -- chegou e ainda não começou: lembrete aos 10 e aos 20 minutos
  for r in select b.id, b.data from bookings b
    where b.status = 'chegou' and b.data->>'arrivedAt' is not null
      and (b.data->>'arrivedAt')::timestamptz between now() - interval '3 hours' and now() - interval '10 minutes' loop
    v_min := extract(epoch from (now() - (r.data->>'arrivedAt')::timestamptz)) / 60;
    if v_min >= 20 and not exists (select 1 from app.push_sent s where s.booking_id = r.id and s.event = 'comecar2') then
      insert into app.push_sent(booking_id, event) values (r.id, 'comecar'), (r.id, 'comecar2') on conflict do nothing;
      perform app.push_send('comecar', r.id);
    elsif not exists (select 1 from app.push_sent s where s.booking_id = r.id and s.event = 'comecar') then
      insert into app.push_sent(booking_id, event) values (r.id, 'comecar') on conflict do nothing;
      perform app.push_send('comecar', r.id);
    end if;
  end loop;
exception when others then
  null; -- aviso nunca pode travar nada
end $$;
