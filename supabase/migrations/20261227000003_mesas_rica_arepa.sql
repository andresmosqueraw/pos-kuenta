-- Mesas de Rica Arepa como en Maidensoft (un solo piso, que allá se llama «CUENTA EMPRESA»):
--   mesas 1 a 7, BARRA y dos CAJA (pedidos que se cobran en el mostrador, casi siempre para llevar).
-- El segundo piso de Maidensoft no está en ningún punto de venta y su mesa nunca tuvo pedidos: no se copia.
with plano(numero, capacidad, zona) as (
  values (1, 4, 'Salón'), (2, 4, 'Salón'), (3, 4, 'Salón'), (4, 3, 'Salón'), (5, 2, 'Salón'), (6, 3, 'Salón'), (7, 3, 'Salón'),
         (8, 4, 'Barra'), (9, null::int, 'Caja'), (10, null::int, 'Caja')
)
update public.mesa m set capacidad = p.capacidad, zona = p.zona
from plano p where m.restaurante_id = 3 and m.numero_mesa = p.numero;
