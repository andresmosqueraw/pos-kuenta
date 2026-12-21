-- =====================================================================
-- Foto de cada producto, por local
--
-- Las fotos se suben al bucket público "productos" dentro de la carpeta
-- del local: productos/<restaurante_id>/<archivo>. Solo los administradores
-- del local pueden subir. Sin foto propia, el POS usa la imagen por nombre.
-- =====================================================================

alter table public.producto_restaurante
  add column if not exists imagen_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Carpeta de un objeto del bucket → id del local (null si no es un número)
create or replace function public.local_de_foto(p_nombre text)
returns bigint
language sql
immutable
set search_path = public
as $$
  select case when split_part(p_nombre, '/', 1) ~ '^[0-9]{1,18}$'
              then split_part(p_nombre, '/', 1)::bigint end;
$$;

drop policy if exists "admins suben fotos de productos" on storage.objects;
create policy "admins suben fotos de productos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'productos' and public.es_admin_restaurante(public.local_de_foto(name)));

drop policy if exists "admins ven fotos de productos" on storage.objects;
create policy "admins ven fotos de productos" on storage.objects
  for select to authenticated
  using (bucket_id = 'productos' and public.es_admin_restaurante(public.local_de_foto(name)));

drop policy if exists "admins borran fotos de productos" on storage.objects;
create policy "admins borran fotos de productos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'productos' and public.es_admin_restaurante(public.local_de_foto(name)));

-- Guardar (o quitar con null) la foto de un producto en un local
create or replace function public.cambiar_imagen_producto(
  p_restaurante_id bigint,
  p_producto_id bigint,
  p_imagen_url text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exigir_admin(p_restaurante_id);

  if p_imagen_url is not null
     and position(('/storage/v1/object/public/productos/' || p_restaurante_id || '/') in p_imagen_url) = 0 then
    raise exception 'DATO_INVALIDO: la foto no es de este local';
  end if;

  update public.producto_restaurante
  set imagen_url = p_imagen_url
  where restaurante_id = p_restaurante_id and producto_id = p_producto_id and not eliminado;

  if not found then
    raise exception 'DATO_INVALIDO: el producto no es de este local';
  end if;
end;
$$;

revoke all on function public.cambiar_imagen_producto(bigint, bigint, text) from public, anon;
grant execute on function public.cambiar_imagen_producto(bigint, bigint, text) to authenticated;
