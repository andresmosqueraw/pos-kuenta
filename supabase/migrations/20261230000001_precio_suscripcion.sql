-- Precio nuevo por local: $100.000 COP al mes o $1.000.000 COP al año.
-- El plan y el precio que se cobran los fija la app (src/utils/Planes.ts) al crear el pago en Mercado Pago,
-- y al activarse se copia aquí lo que Mercado Pago cobra de verdad.
-- Las suscripciones que ya se están cobrando no cambian. Se puede correr más de una vez.
alter table public.suscripcion alter column precio set default 100000;

update public.suscripcion
set precio = 100000, actualizado_en = now()
where precio = 49900 and mp_preapproval_id is null;
