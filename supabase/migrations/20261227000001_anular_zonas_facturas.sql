-- =====================================================================
-- Anular ventas, zonas de mesas, clientes guardados para facturar,
-- notas crédito, factura global del día y reporte por categoría y mes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Anular una venta: queda registrada, con motivo y quién la anuló,
--    pero deja de contar en totales, caja y reportes.
-- ---------------------------------------------------------------------
alter table public.venta
  add column if not exists anulada_en timestamptz,
  add column if not exists anulada_por uuid references auth.users (id),
  add column if not exists anulada_por_email text,
  add column if not exists motivo_anulacion text;

create index if not exists venta_anuladas on public.venta (restaurante_id, anulada_en) where anulada_en is not null;

-- Al anular, lo vendido vuelve al inventario con su propio movimiento
alter table public.inventario_movimiento drop constraint if exists inventario_movimiento_tipo_check;
alter table public.inventario_movimiento add constraint inventario_movimiento_tipo_check
  check (tipo in ('importacion', 'ajuste', 'venta', 'anulacion'));

-- ---------------------------------------------------------------------
-- 2. Zonas de mesas (salón, terraza…)
-- ---------------------------------------------------------------------
alter table public.mesa add column if not exists zona text;

drop function if exists public.agregar_mesas(bigint, integer);
create or replace function public.agregar_mesas(p_restaurante_id bigint, p_cantidad integer, p_zona text default null)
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
  insert into public.mesa (restaurante_id, numero_mesa, capacidad, estado, zona)
  select p_restaurante_id, v_ultimo + n, 4, 'disponible', nullif(trim(p_zona), '')
  from generate_series(1, p_cantidad) as n;
end;
$$;
revoke all on function public.agregar_mesas(bigint, integer, text) from public, anon;
grant execute on function public.agregar_mesas(bigint, integer, text) to authenticated;

create or replace function public.cambiar_zona_mesa(p_mesa_id bigint, p_zona text)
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
    raise exception 'SIN_ACCESO: mesa no encontrada' using errcode = '42501';
  end if;
  perform public.exigir_admin(v_restaurante);
  if length(trim(coalesce(p_zona, ''))) > 40 then
    raise exception 'DATO_INVALIDO: el nombre de la zona es muy largo';
  end if;
  update public.mesa set zona = nullif(trim(p_zona), '') where id = p_mesa_id;
end;
$$;
revoke all on function public.cambiar_zona_mesa(bigint, text) from public, anon;
grant execute on function public.cambiar_zona_mesa(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Clientes guardados para la factura electrónica
-- ---------------------------------------------------------------------
create table if not exists public.cliente_factura (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  documento text not null check (documento in ('13', '31', '22', '41')),
  numero text not null,
  nombre text not null,
  correo text,
  direccion text,
  telefono text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (restaurante_id, documento, numero)
);
create index if not exists cliente_factura_numero on public.cliente_factura (restaurante_id, numero);

alter table public.cliente_factura enable row level security;
drop policy if exists "clientes de factura de mis locales" on public.cliente_factura;
create policy "clientes de factura de mis locales" on public.cliente_factura
  for all to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

-- ---------------------------------------------------------------------
-- 4. Factura global del día: una factura que cubre varias ventas
-- ---------------------------------------------------------------------
alter table public.factura_electronica
  alter column venta_id drop not null,
  add column if not exists tipo text not null default 'venta' check (tipo in ('venta', 'global')),
  add column if not exists dia date;

create table if not exists public.factura_global_venta (
  factura_id bigint not null references public.factura_electronica (id) on delete cascade,
  venta_id integer not null unique references public.venta (id) on delete cascade,
  primary key (factura_id, venta_id)
);

drop policy if exists "registrar facturas de mis locales" on public.factura_electronica;
create policy "registrar facturas de mis locales" on public.factura_electronica
  for insert to authenticated
  with check (
    public.tiene_acceso_restaurante(restaurante_id)
    and (
      (tipo = 'venta' and exists (select 1 from public.venta v where v.id = venta_id and v.restaurante_id = factura_electronica.restaurante_id))
      or (tipo = 'global' and venta_id is null)
    )
  );

alter table public.factura_global_venta enable row level security;
drop policy if exists "ver ventas de facturas globales" on public.factura_global_venta;
create policy "ver ventas de facturas globales" on public.factura_global_venta
  for select to authenticated
  using (exists (select 1 from public.factura_electronica f where f.id = factura_id and public.tiene_acceso_restaurante(f.restaurante_id)));
drop policy if exists "registrar ventas de facturas globales" on public.factura_global_venta;
create policy "registrar ventas de facturas globales" on public.factura_global_venta
  for insert to authenticated
  with check (exists (
    select 1 from public.factura_electronica f
    join public.venta v on v.id = venta_id and v.restaurante_id = f.restaurante_id
    where f.id = factura_id and f.tipo = 'global' and f.estado = 'emitida' and public.tiene_acceso_restaurante(f.restaurante_id)
  ));

-- ---------------------------------------------------------------------
-- 5. Notas crédito (anulan ante la DIAN lo facturado de una venta)
-- ---------------------------------------------------------------------
create table if not exists public.nota_credito (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  venta_id integer not null references public.venta (id) on delete cascade,
  factura_id bigint not null references public.factura_electronica (id) on delete cascade,
  estado text not null check (estado in ('emitida', 'error')),
  concepto text not null, -- '2' anulación total · '1' devolución parcial (venta dentro de una factura global)
  motivo text,
  numero text,
  cude text,
  url_publica text,
  qr text,
  total numeric(14, 2),
  error text,
  creada_por uuid default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now()
);
create unique index if not exists nota_credito_una_por_venta on public.nota_credito (venta_id) where estado = 'emitida';
create index if not exists nota_credito_restaurante on public.nota_credito (restaurante_id, creado_en desc);

alter table public.nota_credito enable row level security;
drop policy if exists "ver notas credito de mis locales" on public.nota_credito;
create policy "ver notas credito de mis locales" on public.nota_credito
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));
drop policy if exists "registrar notas credito de mis locales" on public.nota_credito;
create policy "registrar notas credito de mis locales" on public.nota_credito
  for insert to authenticated
  with check (
    public.tiene_acceso_restaurante(restaurante_id)
    and exists (select 1 from public.venta v where v.id = venta_id and v.restaurante_id = nota_credito.restaurante_id)
  );

-- Factura (propia o global) que cubre una venta
create or replace function public.factura_de_venta(p_venta_id bigint)
returns public.factura_electronica
language sql
stable
security definer
set search_path = public
as $$
  select f.* from public.factura_electronica f
  where f.estado = 'emitida'
    and (f.venta_id = p_venta_id
      or exists (select 1 from public.factura_global_venta g where g.factura_id = f.id and g.venta_id = p_venta_id))
  order by f.id
  limit 1;
$$;
revoke all on function public.factura_de_venta(bigint) from public, anon;

-- ---------------------------------------------------------------------
-- Anular venta
-- ---------------------------------------------------------------------
create or replace function public.anular_venta(p_venta_id bigint, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_venta public.venta;
  v_caja_abierta boolean;
  d record;
  v_stock numeric;
begin
  select * into v_venta from public.venta where id = p_venta_id for update;
  if v_venta.id is null or auth.uid() is null or not public.tiene_acceso_restaurante(v_venta.restaurante_id) then
    raise exception 'SIN_ACCESO: venta no encontrada' using errcode = '42501';
  end if;
  if v_venta.anulada_en is not null then
    raise exception 'YA_ANULADA: esta venta ya estaba anulada';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'DATO_INVALIDO: escribe el motivo de la anulación';
  end if;

  -- Con la caja ya cerrada, solo el administrador puede anular
  select exists (select 1 from public.caja_sesion c where c.id = v_venta.caja_sesion_id and c.estado = 'abierta')
  into v_caja_abierta;
  if not coalesce(v_caja_abierta, false) and not public.es_admin_restaurante(v_venta.restaurante_id) then
    raise exception 'SIN_ACCESO: la caja de esta venta ya se cerró; solo el administrador puede anularla' using errcode = '42501';
  end if;

  -- Si fue a la DIAN, primero tiene que existir la nota crédito
  if (public.factura_de_venta(p_venta_id)).id is not null
     and not exists (select 1 from public.nota_credito n where n.venta_id = p_venta_id and n.estado = 'emitida') then
    raise exception 'FACTURADA: esta venta tiene factura electrónica; primero hay que hacer la nota crédito';
  end if;

  update public.venta set
    anulada_en = now(),
    anulada_por = auth.uid(),
    anulada_por_email = auth.jwt() ->> 'email',
    motivo_anulacion = trim(p_motivo)
  where id = p_venta_id;

  -- Lo vendido vuelve al inventario
  for d in select producto_id, cantidad from public.venta_detalle where venta_id = p_venta_id and producto_id is not null loop
    update public.producto_restaurante
    set stock = stock + d.cantidad
    where restaurante_id = v_venta.restaurante_id and producto_id = d.producto_id and stock is not null
    returning stock into v_stock;
    if found then
      insert into public.inventario_movimiento (restaurante_id, producto_id, tipo, cantidad, stock_resultante, venta_id, nota, creado_por)
      values (v_venta.restaurante_id, d.producto_id, 'anulacion', d.cantidad, v_stock, p_venta_id, 'Venta anulada', auth.uid());
    end if;
  end loop;
end;
$$;
revoke all on function public.anular_venta(bigint, text) from public, anon;
grant execute on function public.anular_venta(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- Caja y ventas del día sin las anuladas
-- ---------------------------------------------------------------------
create or replace function public.resumen_caja(p_caja_id bigint)
returns table(num_ventas integer, total_ventas numeric, total_efectivo numeric, totales_por_metodo jsonb, efectivo_esperado numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_caja public.caja_sesion;
begin
  select * into v_caja from public.caja_sesion where id = p_caja_id;

  if v_caja.id is null or not public.tiene_acceso_restaurante(v_caja.restaurante_id) then
    raise exception 'SIN_ACCESO: caja no encontrada' using errcode = '42501';
  end if;

  return query
  with v as (
    select coalesce(lower(metodo_pago), 'otro') as metodo, total
    from public.venta
    where caja_sesion_id = p_caja_id and anulada_en is null
  ),
  por_metodo as (
    select metodo, sum(total) as total from v group by metodo
  )
  select
    (select count(*)::integer from v),
    (select coalesce(sum(total), 0) from v),
    (select coalesce(sum(total), 0) from v where metodo = 'efectivo'),
    coalesce((select jsonb_object_agg(metodo, total) from por_metodo), '{}'::jsonb),
    v_caja.monto_inicial + (select coalesce(sum(total), 0) from v where metodo = 'efectivo');
end;
$$;

create or replace function public.ventas_del_dia(p_restaurante_id bigint, p_dia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ini timestamp;
  v_fin timestamp;
  v_resultado jsonb;
begin
  if auth.uid() is null or not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;

  v_ini := ((p_dia + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';
  v_fin := v_ini + interval '1 day';

  with todas as (
    select
      ve.id,
      ve.total,
      ve.metodo_pago,
      ve.tipo_de_pedido::text as tipo,
      ve.dinero_recibido,
      ve.cambio_dado,
      ve.caja_sesion_id,
      (ve.fecha at time zone 'UTC') as momento,
      m.numero_mesa,
      m.zona,
      cl.nombre as cliente,
      d.direccion,
      ve.anulada_en,
      ve.anulada_por_email,
      ve.motivo_anulacion
    from public.venta ve
    left join public.carrito c on c.id = ve.carrito_id
    left join public.tipo_pedido tp on tp.id = c.tipo_pedido_id
    left join public.mesa m on m.id = tp.mesa_id
    left join public.domicilio d on d.id = tp.domicilio_id
    left join public.cliente cl on cl.id = coalesce(ve.cliente_id, d.cliente_id)
    where ve.restaurante_id = p_restaurante_id
      and ve.fecha >= v_ini and ve.fecha < v_fin
  ),
  v as (select * from todas where anulada_en is null)
  select jsonb_build_object(
    'resumen', jsonb_build_object(
      'num_ventas', (select count(*) from v),
      'total', (select coalesce(sum(total), 0) from v),
      'por_metodo', (select coalesce(jsonb_object_agg(metodo_pago, t), '{}'::jsonb)
                     from (select metodo_pago, sum(total) t from v group by 1) x),
      'por_tipo', (select coalesce(jsonb_object_agg(tipo, jsonb_build_object('num', n, 'total', t)), '{}'::jsonb)
                   from (select tipo, count(*) n, sum(total) t from v group by 1) x),
      'anuladas', jsonb_build_object(
        'num', (select count(*) from todas where anulada_en is not null),
        'total', (select coalesce(sum(total), 0) from todas where anulada_en is not null)
      )
    ),
    'productos', (
      select coalesce(jsonb_agg(p order by p.total desc), '[]'::jsonb)
      from (
        select vd.nombre_producto as nombre, sum(vd.cantidad) as cantidad, sum(vd.subtotal) as total
        from public.venta_detalle vd
        join v on v.id = vd.venta_id
        group by vd.nombre_producto
      ) p
    ),
    'ventas', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id,
        'momento', t.momento,
        'total', t.total,
        'metodo_pago', t.metodo_pago,
        'tipo', t.tipo,
        'mesa', t.numero_mesa,
        'zona', t.zona,
        'cliente', t.cliente,
        'direccion', t.direccion,
        'dinero_recibido', t.dinero_recibido,
        'cambio_dado', t.cambio_dado,
        'caja_id', t.caja_sesion_id,
        'anulada_en', t.anulada_en,
        'anulada_por', t.anulada_por_email,
        'motivo_anulacion', t.motivo_anulacion,
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'nombre', vd.nombre_producto,
            'cantidad', vd.cantidad,
            'precio', vd.precio_unitario,
            'subtotal', vd.subtotal
          ) order by vd.id), '[]'::jsonb)
          from public.venta_detalle vd
          where vd.venta_id = t.id
        )
      ) order by t.momento desc), '[]'::jsonb)
      from todas t
    )
  ) into v_resultado;

  return v_resultado;
end;
$$;

-- ---------------------------------------------------------------------
-- Factura global: ventas del día todavía sin factura (ni anuladas)
-- ---------------------------------------------------------------------
create or replace function public.ventas_para_factura_global(p_restaurante_id bigint, p_dia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ini timestamp;
  v_fin timestamp;
  v_resultado jsonb;
begin
  if auth.uid() is null or not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;
  v_ini := ((p_dia + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';
  v_fin := v_ini + interval '1 day';

  with v as (
    select ve.id, ve.total, coalesce(lower(ve.metodo_pago), 'otro') as metodo
    from public.venta ve
    where ve.restaurante_id = p_restaurante_id
      and ve.fecha >= v_ini and ve.fecha < v_fin
      and ve.anulada_en is null
      and not exists (select 1 from public.factura_electronica f where f.venta_id = ve.id and f.estado = 'emitida')
      and not exists (select 1 from public.factura_global_venta g where g.venta_id = ve.id)
  )
  select jsonb_build_object(
    'ventas', (select coalesce(jsonb_agg(id order by id), '[]'::jsonb) from v),
    'total', (select coalesce(sum(total), 0) from v),
    'por_metodo', (select coalesce(jsonb_object_agg(metodo, t), '{}'::jsonb) from (select metodo, sum(total) t from v group by 1) x),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'producto_id', i.producto_id, 'nombre', i.nombre, 'precio', i.precio, 'cantidad', i.cantidad
      ) order by i.nombre), '[]'::jsonb)
      from (
        select vd.producto_id, vd.nombre_producto as nombre, vd.precio_unitario as precio, sum(vd.cantidad) as cantidad
        from public.venta_detalle vd join v on v.id = vd.venta_id
        group by vd.producto_id, vd.nombre_producto, vd.precio_unitario
      ) i
    )
  ) into v_resultado;
  return v_resultado;
end;
$$;
revoke all on function public.ventas_para_factura_global(bigint, date) from public, anon;
grant execute on function public.ventas_para_factura_global(bigint, date) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Reporte por categoría y mes (días de trabajo de 5 a. m. a 5 a. m.)
-- ---------------------------------------------------------------------
create or replace function public.reporte_ventas_anual(p_restaurante_id bigint, p_anio integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ini timestamp;
  v_fin timestamp;
  v_resultado jsonb;
begin
  if auth.uid() is null or not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;
  v_ini := ((make_date(p_anio, 1, 1) + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';
  v_fin := ((make_date(p_anio + 1, 1, 1) + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';

  with v as (
    select ve.id, ve.total,
      extract(month from ((ve.fecha at time zone 'UTC') at time zone 'America/Bogota') - interval '5 hours')::int as mes
    from public.venta ve
    where ve.restaurante_id = p_restaurante_id
      and ve.fecha >= v_ini and ve.fecha < v_fin
      and ve.anulada_en is null
  ),
  lineas as (
    select v.mes, vd.cantidad, vd.subtotal,
      coalesce((
        select c.nombre from public.producto_categoria pc
        join public.categoria c on c.id = pc.categoria_id
        where pc.producto_id = vd.producto_id
        order by pc.categoria_id limit 1
      ), 'Sin categoría') as categoria
    from public.venta_detalle vd join v on v.id = vd.venta_id
  )
  select jsonb_build_object(
    'meses', (
      select coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'ventas', n, 'total', t) order by mes), '[]'::jsonb)
      from (select mes, count(*) n, sum(total) t from v group by mes) x
    ),
    'categorias', (
      select coalesce(jsonb_agg(jsonb_build_object('categoria', categoria, 'mes', mes, 'cantidad', q, 'total', t)), '[]'::jsonb)
      from (select categoria, mes, sum(cantidad) q, sum(subtotal) t from lineas group by categoria, mes) x
    )
  ) into v_resultado;
  return v_resultado;
end;
$$;
revoke all on function public.reporte_ventas_anual(bigint, integer) from public, anon;
grant execute on function public.reporte_ventas_anual(bigint, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Ventas de un periodo para exportar a la contadora (sin detalle)
-- ---------------------------------------------------------------------
create or replace function public.ventas_para_contabilidad(p_restaurante_id bigint, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ini timestamp;
  v_fin timestamp;
begin
  if auth.uid() is null or not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;
  v_ini := ((p_desde + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';
  v_fin := ((p_hasta + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', ve.id,
      'momento', ve.fecha at time zone 'UTC',
      'dia', (((ve.fecha at time zone 'UTC') at time zone 'America/Bogota') - interval '5 hours')::date,
      'total', ve.total,
      'metodo_pago', coalesce(lower(ve.metodo_pago), 'otro'),
      'anulada', ve.anulada_en is not null,
      'motivo_anulacion', ve.motivo_anulacion,
      'factura', (public.factura_de_venta(ve.id)).numero,
      'nota_credito', (select n.numero from public.nota_credito n where n.venta_id = ve.id and n.estado = 'emitida' limit 1)
    ) order by ve.fecha), '[]'::jsonb)
    from public.venta ve
    where ve.restaurante_id = p_restaurante_id and ve.fecha >= v_ini and ve.fecha < v_fin
  );
end;
$$;
revoke all on function public.ventas_para_contabilidad(bigint, date, date) from public, anon;
grant execute on function public.ventas_para_contabilidad(bigint, date, date) to authenticated;
