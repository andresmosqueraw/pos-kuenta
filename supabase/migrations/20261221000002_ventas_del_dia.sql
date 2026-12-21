-- =====================================================================
-- Ventas de un día de trabajo (5:00 a. m. a 4:59 a. m., hora de Colombia)
-- venta.fecha es timestamp sin zona guardado en UTC.
-- =====================================================================

create index if not exists venta_restaurante_fecha on public.venta (restaurante_id, fecha desc);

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

  -- Inicio y fin del día de trabajo, pasados a UTC sin zona como venta.fecha
  v_ini := ((p_dia + time '05:00') at time zone 'America/Bogota') at time zone 'UTC';
  v_fin := v_ini + interval '1 day';

  with v as (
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
      cl.nombre as cliente,
      d.direccion
    from public.venta ve
    left join public.carrito c on c.id = ve.carrito_id
    left join public.tipo_pedido tp on tp.id = c.tipo_pedido_id
    left join public.mesa m on m.id = tp.mesa_id
    left join public.domicilio d on d.id = tp.domicilio_id
    left join public.cliente cl on cl.id = coalesce(ve.cliente_id, d.cliente_id)
    where ve.restaurante_id = p_restaurante_id
      and ve.fecha >= v_ini and ve.fecha < v_fin
  )
  select jsonb_build_object(
    'resumen', jsonb_build_object(
      'num_ventas', (select count(*) from v),
      'total', (select coalesce(sum(total), 0) from v),
      'por_metodo', (select coalesce(jsonb_object_agg(metodo_pago, t), '{}'::jsonb)
                     from (select metodo_pago, sum(total) t from v group by 1) x),
      'por_tipo', (select coalesce(jsonb_object_agg(tipo, jsonb_build_object('num', n, 'total', t)), '{}'::jsonb)
                   from (select tipo, count(*) n, sum(total) t from v group by 1) x)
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
        'id', v.id,
        'momento', v.momento,
        'total', v.total,
        'metodo_pago', v.metodo_pago,
        'tipo', v.tipo,
        'mesa', v.numero_mesa,
        'cliente', v.cliente,
        'direccion', v.direccion,
        'dinero_recibido', v.dinero_recibido,
        'cambio_dado', v.cambio_dado,
        'caja_id', v.caja_sesion_id,
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'nombre', vd.nombre_producto,
            'cantidad', vd.cantidad,
            'precio', vd.precio_unitario,
            'subtotal', vd.subtotal
          ) order by vd.id), '[]'::jsonb)
          from public.venta_detalle vd
          where vd.venta_id = v.id
        )
      ) order by v.momento desc), '[]'::jsonb)
      from v
    )
  ) into v_resultado;

  return v_resultado;
end;
$$;

revoke all on function public.ventas_del_dia(bigint, date) from public, anon;
grant execute on function public.ventas_del_dia(bigint, date) to authenticated;
