-- =====================================================================
--  009 · Sábado das 8h às 14h
--  Só muda as configurações: sábado entra nos dias de atendimento, com horário próprio.
--  Os outros dias continuam das 9h às 18h. Pode rodar mais de uma vez.
-- =====================================================================
update public.settings
   set data = data || jsonb_build_object('openDays', '[1,2,3,4,5,6]'::jsonb, 'dayHours', coalesce(data->'dayHours', '{}'::jsonb) || '{"6": {"open": 8, "close": 14}}'::jsonb),
       updated_at = now()
 where id = 1;
