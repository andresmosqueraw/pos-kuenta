-- =====================================================================
-- 7) Cada pedido tiene su propio carrito y cada venta se guarda completa.
--
-- Antes: carrito.tipo_pedido_id era UNIQUE (un solo carrito por mesa para
-- siempre) y venta.carrito_id también, así que cada mesa solo podía
-- registrar UNA venta en toda su vida. Las siguientes "se cobraban" pero
-- la app devolvía la venta vieja y no guardaba nada.
--
-- Ahora: puede haber muchos carritos por mesa/domicilio, pero solo uno
-- abierto ('pendiente' / 'en preparación'). La venta se registra con
-- registrar_venta() en una sola transacción.
-- =====================================================================

alter table public.carrito drop constraint if exists carrito_tipo_pedido_id_key;

-- Arreglo de datos: carritos ya cobrados que quedaron "reabiertos".
-- Se cierran, y si tenían productos nuevos sin cobrar se pasan a un
-- carrito nuevo abierto para no perderlos.
do $$
declare
  c record;
  v_nuevo bigint;
begin
  for c in
    select ca.* from public.carrito ca
    where ca.estado in ('pendiente', 'en preparación')
      and exists (select 1 from public.venta v where v.carrito_id = ca.id)
  loop
    update public.carrito set estado = 'completado' where id = c.id;

    if exists (select 1 from public.carrito_producto where carrito_id = c.id) then
      insert into public.carrito (restaurante_id, tipo_pedido_id, cliente_id, estado)
      values (c.restaurante_id, c.tipo_pedido_id, c.cliente_id, 'pendiente')
      returning id into v_nuevo;

      update public.carrito_producto set carrito_id = v_nuevo where carrito_id = c.id;
    end if;
  end loop;
end $$;

create unique index if not exists carrito_abierto_por_pedido
  on public.carrito (tipo_pedido_id)
  where estado in ('pendiente', 'en preparación');

-- ---------------------------------------------------------------------
-- Registrar una venta completa (venta + detalle + cerrar carrito + liberar mesa)
-- ---------------------------------------------------------------------
create or replace function public.registrar_venta(
  p_carrito_id bigint,
  p_total numeric,
  p_dinero_recibido numeric,
  p_cambio_dado numeric,
  p_metodo_pago text,
  p_cliente_id bigint default null
)
returns public.venta
language plpgsql
security definer
set search_path = public
as $$
declare
  v_carrito public.carrito;
  v_tipo public.tipo_pedido;
  v_venta public.venta;
  v_total numeric;
begin
  select * into v_carrito from public.carrito where id = p_carrito_id for update;
  if v_carrito.id is null then
    raise exception 'DATO_INVALIDO: el pedido no existe';
  end if;
  if auth.uid() is null or not public.tiene_acceso_restaurante(v_carrito.restaurante_id) then
    raise exception 'SIN_ACCESO: no tienes acceso a este local' using errcode = '42501';
  end if;

  -- Doble clic / reintento: devolver la venta ya registrada
  select * into v_venta from public.venta where carrito_id = p_carrito_id;
  if v_venta.id is not null then
    return v_venta;
  end if;

  if v_carrito.estado not in ('pendiente', 'en preparación') then
    raise exception 'DATO_INVALIDO: este pedido ya está cerrado';
  end if;

  select coalesce(sum(subtotal), 0) into v_total from public.carrito_producto where carrito_id = p_carrito_id;
  if v_total <= 0 then
    raise exception 'DATO_INVALIDO: el pedido no tiene productos';
  end if;
  if p_total is not null and abs(round(p_total) - round(v_total)) >= 1 then
    raise exception 'DATO_INVALIDO: el pedido cambió desde otro equipo (total actual %). Recarga e intenta de nuevo', v_total;
  end if;

  select * into v_tipo from public.tipo_pedido where id = v_carrito.tipo_pedido_id;

  -- El trigger asignar_caja_a_venta exige caja abierta y suscripción activa
  insert into public.venta (
    carrito_id, restaurante_id, cliente_id, total, dinero_recibido, cambio_dado,
    tipo_de_pedido, metodo_pago, fecha
  ) values (
    p_carrito_id, v_carrito.restaurante_id, coalesce(p_cliente_id, v_carrito.cliente_id), v_total,
    greatest(coalesce(p_dinero_recibido, v_total), 0), greatest(coalesce(p_cambio_dado, 0), 0),
    (case when v_tipo.mesa_id is not null then 'MESA' else 'DOMICILIO' end)::public.tipo_pedido_enum,
    coalesce(nullif(p_metodo_pago, ''), 'efectivo'),
    now()
  )
  returning * into v_venta;

  insert into public.venta_detalle (venta_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
  select v_venta.id, pr.producto_id, p.nombre, cp.cantidad, cp.precio_unitario, cp.subtotal
  from public.carrito_producto cp
  join public.producto_restaurante pr on pr.id = cp.producto_restaurante_id
  join public.producto p on p.id = pr.producto_id
  where cp.carrito_id = p_carrito_id;

  update public.carrito set estado = 'completado' where id = p_carrito_id;

  if v_tipo.mesa_id is not null then
    update public.mesa set estado = 'disponible' where id = v_tipo.mesa_id;
  end if;

  return v_venta;
end;
$$;

revoke all on function public.registrar_venta(bigint, numeric, numeric, numeric, text, bigint) from public, anon;
grant execute on function public.registrar_venta(bigint, numeric, numeric, numeric, text, bigint) to authenticated;
