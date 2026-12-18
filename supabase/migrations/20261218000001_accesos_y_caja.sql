-- =====================================================================
-- 1) Accesos por local + apertura y cierre de caja
-- Ejecutar en Supabase → SQL Editor. Se puede correr más de una vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Piqueteadero como tercer local
-- ---------------------------------------------------------------------
insert into public.restaurante (nombre)
select 'Piqueteadero'
where not exists (select 1 from public.restaurante where nombre = 'Piqueteadero');

-- 10 mesas para el piqueteadero (ajusta el número si tiene otras)
insert into public.mesa (restaurante_id, numero_mesa, capacidad, estado)
select r.id, n, 4, 'disponible'
from public.restaurante r
cross join generate_series(1, 10) as n
where r.nombre = 'Piqueteadero'
  and not exists (
    select 1 from public.mesa m where m.restaurante_id = r.id and m.numero_mesa = n
  );

-- ---------------------------------------------------------------------
-- Qué usuario (Supabase Auth) puede entrar a qué local
-- ---------------------------------------------------------------------
create table if not exists public.acceso_restaurante (
  user_id uuid not null references auth.users (id) on delete cascade,
  restaurante_id bigint not null references public.restaurante (id) on delete cascade,
  rol text not null default 'cajero' check (rol in ('admin', 'cajero')),
  creado_en timestamptz not null default now(),
  primary key (user_id, restaurante_id)
);

alter table public.acceso_restaurante enable row level security;

drop policy if exists "ver mis accesos" on public.acceso_restaurante;
create policy "ver mis accesos" on public.acceso_restaurante
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.tiene_acceso_restaurante(p_restaurante_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.acceso_restaurante
    where user_id = auth.uid() and restaurante_id = p_restaurante_id
  );
$$;

-- ---------------------------------------------------------------------
-- Sesiones de caja (un turno: apertura → cierre)
-- ---------------------------------------------------------------------
create table if not exists public.caja_sesion (
  id bigint generated always as identity primary key,
  restaurante_id bigint not null references public.restaurante (id),
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada')),

  abierta_por uuid not null references auth.users (id),
  abierta_por_email text,
  abierta_en timestamptz not null default now(),
  monto_inicial numeric(12, 2) not null check (monto_inicial >= 0),
  notas_apertura text,

  cerrada_por uuid references auth.users (id),
  cerrada_por_email text,
  cerrada_en timestamptz,
  num_ventas integer,
  total_ventas numeric(12, 2),
  total_efectivo numeric(12, 2),
  totales_por_metodo jsonb,
  efectivo_esperado numeric(12, 2),
  efectivo_contado numeric(12, 2),
  diferencia numeric(12, 2),
  notas_cierre text
);

-- Solo una caja abierta por local
create unique index if not exists caja_sesion_una_abierta
  on public.caja_sesion (restaurante_id) where estado = 'abierta';

create index if not exists caja_sesion_restaurante_fecha
  on public.caja_sesion (restaurante_id, abierta_en desc);

alter table public.caja_sesion enable row level security;

drop policy if exists "ver cajas de mis locales" on public.caja_sesion;
create policy "ver cajas de mis locales" on public.caja_sesion
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));
-- Insertar y actualizar solo a través de abrir_caja() / cerrar_caja().

-- Cada venta queda asociada a la caja abierta de su local
alter table public.venta
  add column if not exists caja_sesion_id bigint references public.caja_sesion (id);

create index if not exists venta_caja_sesion on public.venta (caja_sesion_id);

-- El trigger que exige caja abierta para vender está en la migración 3 (se activa junto con el deploy).

-- ---------------------------------------------------------------------
-- Abrir caja
-- ---------------------------------------------------------------------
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
-- Resumen de una caja (sirve para la caja abierta y para el cierre)
-- ---------------------------------------------------------------------
create or replace function public.resumen_caja(p_caja_id bigint)
returns table (
  num_ventas integer,
  total_ventas numeric,
  total_efectivo numeric,
  totales_por_metodo jsonb,
  efectivo_esperado numeric
)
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
    where caja_sesion_id = p_caja_id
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

-- ---------------------------------------------------------------------
-- Cerrar caja
-- ---------------------------------------------------------------------
create or replace function public.cerrar_caja(
  p_caja_id bigint,
  p_efectivo_contado numeric,
  p_notas text default null
)
returns public.caja_sesion
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja public.caja_sesion;
  r record;
begin
  select * into v_caja from public.caja_sesion where id = p_caja_id for update;

  if v_caja.id is null or auth.uid() is null or not public.tiene_acceso_restaurante(v_caja.restaurante_id) then
    raise exception 'SIN_ACCESO: caja no encontrada' using errcode = '42501';
  end if;

  if v_caja.estado <> 'abierta' then
    raise exception 'CAJA_YA_CERRADA: esta caja ya se cerró';
  end if;

  if p_efectivo_contado is null or p_efectivo_contado < 0 then
    raise exception 'MONTO_INVALIDO: el efectivo contado debe ser 0 o más';
  end if;

  select * into r from public.resumen_caja(p_caja_id);

  update public.caja_sesion set
    estado = 'cerrada',
    cerrada_por = auth.uid(),
    cerrada_por_email = auth.jwt() ->> 'email',
    cerrada_en = now(),
    num_ventas = r.num_ventas,
    total_ventas = r.total_ventas,
    total_efectivo = r.total_efectivo,
    totales_por_metodo = r.totales_por_metodo,
    efectivo_esperado = r.efectivo_esperado,
    efectivo_contado = p_efectivo_contado,
    diferencia = p_efectivo_contado - r.efectivo_esperado,
    notas_cierre = nullif(trim(p_notas), '')
  where id = p_caja_id
  returning * into v_caja;

  return v_caja;
end;
$$;

revoke all on function public.abrir_caja(bigint, numeric, text) from public, anon;
revoke all on function public.cerrar_caja(bigint, numeric, text) from public, anon;
revoke all on function public.resumen_caja(bigint) from public, anon;
revoke all on function public.tiene_acceso_restaurante(bigint) from public, anon;
grant execute on function public.abrir_caja(bigint, numeric, text) to authenticated;
grant execute on function public.cerrar_caja(bigint, numeric, text) to authenticated;
grant execute on function public.resumen_caja(bigint) to authenticated;
grant execute on function public.tiene_acceso_restaurante(bigint) to authenticated;

-- =====================================================================
-- DAR ACCESO A UN USUARIO (el usuario debe existir en Authentication → Users)
-- Cambia el email y los locales, y ejecuta. Ejemplos:
--
-- Personal de Ana Gourmet y Anita Gourmet:
--   insert into public.acceso_restaurante (user_id, restaurante_id, rol)
--   select u.id, r.id, 'cajero' from auth.users u, public.restaurante r
--   where u.email = 'cajero@ejemplo.com' and r.nombre in ('Ana Gourmet', 'Anita Gourmet')
--   on conflict do nothing;
--
-- Personal del piqueteadero:
--   insert into public.acceso_restaurante (user_id, restaurante_id, rol)
--   select u.id, r.id, 'cajero' from auth.users u, public.restaurante r
--   where u.email = 'piqueteo@ejemplo.com' and r.nombre = 'Piqueteadero'
--   on conflict do nothing;
--
-- Dueño (los tres locales):
--   insert into public.acceso_restaurante (user_id, restaurante_id, rol)
--   select u.id, r.id, 'admin' from auth.users u, public.restaurante r
--   where u.email = 'dueno@ejemplo.com'
--   on conflict do nothing;
--
-- Quitar acceso:
--   delete from public.acceso_restaurante a using auth.users u
--   where a.user_id = u.id and u.email = 'cajero@ejemplo.com';
-- =====================================================================
