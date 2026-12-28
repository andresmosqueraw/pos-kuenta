-- Clientes de Maidensoft con documento (los demás contactos de allá son proveedores y conceptos de gasto sin cédula ni NIT)
insert into public.cliente_factura (restaurante_id, documento, numero, nombre, correo, direccion, telefono) values
  (3, '31', '31526691', 'Gladys Grijalba', 'gladisgrijalbavalencia@gmail.com', 'Calle 52 # 12D-05', '3025481298'),
  (3, '13', '66770584', 'Luz Delia Bedoya Arias', 'asesoriascontable1@hotmail.com', null, '3105755403')
on conflict (restaurante_id, documento, numero) do nothing;
