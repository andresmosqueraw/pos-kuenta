-- =====================================================================
-- 4) Corte: quitar el acceso sin sesión y exigir caja abierta para vender
-- Ejecutar SOLO cuando:
--   a) el código con Supabase Auth ya esté desplegado en producción,
--   b) las cuentas existan en Authentication → Users, y
--   c) tengan locales asignados en public.acceso_restaurante.
-- Después de esto, la clave pública sola ya no sirve para leer ni escribir datos.
-- =====================================================================

do $$
declare
  pol record;
begin
  for pol in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and 'anon' = any (roles)
  loop
    execute format('drop policy %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Desde ahora, toda venta necesita una caja abierta en su local
-- ---------------------------------------------------------------------
create or replace function public.asignar_caja_a_venta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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

drop trigger if exists venta_asignar_caja on public.venta;
create trigger venta_asignar_caja
  before insert on public.venta
  for each row execute function public.asignar_caja_a_venta();


-- La función del trigger no debe poder llamarse por /rpc
revoke all on function public.asignar_caja_a_venta() from public, anon, authenticated;
