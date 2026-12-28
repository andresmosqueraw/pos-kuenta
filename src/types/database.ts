export type Mesa = {
  id: number;
  restaurante_id: number;
  numero_mesa: number;
  capacidad: number | null;
  /** Zona del local (salón, terraza…); null si no tiene */
  zona?: string | null;
  /** Nombre propio del puesto («Para llevar 1», «Caja 1»); null = «Mesa N» */
  nombre?: string | null;
  estado: string;
  creado_en: string;
};

export type Domicilio = {
  id: number;
  cliente_id: number;
  direccion: string;
  ciudad: string | null;
  referencia: string | null;
  creado_en: string;
};

export type Cliente = {
  id: number;
  nombre: string;
  email: string | null;
  telefono: string | null;
  creado_en: string;
};

export type Restaurante = {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  logo_url?: string | null;
  /** Logo horizontal con el nombre completo (encabezado) */
  logo_nombre_url?: string | null;
  impuesto_codigo?: '01' | '04' | null;
  impuesto_tarifa?: number | string | null;
  creado_en: string;
};

export type Categoria = {
  id: number;
  nombre: string;
  descripcion: string | null;
  orden: number;
};

export type TipoPedido = {
  id: number;
  mesa_id: number | null;
  domicilio_id: number | null;
};

export type Carrito = {
  id: number;
  restaurante_id: number;
  tipo_pedido_id: number;
  cliente_id: number | null;
  estado: string;
  creado_en: string;
};

export type CarritoProducto = {
  id: number;
  carrito_id: number;
  producto_restaurante_id: number;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
};

export type Producto = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  creado_en: string;
};

export type ProductoRestaurante = {
  id: number;
  restaurante_id: number;
  producto_id: number;
  disponible: boolean;
};

export type TipoPedidoEnum = 'MESA' | 'DOMICILIO';

export type Venta = {
  id: number;
  carrito_id: number;
  restaurante_id: number;
  total: number;
  dinero_recibido: number;
  cambio_dado: number;
  tipo_de_pedido: TipoPedidoEnum;
  metodo_pago: string | null;
  fecha: string;
};

export type Usuario = {
  id: number;
  nombre: string;
  email: string;
  password_hash: string;
  rol: string;
  activo: boolean;
  creado_en: string;
};

export type UsuarioRestaurante = {
  usuario_id: number;
  restaurante_id: number;
  rol_local: string | null;
  activo: boolean;
};

export type RolLocal = 'admin' | 'cajero';

export type RestauranteConRol = Restaurante & {
  rol: RolLocal;
};

export type CajaSesion = {
  id: number;
  restaurante_id: number;
  estado: 'abierta' | 'cerrada';
  abierta_por: string;
  abierta_por_email: string | null;
  abierta_en: string;
  /** Día de trabajo (YYYY-MM-DD, corte a las 5 a. m.) al que pertenece la caja. */
  dia_trabajo: string;
  monto_inicial: number;
  notas_apertura: string | null;
  cerrada_por: string | null;
  cerrada_por_email: string | null;
  cerrada_en: string | null;
  num_ventas: number | null;
  total_ventas: number | null;
  total_efectivo: number | null;
  totales_por_metodo: Record<string, number> | null;
  efectivo_esperado: number | null;
  efectivo_contado: number | null;
  diferencia: number | null;
  notas_cierre: string | null;
};

export type ResumenCaja = {
  num_ventas: number;
  total_ventas: number;
  total_efectivo: number;
  totales_por_metodo: Record<string, number>;
  efectivo_esperado: number;
};

export type EstadoSuscripcion = 'prueba' | 'pendiente' | 'activa' | 'pausada' | 'cancelada';

export type Suscripcion = {
  restaurante_id: number;
  user_id: string;
  estado: EstadoSuscripcion;
  precio: number;
  prueba_hasta: string | null;
  vigente_hasta: string | null;
  mp_preapproval_id: string | null;
  mp_estado: string | null;
  creado_en: string;
  actualizado_en: string;
};
