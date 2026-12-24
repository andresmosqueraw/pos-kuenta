-- =====================================================================
-- Factura electrónica (DIAN, a través de Factus). Es opcional por venta:
-- se emite solo cuando alguien toca "Factura electrónica" en el recibo o en Ventas.
-- =====================================================================

-- Impuesto que va incluido en los precios del local (lo dice el RUT del local)
--   '04' = INC impoconsumo (restaurantes, 8 %) · '01' = IVA · null = sin impuesto
alter table public.restaurante
  add column if not exists impuesto_codigo text check (impuesto_codigo in ('01', '04')),
  add column if not exists impuesto_tarifa numeric(5, 2) not null default 0,
  add column if not exists municipio_codigo text not null default '11001'; -- Bogotá

update public.restaurante set impuesto_codigo = '04', impuesto_tarifa = 8
where nombre in ('Ana Gourmet', 'Anita Gourmet', 'Rica Arepa') and impuesto_codigo is null;
update public.restaurante set impuesto_codigo = '01', impuesto_tarifa = 19
where nombre = 'Boutique Delia Suárez' and impuesto_codigo is null;

create table if not exists public.factura_electronica (
  id bigint generated always as identity primary key,
  venta_id integer not null references public.venta (id) on delete cascade,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  estado text not null check (estado in ('emitida', 'error')),
  numero text,
  cufe text,
  url_publica text,
  qr text,
  cliente jsonb not null,
  total numeric(14, 2),
  error text,
  creada_por uuid default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now()
);

-- Una sola factura emitida por venta
create unique index if not exists factura_electronica_una_por_venta
  on public.factura_electronica (venta_id) where estado = 'emitida';
create index if not exists factura_electronica_restaurante on public.factura_electronica (restaurante_id, creado_en desc);

alter table public.factura_electronica enable row level security;

drop policy if exists "ver facturas de mis locales" on public.factura_electronica;
create policy "ver facturas de mis locales" on public.factura_electronica
  for select to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id));

drop policy if exists "registrar facturas de mis locales" on public.factura_electronica;
create policy "registrar facturas de mis locales" on public.factura_electronica
  for insert to authenticated
  with check (
    public.tiene_acceso_restaurante(restaurante_id)
    and exists (select 1 from public.venta v where v.id = venta_id and v.restaurante_id = factura_electronica.restaurante_id)
  );

-- El administrador elige el impuesto del local
create or replace function public.actualizar_impuesto_local(
  p_restaurante_id bigint,
  p_codigo text,
  p_tarifa numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exigir_admin(p_restaurante_id);
  if p_codigo is not null and p_codigo not in ('01', '04') then
    raise exception 'DATO_INVALIDO: impuesto no válido';
  end if;
  if p_tarifa is null or p_tarifa < 0 or p_tarifa > 30 then
    raise exception 'DATO_INVALIDO: tarifa no válida';
  end if;
  update public.restaurante
  set impuesto_codigo = p_codigo,
      impuesto_tarifa = case when p_codigo is null then 0 else p_tarifa end
  where id = p_restaurante_id;
end;
$$;

revoke all on function public.actualizar_impuesto_local(bigint, text, numeric) from public, anon;
grant execute on function public.actualizar_impuesto_local(bigint, text, numeric) to authenticated;
