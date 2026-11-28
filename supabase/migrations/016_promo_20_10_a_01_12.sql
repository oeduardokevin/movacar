-- =====================================================================
--  016 · Promoção de primeira lavagem passa a valer de 20/10/2026 a 01/12/2026 (14/10/2026)
--        Mesmo desconto de R$ 20 em cada categoria (P 70→50 · M 90→70 · G 110→90).
--        Vale pelo DIA DA LAVAGEM, uma vez por cliente. O client_book já lê as datas daqui.
--  Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- =====================================================================

update public.settings
   set data = jsonb_set(data, '{promo}', coalesce(data->'promo', '{"active": true, "price": 50, "prices": {"P": 50, "M": 70, "G": 90, "XG": 90}}'::jsonb)
                                         || '{"start": "2026-10-20", "end": "2026-12-01"}'::jsonb),
       updated_at = now()
 where id = 1;
