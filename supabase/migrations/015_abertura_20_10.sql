-- =====================================================================
--  015 · Agenda aberta a partir de terça, 20/10/2026 (lançamento oficial)
--  Já aplicada em 13/10/2026. Pode rodar de novo sem problema.
--  O client_book recusa datas antes de settings.bookingStart (DATA_FECHADA).
--  Conferido: 19/10 recusado, 20/10 aceito (teste desfeito).
-- =====================================================================
update public.settings
   set data = jsonb_set(data, '{bookingStart}', '"2026-10-20"'), updated_at = now()
 where id = 1;
