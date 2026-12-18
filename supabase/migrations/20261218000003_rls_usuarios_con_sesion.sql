-- =====================================================================
-- 3) RLS para usuarios con sesión (no rompe nada: solo agrega políticas)
--
-- En cada tabla de public (salvo acceso_restaurante y caja_sesion, que ya
-- tienen las suyas) agrega una política para el rol "authenticated":
--   * restaurante                 → solo los locales a los que tienes acceso.
--   * tablas con restaurante_id   → solo filas de tus locales.
--   * el resto (producto, cliente, carrito_producto, …) → cualquier usuario con sesión.
-- Las políticas viejas para "anon" siguen hasta la migración 4.
-- =====================================================================

do $$
declare
  t record;
  pol record;
  v_tiene_restaurante boolean;
begin
  for t in
    select c.relname as tabla
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname not in ('acceso_restaurante', 'caja_sesion')
  loop
    execute format('alter table public.%I enable row level security', t.tabla);

    for pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t.tabla
        and policyname in ('mis locales', 'filas de mis locales', 'usuarios con sesion')
    loop
      execute format('drop policy %I on public.%I', pol.policyname, t.tabla);
    end loop;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t.tabla and column_name = 'restaurante_id'
    ) into v_tiene_restaurante;

    if t.tabla = 'restaurante' then
      execute 'create policy "mis locales" on public.restaurante for all to authenticated '
        || 'using (public.tiene_acceso_restaurante(id)) with check (public.tiene_acceso_restaurante(id))';
    elsif v_tiene_restaurante then
      execute format(
        'create policy "filas de mis locales" on public.%I for all to authenticated '
        || 'using (public.tiene_acceso_restaurante(restaurante_id)) '
        || 'with check (public.tiene_acceso_restaurante(restaurante_id))',
        t.tabla
      );
    else
      execute format(
        'create policy "usuarios con sesion" on public.%I for all to authenticated '
        || 'using (true) with check (true)',
        t.tabla
      );
    end if;
  end loop;
end $$;

-- Para revisar el resultado:
--   select tablename, policyname, roles, cmd from pg_policies where schemaname = 'public' order by 1;
