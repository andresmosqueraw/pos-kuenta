import type { CajaSesion } from '@/types/database';
import { CajaRapida } from '@/components/caja/CajaRapida';
import { CajaEstadoBanner } from '@/components/CajaEstadoBanner';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { SuscripcionBanner } from '@/components/SuscripcionBanner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getDatosCajaRapida } from '@/services/caja-rapida.service';
import { getCajaAbierta, getHistorialCajas, getResumenCaja } from '@/services/caja.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getResumenSuscripcion } from '@/services/suscripcion.service';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';

const nombresMetodo: Record<string, string> = {
  efectivo: 'Efectivo',
  nequi: 'Nequi / tarjeta',
};

function Fila({ label, valor, fuerte }: { label: string; valor: string; fuerte?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={fuerte ? 'font-semibold' : undefined}>{valor}</span>
    </div>
  );
}

function TotalesPorMetodo({ totales }: { totales: Record<string, number> }) {
  const entradas = Object.entries(totales);
  if (entradas.length === 0) {
    return null;
  }
  return (
    <>
      {entradas.map(([metodo, total]) => (
        <Fila key={metodo} label={`  · ${nombresMetodo[metodo] ?? metodo}`} valor={formatearPesos(total)} />
      ))}
    </>
  );
}

function Diferencia({ valor }: { valor: number | null }) {
  const n = Number(valor ?? 0);
  if (n === 0) {
    return <span className="text-emerald-600">Cuadra</span>;
  }
  return (
    <span className={n > 0 ? 'text-sky-600' : 'text-red-600'}>
      {n > 0 ? 'Sobran ' : 'Faltan '}
      {formatearPesos(Math.abs(n))}
    </span>
  );
}

function Historial({ cajas }: { cajas: CajaSesion[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Últimos cierres</CardTitle>
      </CardHeader>
      <CardContent>
        {cajas.length === 0
          ? <p className="text-sm text-muted-foreground">Todavía no hay cierres de caja en este local.</p>
          : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Apertura</th>
                      <th className="py-2 pr-4 font-medium">Cierre</th>
                      <th className="py-2 pr-4 text-right font-medium">Ventas</th>
                      <th className="py-2 pr-4 text-right font-medium">Total</th>
                      <th className="py-2 pr-4 text-right font-medium">Efectivo esperado</th>
                      <th className="py-2 pr-4 text-right font-medium">Contado</th>
                      <th className="py-2 text-right font-medium">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cajas.map(c => (
                      <tr key={c.id} className="border-t">
                        <td className="py-2 pr-4">
                          {formatearFechaHora(c.abierta_en)}
                          <div className="text-xs text-muted-foreground">{c.abierta_por_email}</div>
                        </td>
                        <td className="py-2 pr-4">
                          {formatearFechaHora(c.cerrada_en)}
                          <div className="text-xs text-muted-foreground">{c.cerrada_por_email}</div>
                        </td>
                        <td className="py-2 pr-4 text-right">{c.num_ventas}</td>
                        <td className="py-2 pr-4 text-right">{formatearPesos(c.total_ventas)}</td>
                        <td className="py-2 pr-4 text-right">{formatearPesos(c.efectivo_esperado)}</td>
                        <td className="py-2 pr-4 text-right">{formatearPesos(c.efectivo_contado)}</td>
                        <td className="py-2 text-right"><Diferencia valor={c.diferencia} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
      </CardContent>
    </Card>
  );
}

export default async function CajaPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string }>;
}) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);

  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const [caja, historial, suscripcion] = await Promise.all([
    getCajaAbierta(seleccionado.id),
    getHistorialCajas(seleccionado.id),
    getResumenSuscripcion(seleccionado.id),
  ]);
  const [resumen, datosCaja] = await Promise.all([
    caja ? getResumenCaja(caja.id) : Promise.resolve(null),
    getDatosCajaRapida(seleccionado.id, caja),
  ]);

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="caja">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">
          Caja ·
          {' '}
          {seleccionado.nombre}
        </h1>
        <SuscripcionBanner resumen={suscripcion} restauranteId={seleccionado.id} />

        {caja && <CajaEstadoBanner caja={caja} restauranteId={seleccionado.id} datos={datosCaja} soloAvisos />}

        {caja
          ? (
              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Caja abierta</CardTitle>
                    <CardDescription>
                      Desde
                      {' '}
                      {formatearFechaHora(caja.abierta_en)}
                      {caja.abierta_por_email && ` · ${caja.abierta_por_email}`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y">
                    <div className="pb-2">
                      <Fila label="Base inicial" valor={formatearPesos(caja.monto_inicial)} />
                      <Fila label="Ventas" valor={String(resumen?.num_ventas ?? 0)} />
                      <Fila label="Total vendido" valor={formatearPesos(resumen?.total_ventas)} />
                      <TotalesPorMetodo totales={resumen?.totales_por_metodo ?? {}} />
                    </div>
                    <div className="pt-2">
                      <Fila label="Efectivo esperado en caja" valor={formatearPesos(resumen?.efectivo_esperado ?? caja.monto_inicial)} fuerte />
                    </div>
                    {caja.notas_apertura && (
                      <p className="pt-2 text-sm text-muted-foreground">{caja.notas_apertura}</p>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Cerrar caja</CardTitle>
                    <CardDescription>Cuenta el efectivo y escríbelo. El sistema calcula si sobra o falta.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CajaRapida
                      restauranteId={seleccionado.id}
                      ultimaBase={datosCaja.ultimaBase}
                      caja={datosCaja.cajaParaCerrar}
                      abrirDespues={datosCaja.cajaParaCerrar?.vencida}
                    >
                      <Button size="lg" className="h-14 w-full text-lg">Cerrar caja</Button>
                    </CajaRapida>
                  </CardContent>
                </Card>
              </div>
            )
          : (
              <Card className="max-w-md">
                <CardHeader>
                  <CardTitle>Abrir caja</CardTitle>
                  <CardDescription>
                    La caja está cerrada. Ábrela para empezar a registrar ventas en
                    {' '}
                    {seleccionado.nombre}
                    .
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <CajaRapida restauranteId={seleccionado.id} ultimaBase={datosCaja.ultimaBase}>
                    <Button size="lg" className="h-14 w-full text-lg">Abrir caja</Button>
                  </CajaRapida>
                </CardContent>
              </Card>
            )}

        <Historial cajas={historial} />
      </div>
    </DashboardShell>
  );
}
