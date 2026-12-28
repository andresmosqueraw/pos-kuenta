-- Nómina: empleados del local y sus pagos. Cada pago es un gasto (origen 'nomina'),
-- así cuenta en Gastos y en Reportes sin sumarse dos veces.
create table if not exists public.empleado (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 120),
  documento text,
  cargo text,
  telefono text,
  pago numeric check (pago is null or pago >= 0),
  frecuencia text not null default 'quincena' check (frecuencia in ('dia', 'semana', 'quincena', 'mes')),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index if not exists empleado_nombre_unico on public.empleado (restaurante_id, lower(trim(nombre)));

alter table public.empleado enable row level security;
drop policy if exists "empleados: solo admin del local" on public.empleado;
create policy "empleados: solo admin del local" on public.empleado
  for all to authenticated
  using (public.es_admin_restaurante(restaurante_id))
  with check (public.es_admin_restaurante(restaurante_id));

alter table public.gasto
  add column if not exists empleado_id bigint references public.empleado (id) on delete set null;
alter table public.gasto drop constraint if exists gasto_origen_check;
alter table public.gasto add constraint gasto_origen_check
  check (origen = any (array['manual', 'libreta', 'factura', 'nomina']));
create index if not exists gasto_empleado on public.gasto (empleado_id) where empleado_id is not null;
