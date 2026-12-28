-- =====================================================================
-- Facturación electrónica directa con la DIAN ("software propio"),
-- con Factus como alternativa. Cada local (NIT) elige su proveedor.
--
--   facturacion_local    configuración visible del local (sin secretos)
--   facturacion_secreto  certificado .p12, su clave y el PIN, cifrados por la app
--                        (AES-256-GCM con FACTURACION_LLAVE); solo el servidor los lee
--   numeracion_dian      rangos autorizados; el consecutivo lo entrega la base de datos
--   documento_dian       bandeja de salida: cada documento firmado y su estado ante la DIAN
-- =====================================================================

create table if not exists public.facturacion_local (
  restaurante_id integer primary key references public.restaurante (id) on delete cascade,
  proveedor text not null default 'factus' check (proveedor in ('factus', 'dian')),
  ambiente text not null default 'pruebas' check (ambiente in ('pruebas', 'produccion')),
  -- Datos del emisor tal como están en el RUT:
  -- { nit, dv, tipoPersona '1'|'2', razonSocial, nombreComercial, responsabilidades[],
  --   tributo '01'|'04'|'ZZ', direccion, municipioCodigo, municipio, departamentoCodigo,
  --   departamento, correo, telefono }
  emisor jsonb not null default '{}'::jsonb,
  software_id text,
  test_set_id text,
  habilitado_en timestamptz,
  certificado_titular text,
  certificado_vence timestamptz,
  actualizado_en timestamptz not null default now()
);

alter table public.facturacion_local enable row level security;

drop policy if exists "ver facturacion de mis locales" on public.facturacion_local;
create policy "ver facturacion de mis locales" on public.facturacion_local
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));
-- Las escrituras las hace el servidor (con la clave secreta) después de exigir_admin.

create table if not exists public.facturacion_secreto (
  restaurante_id integer primary key references public.restaurante (id) on delete cascade,
  certificado text, -- .p12 cifrado (base64)
  certificado_clave text, -- cifrada
  software_pin text, -- cifrado
  actualizado_en timestamptz not null default now()
);

-- Sin políticas: ni anon ni authenticated pueden leerla; solo service_role.
alter table public.facturacion_secreto enable row level security;
revoke all on public.facturacion_secreto from anon, authenticated;

create table if not exists public.numeracion_dian (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  documento text not null check (documento in ('factura', 'nota_credito', 'nota_debito')),
  ambiente text not null check (ambiente in ('pruebas', 'produccion')),
  prefijo text not null default '',
  resolucion text, -- solo facturas
  desde bigint not null,
  hasta bigint not null,
  fecha_desde date,
  fecha_hasta date,
  clave_tecnica text, -- solo facturas (en el portal de la DIAN)
  siguiente bigint not null,
  activa boolean not null default true,
  creado_en timestamptz not null default now(),
  check (desde <= hasta and siguiente >= desde)
);

create unique index if not exists numeracion_dian_una_activa
  on public.numeracion_dian (restaurante_id, documento, ambiente) where activa;

alter table public.numeracion_dian enable row level security;
drop policy if exists "ver numeracion de mis locales" on public.numeracion_dian;
create policy "ver numeracion de mis locales" on public.numeracion_dian
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));

-- Entrega el siguiente número del rango activo, sin huecos ni repetidos aunque
-- varias cajas facturen a la vez (el update bloquea la fila).
create or replace function public.reservar_numero_dian(
  p_restaurante_id integer,
  p_documento text,
  p_ambiente text
)
returns table (numeracion_id bigint, prefijo text, numero bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.numeracion_dian n
  set siguiente = n.siguiente + 1
  where n.restaurante_id = p_restaurante_id
    and n.documento = p_documento
    and n.ambiente = p_ambiente
    and n.activa
    and n.siguiente <= n.hasta
    and (n.fecha_hasta is null or n.fecha_hasta >= (now() at time zone 'America/Bogota')::date)
  returning n.id, n.prefijo, n.siguiente - 1;
  if not found then
    raise exception 'SIN_NUMERACION: el local no tiene numeración vigente para %', p_documento;
  end if;
end;
$$;

revoke all on function public.reservar_numero_dian(integer, text, text) from public, anon, authenticated;
grant execute on function public.reservar_numero_dian(integer, text, text) to service_role;

create table if not exists public.documento_dian (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  tipo text not null check (tipo in ('factura', 'nota_credito', 'nota_debito')),
  ambiente text not null check (ambiente in ('pruebas', 'produccion')),
  numeracion_id bigint references public.numeracion_dian (id),
  numero text not null,
  cufe text not null,
  fecha_emision timestamptz not null,
  total numeric(14, 2) not null,
  cliente_correo text,
  -- pendiente: firmado y guardado, sin respuesta de la DIAN todavía
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'rechazado')),
  set_pruebas boolean not null default false,
  xml_ruta text not null, -- en Storage (bucket documentos-dian)
  respuesta_ruta text, -- ApplicationResponse de la DIAN
  adjunto_ruta text, -- AttachedDocument para el comprador
  track_id text,
  intentos integer not null default 0,
  ultimo_intento timestamptz,
  errores jsonb,
  correo_enviado_en timestamptz,
  creado_en timestamptz not null default now()
);

create unique index if not exists documento_dian_cufe on public.documento_dian (cufe);
create unique index if not exists documento_dian_numero on public.documento_dian (restaurante_id, tipo, ambiente, numero);
create index if not exists documento_dian_pendientes on public.documento_dian (ultimo_intento) where estado = 'pendiente';

alter table public.documento_dian enable row level security;
drop policy if exists "ver documentos dian de mis locales" on public.documento_dian;
create policy "ver documentos dian de mis locales" on public.documento_dian
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));

-- Facturas y notas: el proveedor que las emitió y el estado "pendiente" (enviada, sin respuesta)
alter table public.factura_electronica
  add column if not exists proveedor text not null default 'factus',
  add column if not exists documento_dian_id bigint references public.documento_dian (id);
alter table public.factura_electronica drop constraint if exists factura_electronica_estado_check;
alter table public.factura_electronica add constraint factura_electronica_estado_check
  check (estado in ('emitida', 'pendiente', 'error'));

drop index if exists public.factura_electronica_una_por_venta;
create unique index factura_electronica_una_por_venta
  on public.factura_electronica (venta_id) where estado in ('emitida', 'pendiente');

alter table public.nota_credito
  add column if not exists proveedor text not null default 'factus',
  add column if not exists documento_dian_id bigint references public.documento_dian (id);
alter table public.nota_credito drop constraint if exists nota_credito_estado_check;
alter table public.nota_credito add constraint nota_credito_estado_check
  check (estado in ('emitida', 'pendiente', 'error'));

drop index if exists public.nota_credito_una_por_venta;
create unique index nota_credito_una_por_venta
  on public.nota_credito (venta_id) where estado in ('emitida', 'pendiente');

create index if not exists factura_electronica_documento_dian on public.factura_electronica (documento_dian_id) where documento_dian_id is not null;
create index if not exists nota_credito_documento_dian on public.nota_credito (documento_dian_id) where documento_dian_id is not null;

-- XML firmados y respuestas de la DIAN (privado; se sirven desde el servidor)
insert into storage.buckets (id, name, public)
values ('documentos-dian', 'documentos-dian', false)
on conflict (id) do nothing;

-- Una factura o nota "pendiente" (firmada y con número, esperando a la DIAN)
-- cuenta igual que una emitida: no se vuelve a facturar ni a anular.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.factura_de_venta(bigint)',
    'public.anular_venta(bigint, text)',
    'public.ventas_para_factura_global(bigint, date)',
    'public.ventas_para_contabilidad(bigint, date, date)'
  ] loop
    execute replace(replace(pg_get_functiondef(f::regprocedure),
      $q$f.estado = 'emitida'$q$, $q$f.estado in ('emitida', 'pendiente')$q$),
      $q$n.estado = 'emitida'$q$, $q$n.estado in ('emitida', 'pendiente')$q$);
  end loop;
end;
$$;

drop policy if exists "registrar ventas de facturas globales" on public.factura_global_venta;
create policy "registrar ventas de facturas globales" on public.factura_global_venta
  for insert to authenticated
  with check (exists (
    select 1 from public.factura_electronica f
    join public.venta v on v.id = venta_id and v.restaurante_id = f.restaurante_id
    where f.id = factura_id and f.tipo = 'global' and f.estado in ('emitida', 'pendiente')
      and public.tiene_acceso_restaurante(f.restaurante_id)
  ));
