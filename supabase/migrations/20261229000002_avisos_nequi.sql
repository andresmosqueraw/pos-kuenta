-- =====================================================================
-- Avisos de pago en vivo: el celular que tiene la cuenta Nequi reenvía cada
-- notificación de "te llegó plata" a Kuenta (MacroDroid u otra app), y el
-- movimiento aparece de una vez en Transacciones y como aviso en caja.
-- Luego, al importar el extracto, el aviso se cruza con el movimiento oficial.
-- =====================================================================

alter table public.cuenta_bancaria
  add column if not exists aviso_clave_hash text unique, -- sha256 de la clave del celular; la clave no se guarda
  add column if not exists aviso_conectado_en timestamptz,
  add column if not exists ultimo_aviso_en timestamptz;

alter table public.transaccion_bancaria
  add column if not exists texto_aviso text;
alter table public.transaccion_bancaria drop constraint if exists transaccion_bancaria_origen_check;
alter table public.transaccion_bancaria
  add constraint transaccion_bancaria_origen_check check (origen in ('extracto', 'manual', 'aviso'));

-- El personal del local (no solo el admin) ve los ingresos de hoy y ayer,
-- para confirmar en caja que el cliente sí pagó.
drop policy if exists "personal ve ingresos recientes" on public.transaccion_bancaria;
create policy "personal ve ingresos recientes" on public.transaccion_bancaria
  for select to authenticated
  using (
    valor > 0
    and fecha >= (now() at time zone 'America/Bogota')::date - 1
    and public.tiene_acceso_restaurante(restaurante_id)
  );

-- Llega desde la ruta pública /api/transacciones/aviso: la clave identifica la cuenta.
create or replace function public.registrar_aviso_pago(
  p_clave text,
  p_texto text,
  p_valor numeric,
  p_contraparte text
)
returns table (estado text, transaccion_id bigint)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_cuenta public.cuenta_bancaria%rowtype;
  v_ahora timestamp := now() at time zone 'America/Bogota';
  v_id bigint;
begin
  if p_clave is null or length(p_clave) < 32 then
    return query select 'clave_invalida'::text, null::bigint;
    return;
  end if;
  select * into v_cuenta from public.cuenta_bancaria
  where aviso_clave_hash = encode(extensions.digest(p_clave, 'sha256'), 'hex') and activa;
  if not found then
    return query select 'clave_invalida'::text, null::bigint;
    return;
  end if;

  update public.cuenta_bancaria set ultimo_aviso_en = now() where id = v_cuenta.id;

  if p_valor is null or p_valor <= 0 then
    return query select 'ignorado'::text, null::bigint;
    return;
  end if;

  -- La misma notificación puede llegar dos veces (el celular la actualiza)
  select id into v_id from public.transaccion_bancaria
  where cuenta_id = v_cuenta.id and origen = 'aviso' and texto_aviso = left(p_texto, 500)
    and creado_en > now() - interval '3 minutes'
  limit 1;
  if found then
    return query select 'repetido'::text, v_id;
    return;
  end if;

  insert into public.transaccion_bancaria (cuenta_id, restaurante_id, fecha, hora, descripcion, contraparte, valor, origen, huella, texto_aviso)
  values (
    v_cuenta.id, v_cuenta.restaurante_id, v_ahora::date, v_ahora::time(0),
    case when p_contraparte is null then 'Pago recibido' else 'Pago recibido de ' || left(p_contraparte, 120) end,
    left(p_contraparte, 120), round(p_valor, 2), 'aviso',
    'aviso|' || gen_random_uuid()::text, left(p_texto, 500)
  )
  returning id into v_id;
  return query select 'guardado'::text, v_id;
end;
$$;
revoke all on function public.registrar_aviso_pago(text, text, numeric, text) from public;
grant execute on function public.registrar_aviso_pago(text, text, numeric, text) to anon, authenticated;

-- Importa un extracto. Cada ingreso del extracto que coincide con un aviso
-- (misma cuenta, día y valor; hora cercana si ambas la tienen) reemplaza al
-- aviso en vez de duplicarlo. Corre con los permisos del usuario (RLS).
create or replace function public.importar_extracto(p_cuenta_id bigint, p_filas jsonb)
returns table (nuevos integer, cruzados integer, repetidos integer)
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_restaurante integer;
  f jsonb;
  v_aviso bigint;
  v_nuevos integer := 0;
  v_cruzados integer := 0;
  v_repetidos integer := 0;
begin
  select restaurante_id into v_restaurante from public.cuenta_bancaria where id = p_cuenta_id;
  if v_restaurante is null or not public.es_admin_restaurante(v_restaurante) then
    raise exception 'Sin permiso sobre esa cuenta';
  end if;

  for f in select * from jsonb_array_elements(p_filas) loop
    if exists (select 1 from public.transaccion_bancaria where cuenta_id = p_cuenta_id and huella = f->>'huella') then
      v_repetidos := v_repetidos + 1;
      continue;
    end if;

    v_aviso := null;
    if (f->>'valor')::numeric > 0 then
      select t.id into v_aviso
      from public.transaccion_bancaria t
      where t.cuenta_id = p_cuenta_id and t.origen = 'aviso'
        and t.fecha = (f->>'fecha')::date and t.valor = (f->>'valor')::numeric
        and (f->>'hora' is null or t.hora is null
             or abs(extract(epoch from (t.hora - (f->>'hora')::time))) <= 1200)
      order by case when f->>'hora' is null or t.hora is null then 0
                    else abs(extract(epoch from (t.hora - (f->>'hora')::time))) end, t.id
      limit 1;
    end if;

    if v_aviso is not null then
      update public.transaccion_bancaria set
        hora = coalesce((f->>'hora')::time, hora),
        descripcion = f->>'descripcion',
        contraparte = coalesce(f->>'contraparte', contraparte),
        saldo = (f->>'saldo')::numeric,
        referencia = f->>'referencia',
        origen = 'extracto',
        huella = f->>'huella'
      where id = v_aviso;
      v_cruzados := v_cruzados + 1;
    else
      insert into public.transaccion_bancaria (cuenta_id, restaurante_id, fecha, hora, descripcion, contraparte, valor, saldo, referencia, origen, huella)
      values (
        p_cuenta_id, v_restaurante, (f->>'fecha')::date, (f->>'hora')::time, f->>'descripcion', f->>'contraparte',
        (f->>'valor')::numeric, (f->>'saldo')::numeric, f->>'referencia', 'extracto', f->>'huella'
      );
      v_nuevos := v_nuevos + 1;
    end if;
  end loop;
  return query select v_nuevos, v_cruzados, v_repetidos;
end;
$$;
revoke all on function public.importar_extracto(bigint, jsonb) from public, anon;
grant execute on function public.importar_extracto(bigint, jsonb) to authenticated;

-- Aviso en vivo en las pantallas del local
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'transaccion_bancaria') then
    alter publication supabase_realtime add table public.transaccion_bancaria;
  end if;
end;
$$;
