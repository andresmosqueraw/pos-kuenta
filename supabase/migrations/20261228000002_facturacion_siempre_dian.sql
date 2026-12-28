-- Todos los locales facturan directo con la DIAN. Factus queda en el código como
-- respaldo, pero no se elige desde la app: solo se activa cambiando aquí el
-- proveedor de un local (update facturacion_local set proveedor = 'factus' ...).
alter table public.facturacion_local alter column proveedor set default 'dian';
update public.facturacion_local set proveedor = 'dian' where proveedor <> 'dian';
