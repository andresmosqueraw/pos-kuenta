-- =====================================================================
-- Inventario por local: existencias de cada producto, costo unitario
-- opcional e historial de movimientos. Cada venta descuenta sola.
-- stock = null → ese producto no lleva inventario (p. ej. platos del día).
-- =====================================================================

alter table public.producto_restaurante
  add column if not exists stock numeric(12, 2),
  add column if not exists costo_unitario numeric(14, 2);

create table if not exists public.inventario_movimiento (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  producto_id integer not null references public.producto (id) on delete cascade,
  tipo text not null check (tipo in ('importacion', 'ajuste', 'venta')),
  cantidad numeric(12, 2) not null,        -- + entra, − sale
  stock_resultante numeric(12, 2),
  venta_id integer references public.venta (id) on delete set null,
  nota text,
  creado_por uuid default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now()
);

create index if not exists inventario_movimiento_local
  on public.inventario_movimiento (restaurante_id, creado_en desc);
create index if not exists inventario_movimiento_producto
  on public.inventario_movimiento (restaurante_id, producto_id, creado_en desc);

alter table public.inventario_movimiento enable row level security;

drop policy if exists "ver movimientos de mis locales" on public.inventario_movimiento;
create policy "ver movimientos de mis locales" on public.inventario_movimiento
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));
-- Escrituras: solo por las funciones de abajo y el trigger de ventas.

-- ---------------------------------------------------------------------
-- Cada producto vendido descuenta su existencia (si lleva inventario)
-- ---------------------------------------------------------------------
create or replace function public.descontar_inventario_venta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurante integer;
  v_stock numeric;
begin
  if new.producto_id is null then
    return new;
  end if;
  select restaurante_id into v_restaurante from public.venta where id = new.venta_id;

  update public.producto_restaurante
  set stock = stock - new.cantidad
  where restaurante_id = v_restaurante and producto_id = new.producto_id and stock is not null
  returning stock into v_stock;

  if found then
    insert into public.inventario_movimiento (restaurante_id, producto_id, tipo, cantidad, stock_resultante, venta_id)
    values (v_restaurante, new.producto_id, 'venta', -new.cantidad, v_stock, new.venta_id);
  end if;
  return new;
exception when others then
  -- El inventario nunca debe impedir cobrar una venta
  raise warning 'descontar_inventario_venta: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists descontar_inventario on public.venta_detalle;
create trigger descontar_inventario
  after insert on public.venta_detalle
  for each row execute function public.descontar_inventario_venta();

-- ---------------------------------------------------------------------
-- Ajustar la existencia de un producto (conteo físico, entrada de mercancía)
-- p_stock null = dejar de llevar inventario de ese producto
-- ---------------------------------------------------------------------
create or replace function public.ajustar_inventario(
  p_restaurante_id bigint,
  p_producto_id bigint,
  p_stock numeric,
  p_costo numeric default null,
  p_nota text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anterior numeric;
begin
  perform public.exigir_admin(p_restaurante_id);
  if p_stock is not null and (p_stock < 0 or p_stock > 1000000) then
    raise exception 'DATO_INVALIDO: la cantidad debe estar entre 0 y 1.000.000';
  end if;
  if p_costo is not null and p_costo < 0 then
    raise exception 'DATO_INVALIDO: el costo no puede ser negativo';
  end if;

  select stock into v_anterior from public.producto_restaurante
  where restaurante_id = p_restaurante_id and producto_id = p_producto_id
  for update;
  if not found then
    raise exception 'DATO_INVALIDO: el producto no es de este local';
  end if;

  update public.producto_restaurante
  set stock = p_stock,
      costo_unitario = coalesce(p_costo, costo_unitario)
  where restaurante_id = p_restaurante_id and producto_id = p_producto_id;

  if p_stock is not null and p_stock is distinct from v_anterior then
    insert into public.inventario_movimiento (restaurante_id, producto_id, tipo, cantidad, stock_resultante, nota)
    values (p_restaurante_id, p_producto_id, 'ajuste', p_stock - coalesce(v_anterior, 0), p_stock, nullif(trim(p_nota), ''));
  end if;
end;
$$;

-- Quitar tildes sin depender de la extensión unaccent
create or replace function public.unaccent_simple(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select translate(t, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN');
$$;

-- ---------------------------------------------------------------------
-- Importar inventario: [{producto_id?, nombre, precio?, stock, costo?}, ...]
-- Busca el producto por id o por nombre (sin tildes ni mayúsculas);
-- si no existe y trae precio, lo crea. Deja la existencia igual al Excel.
-- ---------------------------------------------------------------------
create or replace function public.importar_inventario(p_restaurante_id bigint, p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  f jsonb;
  v_producto bigint;
  v_anterior numeric;
  v_stock numeric;
  v_precio numeric;
  v_costo numeric;
  v_nombre text;
  v_actualizados int := 0;
  v_creados int := 0;
  v_omitidos jsonb := '[]'::jsonb;
begin
  perform public.exigir_admin(p_restaurante_id);
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATO_INVALIDO: el archivo no trae productos';
  end if;
  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATO_INVALIDO: máximo 5.000 productos por archivo';
  end if;

  for f in select * from jsonb_array_elements(p_filas)
  loop
    v_nombre := trim(f ->> 'nombre');
    v_stock := nullif(f ->> 'stock', '')::numeric;
    v_precio := nullif(f ->> 'precio', '')::numeric;
    v_costo := nullif(f ->> 'costo', '')::numeric;
    v_producto := nullif(f ->> 'producto_id', '')::bigint;

    if v_stock is null or v_stock < 0 or coalesce(v_nombre, '') = '' then
      v_omitidos := v_omitidos || jsonb_build_object('nombre', coalesce(v_nombre, '(sin nombre)'), 'motivo', 'sin cantidad válida');
      continue;
    end if;

    if v_producto is null then
      select pr.producto_id into v_producto
      from public.producto_restaurante pr
      join public.producto p on p.id = pr.producto_id
      where pr.restaurante_id = p_restaurante_id
        and not coalesce(pr.eliminado, false)
        and lower(public.unaccent_simple(regexp_replace(trim(p.nombre), '\s+', ' ', 'g')))
          = lower(public.unaccent_simple(regexp_replace(v_nombre, '\s+', ' ', 'g')))
      order by pr.id
      limit 1;
    end if;

    if v_producto is null then
      if v_precio is null or v_precio <= 0 then
        v_omitidos := v_omitidos || jsonb_build_object('nombre', v_nombre, 'motivo', 'no existe en el local y no trae precio');
        continue;
      end if;
      insert into public.producto (nombre, precio) values (v_nombre, v_precio) returning id into v_producto;
      insert into public.producto_restaurante (restaurante_id, producto_id, precio_venta, disponible, stock, costo_unitario)
      values (p_restaurante_id, v_producto, v_precio, true, v_stock, v_costo);
      insert into public.inventario_movimiento (restaurante_id, producto_id, tipo, cantidad, stock_resultante, nota)
      values (p_restaurante_id, v_producto, 'importacion', v_stock, v_stock, 'Producto nuevo desde Excel');
      v_creados := v_creados + 1;
    else
      select stock into v_anterior from public.producto_restaurante
      where restaurante_id = p_restaurante_id and producto_id = v_producto
      for update;
      if not found then
        v_omitidos := v_omitidos || jsonb_build_object('nombre', v_nombre, 'motivo', 'no es de este local');
        continue;
      end if;
      update public.producto_restaurante
      set stock = v_stock, costo_unitario = coalesce(v_costo, costo_unitario)
      where restaurante_id = p_restaurante_id and producto_id = v_producto;
      insert into public.inventario_movimiento (restaurante_id, producto_id, tipo, cantidad, stock_resultante, nota)
      values (p_restaurante_id, v_producto, 'importacion', v_stock - coalesce(v_anterior, 0), v_stock, 'Importado desde Excel');
      v_actualizados := v_actualizados + 1;
    end if;
    v_producto := null;
  end loop;

  return jsonb_build_object('actualizados', v_actualizados, 'creados', v_creados, 'omitidos', v_omitidos);
end;
$$;


revoke all on function public.ajustar_inventario(bigint, bigint, numeric, numeric, text) from public, anon;
grant execute on function public.ajustar_inventario(bigint, bigint, numeric, numeric, text) to authenticated;
revoke all on function public.importar_inventario(bigint, jsonb) from public, anon;
grant execute on function public.importar_inventario(bigint, jsonb) to authenticated;
revoke all on function public.descontar_inventario_venta() from public, anon, authenticated;
