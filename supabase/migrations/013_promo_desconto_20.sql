-- =====================================================================
--  013 · Promoção de primeira lavagem = R$ 20 de desconto em cada categoria (08/10/2026)
--        Hatch pequeno R$ 70 → 50 · Sedã e SUV R$ 90 → 70 · Grande porte R$ 110 → 90
--  Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
--  O client_book (011 + trecho da 012) já usa o preço de cada categoria; só os valores mudam.
-- =====================================================================

update public.settings
   set data = jsonb_set(data, '{promo}', coalesce(data->'promo', '{"active": true, "start": "2026-11-01", "end": "2026-11-30"}'::jsonb)
                                         || '{"price": 50, "prices": {"P": 50, "M": 70, "G": 90, "XG": 90}}'::jsonb),
       updated_at = now()
 where id = 1;
