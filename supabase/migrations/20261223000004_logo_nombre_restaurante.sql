-- Logo horizontal con el nombre completo (encabezado) y logos cuadrados de Ana y Anita Gourmet en vino tinto
alter table public.restaurante add column if not exists logo_nombre_url text;
comment on column public.restaurante.logo_nombre_url is 'Logo horizontal con el nombre completo del local (se muestra en el encabezado)';
update public.restaurante set logo_nombre_url = '/logos/local-1-nombre.webp' where nombre = 'Ana Gourmet' and logo_nombre_url is null;
update public.restaurante set logo_nombre_url = '/logos/local-2-nombre.webp' where nombre = 'Anita Gourmet' and logo_nombre_url is null;
update public.restaurante set logo_nombre_url = '/logos/local-3-nombre.webp' where nombre = 'Rica Arepa' and logo_nombre_url is null;
update public.restaurante set logo_url = '/logos/local-1-v2.webp' where nombre = 'Ana Gourmet';
update public.restaurante set logo_url = '/logos/local-2-v2.webp' where nombre = 'Anita Gourmet';
