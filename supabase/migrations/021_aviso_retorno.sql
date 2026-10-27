-- =====================================================================
--  021 · Aviso de retorno para a equipe (5 dias depois da lavagem)
--  Todo dia às 10h, para cada cliente cuja última lavagem concluída foi há
--  5 dias, sem nada marcado e sem plano ativo, manda o push "retorno" para
--  os aparelhos da equipe. A mensagem pronta fica no sininho do painel.
--  Depende da função push-status com o evento 'retorno' (versão de 27/10/2026).
-- =====================================================================
create or replace function app.push_reminders() returns void language plpgsql security definer set search_path = public, app as $$
declare r record; n timestamp := app.now_sp();
begin
  -- 1 hora antes
  for r in select b.id from bookings b
    where b.date = n::date and b.status in ('agendado','confirmado')
      and (b.date + (b.data->>'start')::time) between n + interval '45 minutes' and n + interval '75 minutes'
      and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'lembrete') loop
    insert into app.push_sent(booking_id, event) values (r.id, 'lembrete') on conflict do nothing;
    perform app.push_send('lembrete', r.id);
  end loop;
  -- véspera, às 19 h
  if extract(hour from n) = 19 then
    for r in select b.id from bookings b
      where b.date = n::date + 1 and b.status in ('agendado','confirmado')
        and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'vespera') loop
      insert into app.push_sent(booking_id, event) values (r.id, 'vespera') on conflict do nothing;
      perform app.push_send('vespera', r.id);
    end loop;
  end if;
  -- retorno: 5 dias depois da última lavagem concluída, às 10 h (só para a equipe)
  if extract(hour from n) = 10 then
    for r in select b.id from bookings b
      where b.status = 'concluido' and b.date = n::date - 5
        and b.data->'followUp' is null
        and not exists (select 1 from bookings x where x.client_id = b.client_id and x.id <> b.id and x.status <> 'cancelado'
                          and (x.date > b.date or (x.date = b.date and x.data->>'start' > b.data->>'start')))
        and not exists (select 1 from subscriptions s where s.client_id = b.client_id and s.status in ('ativa','pausada'))
        and not exists (select 1 from app.push_sent s where s.booking_id = b.id and s.event = 'retorno') loop
      insert into app.push_sent(booking_id, event) values (r.id, 'retorno') on conflict do nothing;
      perform app.push_send('retorno', r.id);
    end loop;
  end if;
  delete from app.push_sent where at < now() - interval '30 days';
end $$;
