-- Mesas de Rica Arepa como en Maidensoft:
--   mesas 1 a 7 (salón), BARRA, dos CAJA (ventas en el mostrador) y una mesa aparte de «Cuenta empresa».
with plano(numero, capacidad, zona) as (
  values (1, 4, 'Salón'), (2, 4, 'Salón'), (3, 4, 'Salón'), (4, 3, 'Salón'), (5, 2, 'Salón'), (6, 3, 'Salón'), (7, 3, 'Salón'),
         (8, 4, 'Barra'), (9, null::int, 'Caja'), (10, null::int, 'Caja'), (11, 1, 'Cuenta empresa')
)
update public.mesa m set capacidad = p.capacidad, zona = p.zona
from plano p where m.restaurante_id = 3 and m.numero_mesa = p.numero;

insert into public.mesa (restaurante_id, numero_mesa, capacidad, estado, zona)
select 3, 11, 1, 'disponible', 'Cuenta empresa'
where not exists (select 1 from public.mesa where restaurante_id = 3 and numero_mesa = 11);
