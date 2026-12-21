-- =====================================================================
-- Quitar un producto del menú de un local (desde el POS o Administrar)
--
-- - Si está en un pedido abierto del local, no se quita (primero hay que
--   cobrar o sacar ese producto del pedido).
-- - Si nunca se vendió ni se pidió, se borra del local.
-- - Si ya tiene pedidos o ventas, se marca como eliminado y deja de verse,
--   para no romper el historial de ventas.
-- =====================================================================

alter table public.producto_restaurante
  add column if not exists eliminado boolean not null default false;

create or replace function public.quitar_producto(
  p_restaurante_id bigint,
  p_producto_id bigint
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pr public.producto_restaurante;
begin
  perform public.exigir_admin(p_restaurante_id);

  select * into v_pr
  from public.producto_restaurante
  where restaurante_id = p_restaurante_id and producto_id = p_producto_id and not eliminado
  for update;

  if v_pr.id is null then
    raise exception 'DATO_INVALIDO: el producto no es de este local';
  end if;

  if exists (
    select 1
    from public.carrito_producto cp
    join public.carrito c on c.id = cp.carrito_id
    where cp.producto_restaurante_id = v_pr.id
      and c.estado in ('pendiente', 'en preparación')
  ) then
    raise exception 'DATO_INVALIDO: este producto está en un pedido abierto. Cóbralo o sácalo del pedido antes de eliminarlo';
  end if;

  -- Su categoría dentro de este local, salvo que otro local que sigue
  -- vendiendo el producto comparta esa categoría
  delete from public.producto_categoria pc
  using public.categoria_restaurante cr
  where pc.producto_id = p_producto_id
    and cr.categoria_id = pc.categoria_id
    and cr.restaurante_id = p_restaurante_id
    and not exists (
      select 1
      from public.producto_restaurante otro
      join public.categoria_restaurante cr2
        on cr2.restaurante_id = otro.restaurante_id and cr2.categoria_id = pc.categoria_id
      where otro.producto_id = p_producto_id
        and otro.restaurante_id <> p_restaurante_id
        and not otro.eliminado
    );

  if exists (select 1 from public.carrito_producto where producto_restaurante_id = v_pr.id) then
    update public.producto_restaurante
    set eliminado = true, disponible = false
    where id = v_pr.id;
    return 'oculto';
  end if;

  delete from public.producto_restaurante where id = v_pr.id;

  -- Si ningún otro local lo usa y nunca se vendió, se borra del todo
  if not exists (select 1 from public.producto_restaurante where producto_id = p_producto_id)
     and not exists (select 1 from public.venta_detalle where producto_id = p_producto_id) then
    delete from public.producto where id = p_producto_id;
  end if;

  return 'borrado';
end;
$$;

revoke all on function public.quitar_producto(bigint, bigint) from public, anon;
grant execute on function public.quitar_producto(bigint, bigint) to authenticated;

-- guardar_producto no puede editar uno eliminado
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
      select 1 from public.producto_restaurante
      where restaurante_id = p_restaurante_id and producto_id = v_id and not eliminado
    ) then
      raise exception 'DATO_INVALIDO: el producto no es de este local';
    end if;

    -- El nombre es compartido entre locales que usan el mismo producto:
    -- solo se cambia si administras todos esos locales
    if exists (
      select 1 from public.producto_restaurante pr
      where pr.producto_id = v_id and not pr.eliminado and not public.es_admin_restaurante(pr.restaurante_id)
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
