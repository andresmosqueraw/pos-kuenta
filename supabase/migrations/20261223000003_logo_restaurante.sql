-- Logo cuadrado de cada local (se muestra en el selector de local y en el encabezado)
alter table public.restaurante add column if not exists logo_url text;
comment on column public.restaurante.logo_url is 'Ruta o URL del logo cuadrado del local (se muestra en el selector y el encabezado)';
update public.restaurante set logo_url = '/logos/local-1.webp' where nombre = 'Ana Gourmet' and logo_url is null;
update public.restaurante set logo_url = '/logos/local-2.webp' where nombre = 'Anita Gourmet' and logo_url is null;
update public.restaurante set logo_url = '/logos/local-3.webp' where nombre = 'Rica Arepa' and logo_url is null;
