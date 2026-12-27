-- Único producto de Maidensoft que faltaba en Rica Arepa (los otros 97 ya estaban con el mismo precio)
do $$
declare
  v_id bigint;
begin
  if exists (
    select 1 from public.producto_restaurante pr join public.producto p on p.id = pr.producto_id
    where pr.restaurante_id = 3 and p.nombre = 'Punta de anca 250 g'
  ) then
    return;
  end if;
  insert into public.producto (nombre, precio) values ('Punta de anca 250 g', 35000) returning id into v_id;
  insert into public.producto_restaurante (restaurante_id, producto_id, precio_venta, disponible) values (3, v_id, 35000, true);
  insert into public.producto_categoria (producto_id, categoria_id) values (v_id, 9);
end $$;
