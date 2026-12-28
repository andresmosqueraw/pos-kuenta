-- Proveedores de cada local (a quién se le compra)
create table if not exists public.proveedor (
  id bigint generated always as identity primary key,
  restaurante_id integer not null references public.restaurante (id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 120),
  nit text,
  telefono text,
  correo text,
  direccion text,
  notas text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index if not exists proveedor_nombre_unico on public.proveedor (restaurante_id, lower(trim(nombre)));

alter table public.proveedor enable row level security;
drop policy if exists "proveedores de mis locales" on public.proveedor;
create policy "proveedores de mis locales" on public.proveedor
  for all to authenticated
  using (public.tiene_acceso_restaurante(restaurante_id))
  with check (public.tiene_acceso_restaurante(restaurante_id));

-- Rica Arepa: proveedores que tenía en Maidensoft (duplicados unidos, sin cuentas de gasto ni clientes)
insert into public.proveedor (restaurante_id, nombre, nit, telefono, correo) values
  (3, 'Agropecuaria', null, null, null),
  (3, 'Arios Industrial', null, null, null),
  (3, 'Avidesa de Occidente S.A.', null, null, null),
  (3, 'Cali Ahumados', null, null, null),
  (3, 'Carnes Mercarápido', null, null, null),
  (3, 'Centro Comercial Único', null, null, null),
  (3, 'Coca-Cola', null, null, null),
  (3, 'Comercializadora Floralia', null, null, null),
  (3, 'Cristian León Melo', null, null, null),
  (3, 'D1', null, null, null),
  (3, 'Diascol', null, null, null),
  (3, 'Divian Marcela Rodríguez Grijalba', null, null, null),
  (3, 'Dollarcity', null, null, null),
  (3, 'Edificaciones', null, null, null),
  (3, 'El Gigante', null, null, null),
  (3, 'Fama', null, null, null),
  (3, 'Fiestas y Desechables', null, null, null),
  (3, 'Fumitécnicos', null, null, null),
  (3, 'Gases de Occidente', null, null, null),
  (3, 'Hurtado Pechene', null, null, null),
  (3, 'Immunotec', null, null, null),
  (3, 'Importadores Ninorandia', null, null, null),
  (3, 'Inversiones Sanagro', null, null, null),
  (3, 'Jairo Verduras', null, null, null),
  (3, 'Jerónimo Martínez', null, null, null),
  (3, 'Juan Camulo', null, null, null),
  (3, 'La Costa', null, '+57 318 7354318', 'dislacosta@gmail.com'),
  (3, 'Luz Delia Bedoya Arias', '66770584', '3105755403', 'asesoriascontable1@hotmail.com'),
  (3, 'Luz Marina Quintero', null, null, null),
  (3, 'María Inés Ramírez', null, null, null),
  (3, 'Megafruver', null, null, null),
  (3, 'Megafruver Gedeón', null, null, null),
  (3, 'Megafruver Santa Helena', null, null, null),
  (3, 'Melyma', null, null, null),
  (3, 'Mi Fruta', null, null, null),
  (3, 'NP Pulpas', null, null, null),
  (3, 'Olímpica', null, null, null),
  (3, 'Postobón', null, null, null),
  (3, 'Representaciones Lastra S.A.S.', null, null, null),
  (3, 'Salsamentaria García', null, null, null),
  (3, 'Santa Elena', null, null, null),
  (3, 'Santiago', null, null, null),
  (3, 'Seleccionadora de Papas', null, null, null),
  (3, 'Tiendas Ara', null, null, null),
  (3, 'Tito Duque', null, null, null)
on conflict do nothing;
