-- =====================================================================
-- 2) Productos del piqueteadero (importados del Excel de Odoo, 97 productos)
-- Ejecutar después de 20261218000001_accesos_y_caja.sql. Se puede correr más de una vez.
-- Los precios quedan en producto.precio y en producto_restaurante.precio_venta.
-- =====================================================================

-- Categorías nuevas (no se muestran en Ana Gourmet ni Anita Gourmet)
insert into public.categoria (nombre)
select c from (values ('Arepas'), ('Piqueteo')) as t(c)
where not exists (select 1 from public.categoria where nombre = t.c);

-- Categorías visibles en el piqueteadero y su orden en el POS
insert into public.categoria_restaurante (restaurante_id, categoria_id, orden, visible)
select r.id, c.id, o.orden, true
from public.restaurante r
join (values ('Desayunos', 10), ('Arepas', 20), ('Piqueteo', 30), ('Adiciones', 40), ('Bebida', 50), ('Otros', 70)) as o(nombre, orden) on true
join public.categoria c on c.nombre = o.nombre
where r.nombre = 'Piqueteadero'
  and not exists (
    select 1 from public.categoria_restaurante cr
    where cr.restaurante_id = r.id and cr.categoria_id = c.id
  );

do $$
declare
  v_restaurante_id bigint;
  v_producto_id bigint;
  p record;
begin
  select id into v_restaurante_id from public.restaurante where nombre = 'Piqueteadero';
  if v_restaurante_id is null then
    raise exception 'Primero ejecuta 20261218000001_accesos_y_caja.sql';
  end if;

  for p in
    select * from (values
    ('Agua con gas', 3000, 'Bebida'),
    ('Agua sin gas', 3000, 'Bebida'),
    ('Andina', 4000, 'Bebida'),
    ('Arepa con carne', 11000, 'Arepas'),
    ('Arepa con chicharrón', 11000, 'Arepas'),
    ('Arepa con crema y jamón', 6000, 'Arepas'),
    ('Arepa con cuajada y jamón', 7000, 'Arepas'),
    ('Arepa con doble queso', 6000, 'Arepas'),
    ('Arepa con doble queso y jamón', 7500, 'Arepas'),
    ('Arepa con huevo', 7000, 'Arepas'),
    ('Arepa con pollo', 11000, 'Arepas'),
    ('Arepa con queso crema', 3500, 'Arepas'),
    ('Arepa con queso cuajada', 4500, 'Arepas'),
    ('Arepa con todo', 14000, 'Arepas'),
    ('Arepa mixta', 11000, 'Arepas'),
    ('Arepa simple', 400, 'Arepas'),
    ('Arepa simple con mantequilla', 500, 'Arepas'),
    ('Arepa simple con queso', 1700, 'Arepas'),
    ('Arepa simple x8', 3000, 'Arepas'),
    ('Arepa sola', 1700, 'Arepas'),
    ('Arepa sola x3', 5000, 'Arepas'),
    ('Arepa tela', 1500, 'Arepas'),
    ('Aromática', 2000, 'Bebida'),
    ('Bistek', 13000, 'Piqueteo'),
    ('Bistek a caballo', 15000, 'Piqueteo'),
    ('Bofe', 6000, 'Piqueteo'),
    ('Café con leche', 2500, 'Bebida'),
    ('Café con leche grande', 3500, 'Bebida'),
    ('Café negro', 1500, 'Bebida'),
    ('Café negro grande', 2500, 'Bebida'),
    ('Caldo de costilla', 9000, 'Desayunos'),
    ('Caldo de costilla completo', 12000, 'Desayunos'),
    ('Calentado con carne asada', 15000, 'Desayunos'),
    ('Calentado con chorizo', 13000, 'Desayunos'),
    ('Calentado con huevos o chorizo', 11000, 'Desayunos'),
    ('Calentado con un solo huevo', 7500, 'Desayunos'),
    ('Carne asada', 29000, 'Piqueteo'),
    ('Carne asada 170 g', 15000, 'Piqueteo'),
    ('Cerveza Club Colombia', 6000, 'Bebida'),
    ('Cerveza Poker', 4500, 'Bebida'),
    ('Chocolate', 2500, 'Bebida'),
    ('Chocolate grande', 3500, 'Bebida'),
    ('Chorizo', 5000, 'Piqueteo'),
    ('Chorizo con arepa', 6700, 'Piqueteo'),
    ('Chorizo de cerdo', 9000, 'Piqueteo'),
    ('Chuzo de cerdo', 10000, 'Piqueteo'),
    ('Chuzo de costilla', 10000, 'Piqueteo'),
    ('Chuzo de pollo', 10000, 'Piqueteo'),
    ('Coca-Cola 1.5 litros', 8000, 'Bebida'),
    ('Coca-Cola 400 cc', 4000, 'Bebida'),
    ('Coca-Cola pequeña (250 cc)', 2500, 'Bebida'),
    ('Coca-Cola 1 litro', 7000, 'Bebida'),
    ('Desechables', 1500, 'Otros'),
    ('Empanadas', 1700, 'Piqueteo'),
    ('H2O bebida saborizada', 4000, 'Bebida'),
    ('Huevo cocinado', 1300, 'Desayunos'),
    ('Huevos con arepa', 8500, 'Desayunos'),
    ('Huevos con arroz', 9500, 'Desayunos'),
    ('Huevos en agua', 3500, 'Desayunos'),
    ('Jarra de jugo en agua (grande)', 15000, 'Bebida'),
    ('Jarra de jugo en agua (pequeño)', 12000, 'Bebida'),
    ('Jarra de jugo en leche (pequeño)', 14000, 'Bebida'),
    ('Jugo Hit litro', 6500, 'Bebida'),
    ('Jugo Hit personal (350 cc)', 4000, 'Bebida'),
    ('Jugo Hit plástico (500 cc)', 3500, 'Bebida'),
    ('Jugo natural en agua', 6500, 'Bebida'),
    ('Jugo natural en leche', 7500, 'Bebida'),
    ('Maduro aborrajado', 4500, 'Piqueteo'),
    ('Maduro con queso crema', 6500, 'Piqueteo'),
    ('Maduro con queso cuajada', 6500, 'Piqueteo'),
    ('Maduro solo', 4500, 'Piqueteo'),
    ('Masitas de choclo', 1700, 'Piqueteo'),
    ('Milo caliente', 5500, 'Bebida'),
    ('Milo frío', 7500, 'Bebida'),
    ('Mr. Tea', 3500, 'Bebida'),
    ('Papa aborrajada', 1700, 'Piqueteo'),
    ('Papa guisada', 4000, 'Piqueteo'),
    ('Papa rellena', 6000, 'Piqueteo'),
    ('Papa salada', 1500, 'Piqueteo'),
    ('Porción de ensalada', 4000, 'Adiciones'),
    ('Porción de huevos', 4500, 'Adiciones'),
    ('Porción de jamón', 2000, 'Adiciones'),
    ('Porción de papas a la francesa', 5000, 'Adiciones'),
    ('Porción de patacones', 2000, 'Adiciones'),
    ('Porción de queso crema', 2000, 'Adiciones'),
    ('Porción de queso cuajada', 2500, 'Adiciones'),
    ('Porción de salchicha', 2200, 'Adiciones'),
    ('Porción de arroz', 4000, 'Adiciones'),
    ('Porción de calentado', 6000, 'Adiciones'),
    ('Postobón 1.5 litros', 7000, 'Bebida'),
    ('Postobón personal (350 cc)', 4000, 'Bebida'),
    ('Tostada con carne', 14000, 'Piqueteo'),
    ('Tostada con pollo', 14000, 'Piqueteo'),
    ('Tostada con todo', 19000, 'Piqueteo'),
    ('Tostada mixta', 14000, 'Piqueteo'),
    ('Tostada sola', 6000, 'Piqueteo'),
    ('Jarra de jugo en leche (grande)', 17000, 'Bebida')
    ) as t(nombre, precio, categoria)
  loop
    -- ¿Ya existe en el piqueteadero? Entonces solo actualiza el precio.
    select pr.producto_id into v_producto_id
    from public.producto_restaurante pr
    join public.producto pro on pro.id = pr.producto_id
    where pr.restaurante_id = v_restaurante_id and pro.nombre = p.nombre;

    if v_producto_id is null then
      insert into public.producto (nombre, precio) values (p.nombre, p.precio)
      returning id into v_producto_id;

      insert into public.producto_restaurante (restaurante_id, producto_id, precio_venta, disponible)
      values (v_restaurante_id, v_producto_id, p.precio, true);

      insert into public.producto_categoria (producto_id, categoria_id)
      select v_producto_id, c.id from public.categoria c where c.nombre = p.categoria;
    else
      update public.producto_restaurante set precio_venta = p.precio
      where restaurante_id = v_restaurante_id and producto_id = v_producto_id;
    end if;

    v_producto_id := null;
  end loop;
end $$;

