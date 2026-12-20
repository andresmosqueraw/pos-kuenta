-- =====================================================================
-- Una caja por día de trabajo
--
-- El día de trabajo va de 5:00 a. m. a 4:59 a. m. del día siguiente (hora
-- de Colombia), para que una venta a la 1 a. m. cuente en la noche anterior.
-- Si la caja abierta es de un día de trabajo anterior, no se puede vender:
-- hay que cerrarla (contando el efectivo) y abrir la de hoy.
-- La caja nunca se cierra sola: el cierre necesita el conteo de efectivo.
-- =====================================================================

create or replace function public.dia_trabajo(p_momento timestamptz)
returns date
language sql
immutable
set search_path = public
as $$
  select ((p_momento at time zone 'America/Bogota') - interval '5 hours')::date;
$$;

alter table public.caja_sesion
  add column if not exists dia_trabajo date;

update public.caja_sesion
set dia_trabajo = public.dia_trabajo(abierta_en)
where dia_trabajo is null and estado = 'cerrada';

-- Las cajas abiertas cuando entra esta regla cuentan como de hoy, para no
-- bloquear la venta de golpe; desde el próximo día de trabajo ya aplica.
update public.caja_sesion
set dia_trabajo = public.dia_trabajo(now())
where dia_trabajo is null;

alter table public.caja_sesion
  alter column dia_trabajo set default public.dia_trabajo(now()),
  alter column dia_trabajo set not null;

create or replace function public.asignar_caja_a_venta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja public.caja_sesion;
begin
  if not public.local_activo(new.restaurante_id) then
    raise exception 'SUSCRIPCION_INACTIVA: la suscripción de este local no está activa'
      using errcode = 'P0001';
  end if;

  if new.caja_sesion_id is null then
    select * into v_caja
    from public.caja_sesion
    where restaurante_id = new.restaurante_id and estado = 'abierta';
  else
    select * into v_caja
    from public.caja_sesion
    where id = new.caja_sesion_id and restaurante_id = new.restaurante_id and estado = 'abierta';
  end if;

  if v_caja.id is null then
    raise exception 'CAJA_CERRADA: abre la caja de este local antes de vender'
      using errcode = 'P0001';
  end if;

  if v_caja.dia_trabajo < public.dia_trabajo(now()) then
    raise exception 'CAJA_VENCIDA: la caja abierta es de un día anterior (%). Ciérrala contando el efectivo y abre la de hoy',
      to_char(v_caja.abierta_en at time zone 'America/Bogota', 'DD/MM/YYYY HH12:MI am')
      using errcode = 'P0001';
  end if;

  new.caja_sesion_id := v_caja.id;
  return new;
end;
$$;

revoke all on function public.asignar_caja_a_venta() from public, anon, authenticated;
