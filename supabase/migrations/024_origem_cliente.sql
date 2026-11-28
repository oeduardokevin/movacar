-- =====================================================================
--  024 · "Como conheceu a Movacar?" (30/10/2026)
--  O agendamento pelo site passa a guardar a origem do cliente:
--    anuncio · instagram · google · indicacao · rua · outro
--  - na lavagem (booking.origin), só quando vem uma dessas opções;
--  - no cadastro do cliente novo (client.origin).
--  Nada muda para quem não responde. Pode rodar mais de uma vez.
--  Troca só dois trechos do client_book que está no ar (mesmo jeito da 023).
-- =====================================================================
do $$
declare d text; n text;
  ok constant text := $o$(case when p#>>'{booking,origin}' in ('anuncio','instagram','google','indicacao','rua','outro') then jsonb_build_object('origin', p#>>'{booking,origin}') else '{}'::jsonb end)$o$;
begin
  d := pg_get_functiondef('public.client_book'::regproc);
  if position('{booking,origin}' in d) > 0 then return; end if;   -- já aplicada

  -- 1) cliente novo: guarda a origem no cadastro
  n := replace(d, $a$'addresses', '[]'::jsonb, 'createdAt', v_now))$a$,
                  $b$'addresses', '[]'::jsonb, 'createdAt', v_now) || $b$ || ok || ')');
  -- 2) lavagem: guarda a origem junto com o agendamento
  n := replace(n, $a$else '{}'::jsonb end;
  perform app.upsert('bookings', v_booking);$a$,
                  $b$else '{}'::jsonb end
    || $b$ || ok || $b$;
  perform app.upsert('bookings', v_booking);$b$);

  if n = d or (length(n) - length(replace(n, '{booking,origin}', ''))) / length('{booking,origin}') <> 4 then
    raise exception 'client_book: trecho não encontrado (a função mudou?)';
  end if;
  execute n;
end $$;
