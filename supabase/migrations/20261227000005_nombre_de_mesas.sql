-- Cada puesto puede tener su propio nombre («Para llevar 1», «Caja 1», «Barra»):
-- no todo lo que se usa para vender es una mesa.
alter table public.mesa add column if not exists nombre text
  check (nombre is null or char_length(trim(nombre)) between 1 and 40);

create or replace function public.cambiar_nombre_mesa(p_mesa_id bigint, p_nombre text)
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
  if length(trim(coalesce(p_nombre, ''))) > 40 then
    raise exception 'DATO_INVALIDO: el nombre es muy largo';
  end if;
  update public.mesa set nombre = nullif(trim(p_nombre), '') where id = p_mesa_id;
end;
$$;
revoke all on function public.cambiar_nombre_mesa(bigint, text) from public, anon;
grant execute on function public.cambiar_nombre_mesa(bigint, text) to authenticated;

-- Ventas del día con el nombre del puesto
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
      m.nombre as nombre_mesa,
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
        'mesa_nombre', t.nombre_mesa,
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

-- Rica Arepa: las dos «CAJA» de Maidensoft son pedidos para llevar que se cobran en el mostrador
update public.mesa set nombre = 'Para llevar ' || (numero_mesa - 8), zona = 'Para llevar'
where restaurante_id = 3 and numero_mesa in (9, 10);
update public.mesa set nombre = 'Barra' where restaurante_id = 3 and numero_mesa = 8;

-- Boutique: vende desde dos cajas, no desde mesas
update public.mesa set nombre = 'Caja ' || numero_mesa, capacidad = null where restaurante_id = 4 and numero_mesa in (1, 2);
