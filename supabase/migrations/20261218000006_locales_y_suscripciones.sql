-- =====================================================================
-- 6) Registro abierto: cada usuario crea sus locales, los administra y
--    paga una suscripción por local ($49.900 COP/mes, 14 días gratis el
--    primer local). Ana Gourmet, Anita Gourmet y el Piqueteadero no tienen
--    suscripción: son clientes actuales y siguen activos siempre.
--
-- También aísla las tablas compartidas (producto, categoria, cliente, …)
-- para que un usuario solo vea los datos de sus propios locales.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers de permisos
-- ---------------------------------------------------------------------
create or replace function public.es_admin_restaurante(p_restaurante_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.acceso_restaurante
    where user_id = auth.uid() and restaurante_id = p_restaurante_id and rol = 'admin'
  );
$$;

revoke all on function public.es_admin_restaurante(bigint) from public, anon;
grant execute on function public.es_admin_restaurante(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- Suscripciones (una por local)
-- ---------------------------------------------------------------------
create table if not exists public.suscripcion (
  restaurante_id bigint primary key references public.restaurante (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  -- prueba: 14 días gratis · pendiente: sin pago ni prueba · activa: Mercado Pago cobrando
  -- pausada / cancelada: dejó de pagar (sigue activa hasta vigente_hasta)
  estado text not null check (estado in ('prueba', 'pendiente', 'activa', 'pausada', 'cancelada')),
  precio numeric(12, 2) not null default 49900,
  prueba_hasta timestamptz,
  vigente_hasta timestamptz,
  mp_preapproval_id text unique,
  mp_estado text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

alter table public.suscripcion enable row level security;

drop policy if exists "ver suscripcion de mis locales" on public.suscripcion;
create policy "ver suscripcion de mis locales" on public.suscripcion
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));
-- Escrituras: crear_local() y el webhook de Mercado Pago (service role).

create or replace function public.local_activo(p_restaurante_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.estado = 'activa'
        or coalesce(s.prueba_hasta, '-infinity') > now()
        or coalesce(s.vigente_hasta, '-infinity') > now()
    from public.suscripcion s
    where s.restaurante_id = p_restaurante_id
  ), true); -- sin fila de suscripción = local antiguo, siempre activo
$$;

revoke all on function public.local_activo(bigint) from public, anon;
grant execute on function public.local_activo(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- Crear un local nuevo (quien lo crea queda como admin)
-- ---------------------------------------------------------------------
create or replace function public.crear_local(
  p_nombre text,
  p_direccion text default null,
  p_telefono text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_id bigint;
  v_tuvo_prueba boolean;
  v_cat bigint;
  c record;
begin
  if v_user is null then
    raise exception 'SIN_ACCESO: inicia sesión para crear un local' using errcode = '42501';
  end if;
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'DATO_INVALIDO: el local necesita un nombre';
  end if;
  if (select count(*) from public.suscripcion where user_id = v_user) >= 20 then
    raise exception 'DATO_INVALIDO: llegaste al máximo de locales; escríbenos para crear más';
  end if;

  insert into public.restaurante (nombre, direccion, telefono)
  values (trim(p_nombre), nullif(trim(p_direccion), ''), nullif(trim(p_telefono), ''))
  returning id into v_id;

  insert into public.acceso_restaurante (user_id, restaurante_id, rol)
  values (v_user, v_id, 'admin');

  -- 14 días gratis solo en el primer local de cada usuario
  select exists (select 1 from public.suscripcion where user_id = v_user) into v_tuvo_prueba;

  insert into public.suscripcion (restaurante_id, user_id, estado, prueba_hasta)
  values (
    v_id, v_user,
    case when v_tuvo_prueba then 'pendiente' else 'prueba' end,
    case when v_tuvo_prueba then null else now() + interval '14 days' end
  );

  -- Categorías iniciales propias del local
  for c in
    select * from (values ('Platos', 10), ('Bebidas', 20), ('Adiciones', 30), ('Postres', 40)) as t(nombre, orden)
  loop
    insert into public.categoria (nombre) values (c.nombre) returning id into v_cat;
    insert into public.categoria_restaurante (restaurante_id, categoria_id, orden, visible)
    values (v_id, v_cat, c.orden, true);
  end loop;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Administración del local (solo rol admin)
-- ---------------------------------------------------------------------
create or replace function public.exigir_admin(p_restaurante_id bigint)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.es_admin_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: solo el administrador del local puede hacer esto' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.actualizar_local(
  p_restaurante_id bigint,
  p_nombre text,
  p_direccion text,
  p_telefono text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exigir_admin(p_restaurante_id);
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'DATO_INVALIDO: el local necesita un nombre';
  end if;
  update public.restaurante
  set nombre = trim(p_nombre),
      direccion = nullif(trim(p_direccion), ''),
      telefono = nullif(trim(p_telefono), '')
  where id = p_restaurante_id;
end;
$$;

create or replace function public.agregar_mesas(p_restaurante_id bigint, p_cantidad integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ultimo integer;
begin
  perform public.exigir_admin(p_restaurante_id);
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 50 then
    raise exception 'DATO_INVALIDO: puedes agregar entre 1 y 50 mesas a la vez';
  end if;
  select coalesce(max(numero_mesa), 0) into v_ultimo from public.mesa where restaurante_id = p_restaurante_id;
  insert into public.mesa (restaurante_id, numero_mesa, capacidad, estado)
  select p_restaurante_id, v_ultimo + n, 4, 'disponible' from generate_series(1, p_cantidad) as n;
end;
$$;

create or replace function public.eliminar_mesa(p_mesa_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurante bigint;
begin
  select restaurante_id into v_restaurante from public.mesa where id = p_mesa_id;
  if v_restaurante is null then
    raise exception 'DATO_INVALIDO: la mesa no existe';
  end if;
  perform public.exigir_admin(v_restaurante);
  if exists (select 1 from public.tipo_pedido where mesa_id = p_mesa_id) then
    raise exception 'DATO_INVALIDO: esta mesa ya tiene pedidos registrados y no se puede borrar';
  end if;
  delete from public.mesa where id = p_mesa_id;
end;
$$;

create or replace function public.guardar_categoria(
  p_restaurante_id bigint,
  p_categoria_id bigint,
  p_nombre text,
  p_orden integer,
  p_visible boolean
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint := p_categoria_id;
begin
  perform public.exigir_admin(p_restaurante_id);
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'DATO_INVALIDO: la categoría necesita un nombre';
  end if;

  if v_id is null then
    insert into public.categoria (nombre) values (trim(p_nombre)) returning id into v_id;
    insert into public.categoria_restaurante (restaurante_id, categoria_id, orden, visible)
    values (p_restaurante_id, v_id, coalesce(p_orden, 100), coalesce(p_visible, true));
    return v_id;
  end if;

  if not exists (
    select 1 from public.categoria_restaurante where restaurante_id = p_restaurante_id and categoria_id = v_id
  ) then
    raise exception 'DATO_INVALIDO: la categoría no es de este local';
  end if;

  -- El nombre solo se cambia si la categoría no la comparte otro local
  if exists (
    select 1 from public.categoria_restaurante where categoria_id = v_id and restaurante_id <> p_restaurante_id
  ) then
    if (select nombre from public.categoria where id = v_id) <> trim(p_nombre) then
      raise exception 'DATO_INVALIDO: esta categoría la comparten otros locales y no se le puede cambiar el nombre';
    end if;
  else
    update public.categoria set nombre = trim(p_nombre) where id = v_id;
  end if;

  update public.categoria_restaurante
  set orden = coalesce(p_orden, orden), visible = coalesce(p_visible, visible)
  where restaurante_id = p_restaurante_id and categoria_id = v_id;

  return v_id;
end;
$$;

create or replace function public.guardar_producto(
  p_restaurante_id bigint,
  p_producto_id bigint,
  p_nombre text,
  p_precio numeric,
  p_categoria_id bigint,
  p_disponible boolean
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint := p_producto_id;
begin
  perform public.exigir_admin(p_restaurante_id);
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'DATO_INVALIDO: el producto necesita un nombre';
  end if;
  if p_precio is null or p_precio < 0 then
    raise exception 'DATO_INVALIDO: el precio debe ser 0 o más';
  end if;
  if p_categoria_id is not null and not exists (
    select 1 from public.categoria_restaurante where restaurante_id = p_restaurante_id and categoria_id = p_categoria_id
  ) then
    raise exception 'DATO_INVALIDO: la categoría no es de este local';
  end if;

  if v_id is null then
    insert into public.producto (nombre, precio) values (trim(p_nombre), p_precio) returning id into v_id;
    insert into public.producto_restaurante (restaurante_id, producto_id, precio_venta, disponible)
    values (p_restaurante_id, v_id, p_precio, coalesce(p_disponible, true));
  else
    if not exists (
      select 1 from public.producto_restaurante where restaurante_id = p_restaurante_id and producto_id = v_id
    ) then
      raise exception 'DATO_INVALIDO: el producto no es de este local';
    end if;

    -- El nombre es compartido entre locales que usan el mismo producto:
    -- solo se cambia si administras todos esos locales
    if exists (
      select 1 from public.producto_restaurante pr
      where pr.producto_id = v_id and not public.es_admin_restaurante(pr.restaurante_id)
    ) then
      if (select nombre from public.producto where id = v_id) <> trim(p_nombre) then
        raise exception 'DATO_INVALIDO: este producto lo comparten otros locales y no se le puede cambiar el nombre';
      end if;
    else
      update public.producto set nombre = trim(p_nombre) where id = v_id;
    end if;

    update public.producto_restaurante
    set precio_venta = p_precio, disponible = coalesce(p_disponible, disponible)
    where restaurante_id = p_restaurante_id and producto_id = v_id;
  end if;

  -- Categoría del producto dentro de este local
  if p_categoria_id is not null then
    delete from public.producto_categoria pc
    using public.categoria_restaurante cr
    where pc.producto_id = v_id
      and cr.categoria_id = pc.categoria_id
      and cr.restaurante_id = p_restaurante_id;
    insert into public.producto_categoria (producto_id, categoria_id)
    values (v_id, p_categoria_id)
    on conflict do nothing;
  end if;

  return v_id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'crear_local(text, text, text)',
    'exigir_admin(bigint)',
    'actualizar_local(bigint, text, text, text)',
    'agregar_mesas(bigint, integer)',
    'eliminar_mesa(bigint)',
    'guardar_categoria(bigint, bigint, text, integer, boolean)',
    'guardar_producto(bigint, bigint, text, numeric, bigint, boolean)'
  ]
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Sin suscripción activa no se abre caja ni se vende
-- ---------------------------------------------------------------------
create or replace function public.asignar_caja_a_venta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.local_activo(new.restaurante_id) then
    raise exception 'SUSCRIPCION_INACTIVA: la suscripción de este local no está activa'
      using errcode = 'P0001';
  end if;

  if new.caja_sesion_id is null then
    select id into new.caja_sesion_id
    from public.caja_sesion
    where restaurante_id = new.restaurante_id and estado = 'abierta';

    if new.caja_sesion_id is null then
      raise exception 'CAJA_CERRADA: abre la caja de este local antes de vender'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.abrir_caja(
  p_restaurante_id bigint,
  p_monto_inicial numeric,
  p_notas text default null
)
returns public.caja_sesion
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja public.caja_sesion;
begin
  if auth.uid() is null or not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;

  if not public.local_activo(p_restaurante_id) then
    raise exception 'SUSCRIPCION_INACTIVA: activa la suscripción del local para abrir la caja';
  end if;

  if p_monto_inicial is null or p_monto_inicial < 0 then
    raise exception 'MONTO_INVALIDO: el monto inicial debe ser 0 o más';
  end if;

  if exists (select 1 from public.caja_sesion where restaurante_id = p_restaurante_id and estado = 'abierta') then
    raise exception 'CAJA_YA_ABIERTA: este local ya tiene una caja abierta';
  end if;

  insert into public.caja_sesion (restaurante_id, abierta_por, abierta_por_email, monto_inicial, notas_apertura)
  values (p_restaurante_id, auth.uid(), auth.jwt() ->> 'email', p_monto_inicial, nullif(trim(p_notas), ''))
  returning * into v_caja;

  return v_caja;
end;
$$;

-- ---------------------------------------------------------------------
-- Aislar las tablas compartidas por local
-- ---------------------------------------------------------------------

-- restaurante: ver los míos; editar solo vía actualizar_local()
drop policy if exists "mis locales" on public.restaurante;
create policy "mis locales" on public.restaurante
  for select to authenticated using (public.tiene_acceso_restaurante(id));

-- mesa: ver y cambiar estado en mis locales; crear/borrar vía funciones de admin
drop policy if exists "filas de mis locales" on public.mesa;
create policy "ver mesas de mis locales" on public.mesa
  for select to authenticated using (public.tiene_acceso_restaurante(restaurante_id));
create policy "cambiar estado de mesas de mis locales" on public.mesa
  for update to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

-- producto_restaurante y categoria_restaurante: solo lectura (se editan vía funciones de admin)
drop policy if exists "filas de mis locales" on public.producto_restaurante;
create policy "ver productos de mis locales" on public.producto_restaurante
  for select to authenticated using (public.tiene_acceso_restaurante(restaurante_id));

drop policy if exists "filas de mis locales" on public.categoria_restaurante;
create policy "ver categorias de mis locales" on public.categoria_restaurante
  for select to authenticated using (public.tiene_acceso_restaurante(restaurante_id));

-- producto / categoria / producto_categoria: visibles si están en alguno de mis locales
drop policy if exists "usuarios con sesion" on public.producto;
create policy "productos de mis locales" on public.producto
  for select to authenticated using (exists (
    select 1 from public.producto_restaurante pr
    where pr.producto_id = producto.id and public.tiene_acceso_restaurante(pr.restaurante_id)
  ));

drop policy if exists "usuarios con sesion" on public.categoria;
create policy "categorias de mis locales" on public.categoria
  for select to authenticated using (exists (
    select 1 from public.categoria_restaurante cr
    where cr.categoria_id = categoria.id and public.tiene_acceso_restaurante(cr.restaurante_id)
  ));

drop policy if exists "usuarios con sesion" on public.producto_categoria;
create policy "categorias de productos de mis locales" on public.producto_categoria
  for select to authenticated using (exists (
    select 1 from public.producto_restaurante pr
    where pr.producto_id = producto_categoria.producto_id and public.tiene_acceso_restaurante(pr.restaurante_id)
  ));

-- cliente / domicilio: solo clientes conocidos por mis locales
drop policy if exists "usuarios con sesion" on public.cliente;
create policy "clientes de mis locales" on public.cliente
  for select to authenticated using (
    exists (
      select 1 from public.cliente_restaurante cr
      where cr.cliente_id = cliente.id and public.tiene_acceso_restaurante(cr.restaurante_id)
    )
    or exists (
      select 1 from public.carrito c
      where c.cliente_id = cliente.id and public.tiene_acceso_restaurante(c.restaurante_id)
    )
  );

drop policy if exists "usuarios con sesion" on public.domicilio;
create policy "domicilios de clientes de mis locales" on public.domicilio
  for select to authenticated using (exists (
    select 1 from public.cliente_restaurante cr
    where cr.cliente_id = domicilio.cliente_id and public.tiene_acceso_restaurante(cr.restaurante_id)
  ));

-- tipo_pedido: pedidos de mesas o domicilios de mis locales
drop policy if exists "usuarios con sesion" on public.tipo_pedido;
create policy "pedidos de mis locales" on public.tipo_pedido
  for all to authenticated
  using (
    exists (select 1 from public.mesa m where m.id = tipo_pedido.mesa_id and public.tiene_acceso_restaurante(m.restaurante_id))
    or exists (
      select 1 from public.domicilio d
      join public.cliente_restaurante cr on cr.cliente_id = d.cliente_id
      where d.id = tipo_pedido.domicilio_id and public.tiene_acceso_restaurante(cr.restaurante_id)
    )
  )
  with check (
    exists (select 1 from public.mesa m where m.id = tipo_pedido.mesa_id and public.tiene_acceso_restaurante(m.restaurante_id))
    or exists (
      select 1 from public.domicilio d
      join public.cliente_restaurante cr on cr.cliente_id = d.cliente_id
      where d.id = tipo_pedido.domicilio_id and public.tiene_acceso_restaurante(cr.restaurante_id)
    )
  );

-- carrito_producto / venta_detalle: a través de su carrito / venta
drop policy if exists "usuarios con sesion" on public.carrito_producto;
create policy "productos de carritos de mis locales" on public.carrito_producto
  for all to authenticated
  using (exists (
    select 1 from public.carrito c where c.id = carrito_producto.carrito_id and public.tiene_acceso_restaurante(c.restaurante_id)
  ))
  with check (exists (
    select 1 from public.carrito c where c.id = carrito_producto.carrito_id and public.tiene_acceso_restaurante(c.restaurante_id)
  ));

drop policy if exists "usuarios con sesion" on public.venta_detalle;
create policy "detalle de ventas de mis locales" on public.venta_detalle
  for all to authenticated
  using (exists (
    select 1 from public.venta v where v.id = venta_detalle.venta_id and public.tiene_acceso_restaurante(v.restaurante_id)
  ))
  with check (exists (
    select 1 from public.venta v where v.id = venta_detalle.venta_id and public.tiene_acceso_restaurante(v.restaurante_id)
  ));

-- usuario / usuario_restaurante: tablas antiguas (con password_hash) que la app no usa
drop policy if exists "usuarios con sesion" on public.usuario;
drop policy if exists "filas de mis locales" on public.usuario_restaurante;
