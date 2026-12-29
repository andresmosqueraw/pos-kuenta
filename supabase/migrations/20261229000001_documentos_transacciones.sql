-- =====================================================================
-- Documentos del local (RUT, Cámara de Comercio, cédula, certificado…) y
-- transacciones de sus cuentas bancarias (Nequi y otras). Solo el
-- administrador del local los ve: son datos tributarios y bancarios.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Documentos
-- ---------------------------------------------------------------------
create table if not exists public.documento_local (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  tipo text not null check (tipo in ('rut', 'camara_comercio', 'cedula', 'certificado_firma', 'resolucion_dian', 'contrato', 'otro')),
  nombre text not null,
  ruta text not null unique, -- en Storage: documentos-local/<restaurante_id>/<archivo>
  mime text,
  tamano integer,
  vence date,
  notas text,
  subido_por uuid default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now()
);
create index if not exists documento_local_restaurante on public.documento_local (restaurante_id, tipo, creado_en desc);

alter table public.documento_local enable row level security;
drop policy if exists "admin ve documentos" on public.documento_local;
create policy "admin ve documentos" on public.documento_local
  for select to authenticated using (public.es_admin_restaurante(restaurante_id));
drop policy if exists "admin sube documentos" on public.documento_local;
create policy "admin sube documentos" on public.documento_local
  for insert to authenticated
  with check (public.es_admin_restaurante(restaurante_id) and ruta like restaurante_id::text || '/%');
drop policy if exists "admin edita documentos" on public.documento_local;
create policy "admin edita documentos" on public.documento_local
  for update to authenticated using (public.es_admin_restaurante(restaurante_id)) with check (public.es_admin_restaurante(restaurante_id));
drop policy if exists "admin borra documentos" on public.documento_local;
create policy "admin borra documentos" on public.documento_local
  for delete to authenticated using (public.es_admin_restaurante(restaurante_id));

insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos-local', 'documentos-local', false, 20971520) -- 20 MB por archivo
on conflict (id) do nothing;

-- El primer nivel de la ruta es el id del local
create or replace function public.admin_de_ruta(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when split_part(p_ruta, '/', 1) ~ '^\d{1,9}$' then public.es_admin_restaurante(split_part(p_ruta, '/', 1)::bigint)
    else false
  end;
$$;
revoke all on function public.admin_de_ruta(text) from public, anon;
grant execute on function public.admin_de_ruta(text) to authenticated;

drop policy if exists "admin lee documentos del local" on storage.objects;
create policy "admin lee documentos del local" on storage.objects
  for select to authenticated using (bucket_id = 'documentos-local' and public.admin_de_ruta(name));
drop policy if exists "admin sube documentos del local" on storage.objects;
create policy "admin sube documentos del local" on storage.objects
  for insert to authenticated with check (bucket_id = 'documentos-local' and public.admin_de_ruta(name));
drop policy if exists "admin borra documentos del local" on storage.objects;
create policy "admin borra documentos del local" on storage.objects
  for delete to authenticated using (bucket_id = 'documentos-local' and public.admin_de_ruta(name));

-- ---------------------------------------------------------------------
-- 2. Cuentas bancarias y sus transacciones
-- ---------------------------------------------------------------------
create table if not exists public.cuenta_bancaria (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  entidad text not null check (entidad in ('nequi', 'daviplata', 'bancolombia', 'davivienda', 'otro')),
  numero text not null,
  titular text,
  activa boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (restaurante_id, entidad, numero)
);

alter table public.cuenta_bancaria enable row level security;
drop policy if exists "admin maneja cuentas" on public.cuenta_bancaria;
create policy "admin maneja cuentas" on public.cuenta_bancaria
  for all to authenticated
  using (public.es_admin_restaurante(restaurante_id))
  with check (public.es_admin_restaurante(restaurante_id));

create table if not exists public.transaccion_bancaria (
  id bigint generated always as identity primary key,
  cuenta_id bigint not null references public.cuenta_bancaria (id) on delete cascade,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  fecha date not null,
  hora time,
  descripcion text not null,
  contraparte text,
  valor numeric(14, 2) not null, -- positivo entra, negativo sale
  saldo numeric(14, 2),
  referencia text,
  origen text not null default 'manual' check (origen in ('extracto', 'manual')),
  -- Evita repetir un movimiento al importar dos veces el mismo extracto
  huella text not null,
  creado_en timestamptz not null default now(),
  unique (cuenta_id, huella)
);
create index if not exists transaccion_bancaria_fecha on public.transaccion_bancaria (restaurante_id, fecha desc);

alter table public.transaccion_bancaria enable row level security;
drop policy if exists "admin maneja transacciones" on public.transaccion_bancaria;
create policy "admin maneja transacciones" on public.transaccion_bancaria
  for all to authenticated
  using (public.es_admin_restaurante(restaurante_id))
  with check (
    public.es_admin_restaurante(restaurante_id)
    and exists (select 1 from public.cuenta_bancaria c where c.id = cuenta_id and c.restaurante_id = transaccion_bancaria.restaurante_id)
  );

-- Cuadre por día: lo cobrado por Nequi en Kuenta contra lo que entró a las cuentas Nequi
create or replace function public.cuadre_nequi(p_restaurante_id bigint, p_desde date, p_hasta date)
returns table (dia date, ventas_nequi numeric, num_ventas integer, ingresos_nequi numeric, num_ingresos integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_admin(p_restaurante_id);
  return query
  with v as (
    select public.dia_trabajo(ve.fecha at time zone 'UTC') as d, sum(ve.total) as total, count(*)::int as n
    from public.venta ve
    where ve.restaurante_id = p_restaurante_id
      and ve.anulada_en is null
      and lower(ve.metodo_pago) = 'nequi'
      and ve.fecha >= ((p_desde + time '05:00') at time zone 'America/Bogota') at time zone 'UTC'
      and ve.fecha < ((p_hasta + 1 + time '05:00') at time zone 'America/Bogota') at time zone 'UTC'
    group by 1
  ),
  t as (
    select tb.fecha as d, sum(tb.valor) as total, count(*)::int as n
    from public.transaccion_bancaria tb
    join public.cuenta_bancaria c on c.id = tb.cuenta_id and c.entidad = 'nequi'
    where tb.restaurante_id = p_restaurante_id and tb.valor > 0 and tb.fecha between p_desde and p_hasta
    group by 1
  )
  select coalesce(v.d, t.d), coalesce(v.total, 0), coalesce(v.n, 0), coalesce(t.total, 0), coalesce(t.n, 0)
  from v full join t on t.d = v.d
  order by 1 desc;
end;
$$;
revoke all on function public.cuadre_nequi(bigint, date, date) from public, anon;
grant execute on function public.cuadre_nequi(bigint, date, date) to authenticated;

-- Cuentas Nequi de los locales
insert into public.cuenta_bancaria (restaurante_id, entidad, numero)
select r.id, 'nequi', c.numero
from (values ('Ana Gourmet', '3118292834'), ('Anita Gourmet', '3144612077')) as c (local, numero)
join public.restaurante r on r.nombre = c.local
on conflict (restaurante_id, entidad, numero) do nothing;
