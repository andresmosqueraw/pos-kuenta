-- Logos de la Boutique Delia Suárez (selector y encabezado)
update public.restaurante set logo_url = '/logos/local-4.webp' where id = 4 and logo_url is null;
update public.restaurante set logo_nombre_url = '/logos/local-4-nombre.webp' where id = 4 and logo_nombre_url is null;
