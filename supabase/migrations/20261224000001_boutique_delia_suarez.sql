-- =====================================================================
-- Cuarto local: Boutique Delia Suárez (ropa). Productos de la plantilla
-- "PLANTILLA DE PRODUCTOS O SERVICIOS LINK Y SALDOS INICIALES".
-- Sin suscripción (cliente actual, siempre activo). Lo ven Andrés y Delia.
-- Se puede correr más de una vez.
-- =====================================================================

do $$
declare
  v_id bigint;
  v_cat bigint;
  v_producto_id bigint;
  c record;
  p record;
begin
  select id into v_id from public.restaurante where nombre = 'Boutique Delia Suárez';
  if v_id is null then
    insert into public.restaurante (nombre) values ('Boutique Delia Suárez') returning id into v_id;
  end if;

  -- Puntos de venta (la venta se hace en una "mesa"; el admin puede agregar o quitar)
  insert into public.mesa (restaurante_id, numero_mesa, capacidad, estado)
  select v_id, n, 1, 'disponible' from generate_series(1, 2) as n
  where not exists (select 1 from public.mesa m where m.restaurante_id = v_id and m.numero_mesa = n);

  -- Categorías propias del local
  for c in
    select * from (values ('Pantalones', 10), ('Jeans', 20), ('Vestidos', 30), ('Blusas y camisetas', 40)) as t(nombre, orden)
  loop
    select cr.categoria_id into v_cat
    from public.categoria_restaurante cr join public.categoria ca on ca.id = cr.categoria_id
    where cr.restaurante_id = v_id and ca.nombre = c.nombre;
    if v_cat is null then
      insert into public.categoria (nombre) values (c.nombre) returning id into v_cat;
      insert into public.categoria_restaurante (restaurante_id, categoria_id, orden, visible)
      values (v_id, v_cat, c.orden, true);
    end if;
    v_cat := null;
  end loop;

  for p in
    select * from (values
    ('Pantalones Dicxus', 110000, 'Pantalones'),
    ('Pantalones Blessed', 110000, 'Pantalones'),
    ('Pantalones Elena Botely', 88000, 'Pantalones'),
    ('Pantalones Benfatto', 98000, 'Pantalones'),
    ('Pantalones Amarares', 98000, 'Pantalones'),
    ('Pantalones de tela', 88000, 'Pantalones'),
    ('Mochos Jeans', 78000, 'Jeans'),
    ('Shorts', 68000, 'Jeans'),
    ('Chaquetas', 78000, 'Jeans'),
    ('Falda Jeans', 68000, 'Jeans'),
    ('Vestidos Jeans', 90000, 'Jeans'),
    ('Conjunto de jeans y chaqueta', 185000, 'Jeans'),
    ('Vestido largo', 115000, 'Vestidos'),
    ('Vestido Roto Corto', 98000, 'Vestidos'),
    ('Vestido corto mayates', 75000, 'Vestidos'),
    ('Enterizo largo', 115000, 'Vestidos'),
    ('Bodys', 58000, 'Blusas y camisetas'),
    ('Camiseta corta', 48000, 'Blusas y camisetas'),
    ('Blusas de cuello con herrajes', 48000, 'Blusas y camisetas'),
    ('Camisetas largas', 55000, 'Blusas y camisetas'),
    ('Blusas de botones', 48000, 'Blusas y camisetas'),
    ('Blusa corta manga larga', 55000, 'Blusas y camisetas')
    ) as t(nombre, precio, categoria)
  loop
    select pr.producto_id into v_producto_id
    from public.producto_restaurante pr join public.producto pro on pro.id = pr.producto_id
    where pr.restaurante_id = v_id and pro.nombre = p.nombre;

    if v_producto_id is null then
      insert into public.producto (nombre, precio) values (p.nombre, p.precio) returning id into v_producto_id;
      insert into public.producto_restaurante (restaurante_id, producto_id, precio_venta, disponible)
      values (v_id, v_producto_id, p.precio, true);
      insert into public.producto_categoria (producto_id, categoria_id)
      select v_producto_id, cr.categoria_id
      from public.categoria_restaurante cr join public.categoria ca on ca.id = cr.categoria_id
      where cr.restaurante_id = v_id and ca.nombre = p.categoria;
    else
      update public.producto_restaurante set precio_venta = p.precio
      where restaurante_id = v_id and producto_id = v_producto_id;
    end if;
    v_producto_id := null;
  end loop;

  -- Acceso de administrador para Andrés y Delia
  insert into public.acceso_restaurante (user_id, restaurante_id, rol)
  select u.id, v_id, 'admin' from auth.users u
  where u.email in ('andresmosquera739@gmail.com', 'bedoyadelia@gmail.com')
  on conflict (user_id, restaurante_id) do nothing;
end $$;
