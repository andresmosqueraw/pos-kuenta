-- Guarda el último texto que envió el celular, para revisar que Kuenta lee bien la notificación de Nequi.
alter table public.cuenta_bancaria add column if not exists ultimo_aviso_texto text;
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

  update public.cuenta_bancaria set ultimo_aviso_en = now(), ultimo_aviso_texto = left(p_texto, 300) where id = v_cuenta.id;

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

