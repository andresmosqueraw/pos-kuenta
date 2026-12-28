import type { ResumenSuscripcion } from '@/services/suscripcion.service';
import type { RestauranteConRol } from '@/types/database';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { ListaDiferida } from '@/components/ListaDiferida';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { SuscripcionBanner } from '@/components/SuscripcionBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { factusConfigurado, factusEsPrueba } from '@/libs/Factus';
import { PRECIO_MENSUAL_LOCAL } from '@/libs/MercadoPago';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getMenuAdmin } from '@/services/menu-admin.service';
import { sincronizarPreapproval } from '@/services/suscripcion-mp.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';
import { nombreMesa } from '@/utils/NombreMesa';
import {
  ActivarSuscripcionForm,
  AgregarMesasForm,
  AsignarZonaForm,
  CategoriaForm,
  DatosLocalForm,
  EliminarMesaButton,
  ImpuestoForm,
  NombrarMesaForm,
  ProductoForm,
} from './AdminForms';

async function getDatosLocal(restauranteId: number) {
  const supabase = await createClient();
  const [mesas, menu] = await Promise.all([
    supabase.from('mesa').select('id, numero_mesa, estado, zona, nombre').eq('restaurante_id', restauranteId).order('numero_mesa'),
    getMenuAdmin(restauranteId),
  ]);
  return { mesas: mesas.data ?? [], ...menu };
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

function valorImpuesto(r: { impuesto_codigo?: string | null; impuesto_tarifa?: number | string | null }) {
  const tarifa = Number(r.impuesto_tarifa ?? 0);
  if (r.impuesto_codigo === '04') {
    return 'inc-8';
  }
  if (r.impuesto_codigo === '01') {
    return tarifa === 5 ? 'iva-5' : 'iva-19';
  }
  return 'ninguno';
}

function EstadoFacturacion({ restauranteId }: { restauranteId: number }) {
  if (!factusConfigurado(restauranteId)) {
    return (
      <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
        Sin conectar. Falta la cuenta de Factus de este local (proveedor autorizado por la DIAN).
      </p>
    );
  }
  return factusEsPrueba()
    ? <p className="rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-sm">Conectada en modo de prueba: las facturas no tienen validez ante la DIAN.</p>
    : <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">Conectada con la DIAN a través de Factus.</p>;
}

/** Mesas agrupadas por zona, en el orden de sus números (las sin zona al final). */
function zonasDeMesas<T extends { zona: string | null; numero_mesa: number }>(mesas: T[]): [string | null, T[]][] {
  const grupos = new Map<string | null, T[]>();
  for (const m of mesas) {
    grupos.set(m.zona, [...(grupos.get(m.zona) ?? []), m]);
  }
  return [...grupos.entries()].sort(([a, ma], [b, mb]) => (a === null ? 1 : b === null ? -1 : Math.min(...ma.map(m => m.numero_mesa)) - Math.min(...mb.map(m => m.numero_mesa))));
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
  const zonas = [...new Set(mesas.map(m => m.zona).filter((z): z is string => Boolean(z)))].sort();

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

          <Card>
            <CardHeader>
              <CardTitle>Facturación electrónica</CardTitle>
              <CardDescription>
                Opcional en cada venta: en el recibo o en Ventas toca «Factura electrónica» cuando el cliente la pida.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <EstadoFacturacion restauranteId={seleccionado.id} />
              <ImpuestoForm restauranteId={seleccionado.id} valor={valorImpuesto(seleccionado)} />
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
            {zonasDeMesas(mesas).map(([zona, lista]) => (
              <div key={zona ?? ''} className="flex flex-col gap-2">
                {zonas.length > 0 && <p className="text-sm font-medium">{zona ?? 'Sin zona'}</p>}
                <div className="flex flex-wrap gap-2">
                  {lista.map(m => (
                    <div key={m.id} className="flex items-center gap-1 rounded-md border py-1 pr-1 pl-3 text-sm">
                      {nombreMesa(m)}
                      {m.nombre && <span className="text-xs text-muted-foreground">{`(#${m.numero_mesa})`}</span>}
                      <EliminarMesaButton mesaId={m.id} nombre={nombreMesa(m)} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <AgregarMesasForm restauranteId={seleccionado.id} zonas={zonas} />
            {mesas.length > 0 && <AsignarZonaForm restauranteId={seleccionado.id} />}
            {mesas.length > 0 && <NombrarMesaForm restauranteId={seleccionado.id} />}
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
              productos. Desmarca &quot;Disponible&quot; para ocultarlo un rato, o usa la papelera para eliminarlo.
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
            <ListaDiferida
              items={productos.map(p => (
                <ProductoForm key={p.id} restauranteId={seleccionado.id} categorias={categoriasSelect} producto={p} />
              ))}
            />
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
