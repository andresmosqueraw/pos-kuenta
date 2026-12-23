-- Gastos del local: los que se anotan a mano en la libreta diaria y las facturas de proveedores.
-- Se cargan leyendo fotos o PDFs (con IA) o a mano, siempre revisados por el usuario antes de guardar.

create table public.importacion_gastos (
  id bigint generated always as identity primary key,
  restaurante_id bigint not null references public.restaurante(id) on delete cascade,
  tipo text not null check (tipo in ('libreta', 'factura')),
  archivo text not null,
  paginas integer not null default 1,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now()
);

create table public.gasto (
  id bigint generated always as identity primary key,
  restaurante_id bigint not null references public.restaurante(id) on delete cascade,
  dia date not null,
  concepto text not null check (length(trim(concepto)) > 0),
  monto numeric(14, 2) not null check (monto >= 0),
  cantidad numeric(14, 3),
  proveedor text,
  origen text not null default 'manual' check (origen in ('manual', 'libreta', 'factura')),
  importacion_id bigint references public.importacion_gastos(id) on delete set null,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now()
);

create index gasto_restaurante_dia on public.gasto (restaurante_id, dia);
create index gasto_importacion on public.gasto (importacion_id);

-- Totales que la libreta anota al final de cada día (de antes de usar Kuenta) y el personal del turno
create table public.cierre_libreta (
  restaurante_id bigint not null references public.restaurante(id) on delete cascade,
  dia date not null,
  gastos_anotados numeric(14, 2),
  efectivo numeric(14, 2),
  nequi numeric(14, 2),
  qr numeric(14, 2),
  daviplata numeric(14, 2),
  venta_total numeric(14, 2),
  desayunos numeric(14, 2),
  postres numeric(14, 2),
  personal jsonb not null default '[]'::jsonb,
  notas text,
  importacion_id bigint references public.importacion_gastos(id) on delete set null,
  actualizado_en timestamptz not null default now(),
  primary key (restaurante_id, dia)
);

alter table public.importacion_gastos enable row level security;
alter table public.gasto enable row level security;
alter table public.cierre_libreta enable row level security;

create policy "importaciones de mis locales" on public.importacion_gastos
  for all to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

create policy "gastos de mis locales" on public.gasto
  for all to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

create policy "cierres de libreta de mis locales" on public.cierre_libreta
  for all to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

/**
 * Guarda de una vez lo revisado de un documento.
 * p_dias: [{ dia, gastos: [{ concepto, monto, cantidad?, proveedor? }], cierre?: { ... } }]
 * Volver a importar la libreta de un día reemplaza lo que ya había salido de la libreta ese día (no duplica).
 */
create or replace function public.guardar_importacion_gastos(
  p_restaurante_id bigint,
  p_tipo text,
  p_archivo text,
  p_paginas integer,
  p_dias jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_importacion bigint;
  v_dia jsonb;
  v_fecha date;
  v_gasto jsonb;
  v_cierre jsonb;
  v_num integer := 0;
  v_dias integer := 0;
begin
  if not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'sin acceso al local';
  end if;
  if p_tipo not in ('libreta', 'factura') then
    raise exception 'tipo de documento no válido';
  end if;

  insert into importacion_gastos (restaurante_id, tipo, archivo, paginas)
  values (p_restaurante_id, p_tipo, left(coalesce(p_archivo, 'documento'), 200), greatest(coalesce(p_paginas, 1), 1))
  returning id into v_importacion;

  for v_dia in select * from jsonb_array_elements(coalesce(p_dias, '[]'::jsonb)) loop
    v_fecha := (v_dia ->> 'dia')::date;
    v_dias := v_dias + 1;

    if p_tipo = 'libreta' then
      delete from gasto where restaurante_id = p_restaurante_id and dia = v_fecha and origen = 'libreta';
    end if;

    for v_gasto in select * from jsonb_array_elements(coalesce(v_dia -> 'gastos', '[]'::jsonb)) loop
      if length(trim(coalesce(v_gasto ->> 'concepto', ''))) > 0 and (v_gasto ->> 'monto') is not null then
        insert into gasto (restaurante_id, dia, concepto, monto, cantidad, proveedor, origen, importacion_id)
        values (
          p_restaurante_id,
          v_fecha,
          trim(v_gasto ->> 'concepto'),
          (v_gasto ->> 'monto')::numeric,
          nullif(v_gasto ->> 'cantidad', '')::numeric,
          nullif(trim(coalesce(v_gasto ->> 'proveedor', '')), ''),
          p_tipo,
          v_importacion
        );
        v_num := v_num + 1;
      end if;
    end loop;

    v_cierre := v_dia -> 'cierre';
    if p_tipo = 'libreta' and v_cierre is not null and jsonb_typeof(v_cierre) = 'object' then
      insert into cierre_libreta (
        restaurante_id, dia, gastos_anotados, efectivo, nequi, qr, daviplata, venta_total,
        desayunos, postres, personal, notas, importacion_id, actualizado_en
      ) values (
        p_restaurante_id, v_fecha,
        nullif(v_cierre ->> 'gastos_anotados', '')::numeric,
        nullif(v_cierre ->> 'efectivo', '')::numeric,
        nullif(v_cierre ->> 'nequi', '')::numeric,
        nullif(v_cierre ->> 'qr', '')::numeric,
        nullif(v_cierre ->> 'daviplata', '')::numeric,
        nullif(v_cierre ->> 'venta_total', '')::numeric,
        nullif(v_cierre ->> 'desayunos', '')::numeric,
        nullif(v_cierre ->> 'postres', '')::numeric,
        coalesce(v_cierre -> 'personal', '[]'::jsonb),
        nullif(trim(coalesce(v_cierre ->> 'notas', '')), ''),
        v_importacion, now()
      )
      on conflict (restaurante_id, dia) do update set
        gastos_anotados = excluded.gastos_anotados,
        efectivo = excluded.efectivo,
        nequi = excluded.nequi,
        qr = excluded.qr,
        daviplata = excluded.daviplata,
        venta_total = excluded.venta_total,
        desayunos = excluded.desayunos,
        postres = excluded.postres,
        personal = excluded.personal,
        notas = excluded.notas,
        importacion_id = excluded.importacion_id,
        actualizado_en = now();
    end if;
  end loop;

  return jsonb_build_object('importacion_id', v_importacion, 'gastos', v_num, 'dias', v_dias);
end;
$$;

revoke all on function public.guardar_importacion_gastos(bigint, text, text, integer, jsonb) from public, anon;
grant execute on function public.guardar_importacion_gastos(bigint, text, text, integer, jsonb) to authenticated;
