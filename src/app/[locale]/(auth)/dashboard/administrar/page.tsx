import type { ResumenSuscripcion } from '@/services/suscripcion.service';
import type { RestauranteConRol } from '@/types/database';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { SuscripcionBanner } from '@/components/SuscripcionBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PRECIO_MENSUAL_LOCAL } from '@/libs/MercadoPago';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { sincronizarPreapproval } from '@/services/suscripcion-mp.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';
import {
  ActivarSuscripcionForm,
  AgregarMesasForm,
  CategoriaForm,
  DatosLocalForm,
  EliminarMesaButton,
  ProductoForm,
} from './AdminForms';

async function getDatosLocal(restauranteId: number) {
  const supabase = await createClient();
  const [mesas, categorias, productos] = await Promise.all([
    supabase.from('mesa').select('id, numero_mesa, estado').eq('restaurante_id', restauranteId).order('numero_mesa'),
    supabase
      .from('categoria_restaurante')
      .select('categoria_id, orden, visible, categoria:categoria_id (nombre)')
      .eq('restaurante_id', restauranteId)
      .order('orden', { nullsFirst: false }),
    supabase
      .from('producto_restaurante')
      .select('producto_id, precio_venta, disponible, producto:producto_id (nombre, precio)')
      .eq('restaurante_id', restauranteId),
  ]);

  const cats = (categorias.data ?? []).map((c) => {
    const cat = Array.isArray(c.categoria) ? c.categoria[0] : c.categoria;
    return { id: c.categoria_id as number, nombre: (cat?.nombre as string) ?? '', orden: c.orden as number | null, visible: c.visible as boolean | null };
  });
  const catIds = cats.map(c => c.id);
  const prodIds = (productos.data ?? []).map(p => p.producto_id as number);

  const { data: prodCats } = prodIds.length && catIds.length
    ? await supabase.from('producto_categoria').select('producto_id, categoria_id').in('producto_id', prodIds).in('categoria_id', catIds)
    : { data: [] as { producto_id: number; categoria_id: number }[] };
  const catDeProducto = new Map((prodCats ?? []).map(pc => [pc.producto_id as number, pc.categoria_id as number]));

  const prods = (productos.data ?? []).map((p) => {
    const prod = Array.isArray(p.producto) ? p.producto[0] : p.producto;
    return {
      id: p.producto_id as number,
      nombre: (prod?.nombre as string) ?? '',
      precio: Number(p.precio_venta ?? prod?.precio ?? 0),
      categoriaId: catDeProducto.get(p.producto_id as number) ?? null,
      disponible: p.disponible !== false,
    };
  });

  const orden = new Map(cats.map((c, i) => [c.id, i]));
  prods.sort((a, b) =>
    (orden.get(a.categoriaId ?? -1) ?? 999) - (orden.get(b.categoriaId ?? -1) ?? 999)
    || a.nombre.localeCompare(b.nombre, 'es'));

  return { mesas: mesas.data ?? [], categorias: cats, productos: prods };
}

function EstadoSuscripcion({ resumen, local, email }: { resumen: ResumenSuscripcion; local: RestauranteConRol; email?: string }) {
  const s = resumen.suscripcion;
  if (resumen.exento || !s) {
    return <p className="text-sm text-muted-foreground">Este local no paga suscripción.</p>;
  }

  let estado: string;
  if (s.estado === 'activa') {
    estado = 'Activa: Mercado Pago cobra cada mes automáticamente.';
  } else if (resumen.enPrueba) {
    estado = `Prueba gratis: te quedan ${resumen.diasPrueba} ${resumen.diasPrueba === 1 ? 'día' : 'días'} (hasta ${formatearFechaHora(s.prueba_hasta)}).`;
  } else if (resumen.activo) {
    estado = `${s.estado === 'cancelada' ? 'Cancelada' : 'Pausada'}: el local sigue activo hasta ${formatearFechaHora(s.vigente_hasta)}.`;
  } else if (s.estado === 'pendiente' && !s.prueba_hasta) {
    estado = 'Sin activar: activa la suscripción para empezar a vender.';
  } else {
    estado = 'Vencida: el local no puede abrir caja ni vender hasta que actives la suscripción.';
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{estado}</p>
      {s.estado !== 'activa' && (
        <ActivarSuscripcionForm
          restauranteId={local.id}
          email={email}
          texto={resumen.enPrueba
            ? `Dejar pago listo (cobra ${formatearPesos(PRECIO_MENSUAL_LOCAL)} al terminar la prueba)`
            : `Pagar ${formatearPesos(PRECIO_MENSUAL_LOCAL)} al mes con Mercado Pago`}
        />
      )}
      {s.estado === 'activa' && (
        <p className="text-xs text-muted-foreground">
          Para cancelar o cambiar la tarjeta entra a Mercado Pago → Suscripciones.
        </p>
      )}
    </div>
  );
}

export default async function AdministrarPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; mp?: string; nuevo?: string }>;
}) {
  const { restauranteId, mp, nuevo } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);

  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  let resumen = await getResumenSuscripcion(seleccionado.id);

  // Vuelta desde Mercado Pago: sincronizar por si el webhook aún no llegó
  if (mp === '1' && seleccionado.rol === 'admin' && resumen.suscripcion?.mp_preapproval_id) {
    try {
      await sincronizarPreapproval(resumen.suscripcion.mp_preapproval_id);
      resumen = await getResumenSuscripcion(seleccionado.id);
    } catch (error) {
      console.error('❌ [AdministrarPage] sincronizar', error);
    }
  }

  if (seleccionado.rol !== 'admin') {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="administrar">
        <div className="p-6">
          <Card className="max-w-md">
            <CardHeader>
              <CardTitle>Solo para administradores</CardTitle>
              <CardDescription>
                Tu cuenta es cajero en
                {seleccionado.nombre}
                . Pídele al administrador los cambios de menú o mesas.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </DashboardShell>
    );
  }

  const [{ mesas, categorias, productos }, email] = await Promise.all([
    getDatosLocal(seleccionado.id),
    getEmailActual(),
  ]);
  const categoriasSelect = categorias.map(c => ({ id: c.id, nombre: c.nombre }));

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="administrar">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">
          Administrar ·
          {' '}
          {seleccionado.nombre}
        </h1>

        {nuevo === '1' && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
            ¡Local creado! Agrega tus mesas y productos aquí abajo. Cuando termines, abre la caja y empieza a vender desde
            {' '}
            <Link href={`/dashboard?restauranteId=${seleccionado.id}`} className="font-medium underline underline-offset-4">Mesas y Domicilios</Link>
            .
          </div>
        )}
        <SuscripcionBanner resumen={resumen} restauranteId={seleccionado.id} ocultarEnlace />

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Suscripción</CardTitle>
              <CardDescription>
                {formatearPesos(PRECIO_MENSUAL_LOCAL)}
                {' '}
                al mes por local, con Mercado Pago.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EstadoSuscripcion resumen={resumen} local={seleccionado} email={email} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Datos del local</CardTitle>
            </CardHeader>
            <CardContent>
              <DatosLocalForm restaurante={seleccionado} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Mesas</CardTitle>
            <CardDescription>
              {mesas.length}
              {' '}
              {mesas.length === 1 ? 'mesa' : 'mesas'}
              . Solo se pueden borrar las que nunca han tenido pedidos.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {mesas.map(m => (
                <div key={m.id} className="flex items-center gap-1 rounded-md border py-1 pr-1 pl-3 text-sm">
                  Mesa
                  {' '}
                  {m.numero_mesa}
                  <EliminarMesaButton mesaId={m.id} numero={m.numero_mesa} />
                </div>
              ))}
            </div>
            <AgregarMesasForm restauranteId={seleccionado.id} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Categorías del menú</CardTitle>
            <CardDescription>El orden define cómo aparecen en la pantalla de venta (menor primero).</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {categorias.map(c => <CategoriaForm key={c.id} restauranteId={seleccionado.id} categoria={c} />)}
            <div className="border-t pt-3">
              <CategoriaForm restauranteId={seleccionado.id} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Productos</CardTitle>
            <CardDescription>
              {productos.length}
              {' '}
              productos. Desmarca &quot;Disponible&quot; para ocultar uno sin borrarlo.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {categorias.length > 0
              ? (
                  <div className="rounded-md border border-dashed p-3">
                    <p className="mb-2 text-sm font-medium">Nuevo producto</p>
                    <ProductoForm restauranteId={seleccionado.id} categorias={categoriasSelect} />
                  </div>
                )
              : <p className="text-sm text-muted-foreground">Crea primero una categoría.</p>}
            {productos.map(p => (
              <ProductoForm key={p.id} restauranteId={seleccionado.id} categorias={categoriasSelect} producto={p} />
            ))}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
