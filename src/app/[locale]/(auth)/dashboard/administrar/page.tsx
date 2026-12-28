import type { ResumenSuscripcion } from '@/services/suscripcion.service';
import type { RestauranteConRol } from '@/types/database';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { SuscripcionBanner } from '@/components/SuscripcionBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { estadoFacturacion } from '@/libs/facturacion';
import { PRECIO_MENSUAL_LOCAL } from '@/libs/MercadoPago';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { sincronizarPreapproval } from '@/services/suscripcion-mp.service';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';
import {
  ActivarSuscripcionForm,
  DatosLocalForm,
  ImpuestoForm,
} from './AdminForms';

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

async function EstadoFacturacion({ restauranteId }: { restauranteId: number }) {
  const estado = await estadoFacturacion(restauranteId);
  const via = estado.proveedor === 'dian' ? 'directo con la DIAN' : 'con la DIAN a través de Factus';
  let aviso;
  if (!estado.conectada) {
    aviso = <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">{`Sin conectar (${estado.proveedor === 'dian' ? 'DIAN directo' : 'Factus'}). Completa la configuración del local.`}</p>;
  } else if (estado.prueba) {
    aviso = <p className="rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-sm">{`Conectada ${via} en modo de prueba: las facturas no tienen validez ante la DIAN.`}</p>;
  } else {
    aviso = <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">{`Conectada ${via}.`}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {aviso}
      <Link href={`/dashboard/facturacion?restauranteId=${restauranteId}`} className="text-sm underline underline-offset-4">
        Configurar facturación electrónica (DIAN directo o Factus)
      </Link>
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

  const email = await getEmailActual();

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
            ¡Local creado! En
            {' '}
            <Link href={`/dashboard?restauranteId=${seleccionado.id}`} className="font-medium underline underline-offset-4">Punto de venta</Link>
            {' '}
            arregla las mesas con «Editar mesas». Al abrir una mesa, en la pantalla de venta, están «Productos» arriba y «Editar categorías» en la barra de abajo. Cuando termines, abre la caja y empieza a vender.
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
      </div>
    </DashboardShell>
  );
}
