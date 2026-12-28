-- Editar un puesto (nombre, zona y capacidad) de una vez, desde la pestaña Punto de venta
create or replace function public.editar_mesa(p_mesa_id bigint, p_nombre text, p_zona text, p_capacidad integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurante bigint;
begin
  select restaurante_id into v_restaurante from public.mesa where id = p_mesa_id;
  if v_restaurante is null then
    raise exception 'SIN_ACCESO: mesa no encontrada' using errcode = '42501';
  end if;
  perform public.exigir_admin(v_restaurante);
  if length(trim(coalesce(p_nombre, ''))) > 40 or length(trim(coalesce(p_zona, ''))) > 40 then
    raise exception 'DATO_INVALIDO: el nombre es muy largo';
  end if;
  if p_capacidad is not null and (p_capacidad < 1 or p_capacidad > 50) then
    raise exception 'DATO_INVALIDO: la capacidad debe ser de 1 a 50 personas';
  end if;
  update public.mesa
  set nombre = nullif(trim(p_nombre), ''),
      zona = nullif(trim(p_zona), ''),
      capacidad = p_capacidad
  where id = p_mesa_id;
end;
$$;
revoke all on function public.editar_mesa(bigint, text, text, integer) from public, anon;
grant execute on function public.editar_mesa(bigint, text, text, integer) to authenticated;
