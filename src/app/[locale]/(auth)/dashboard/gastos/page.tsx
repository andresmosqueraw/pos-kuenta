import type { CierreLibreta, GastoGuardado } from '@/services/gastos.service';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getGastosDelMes } from '@/services/gastos.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { formatearPesos } from '@/utils/Moneda';
import { AgregarGasto, EliminarGasto } from './AccionesGasto';
import { ImportarGastos } from './ImportarGastos';

const MES = /^\d{4}-\d{2}$/;

function moverMes(mes: string, n: number) {
  const d = new Date(`${mes}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

function nombreMes(mes: string) {
  return new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', month: 'long', year: 'numeric' });
}

function nombreDia(dia: string) {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
}

const ORIGEN: Record<GastoGuardado['origen'], string> = { libreta: 'Libreta', factura: 'Factura', manual: 'A mano' };

function Dato({ titulo, valor, detalle }: { titulo: string; valor: string; detalle?: string }) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription>{titulo}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>
      </CardHeader>
      {detalle && <CardContent className="px-4 text-sm text-muted-foreground">{detalle}</CardContent>}
    </Card>
  );
}

export default async function GastosPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; mes?: string }>;
}) {
  const { restauranteId, mes: mesParam } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const hoy = diaTrabajo(new Date());
  const mesActual = hoy.slice(0, 7);
  const mes = mesParam && MES.test(mesParam) && mesParam <= mesActual ? mesParam : mesActual;
  const { gastos, cierres } = await getGastosDelMes(seleccionado.id, mes);

  const porDia = new Map<string, GastoGuardado[]>();
  for (const g of gastos) {
    porDia.set(g.dia, [...(porDia.get(g.dia) ?? []), g]);
  }
  const cierrePorDia = new Map<string, CierreLibreta>(cierres.map(c => [c.dia, c]));
  const diasOrdenados = [...new Set([...porDia.keys(), ...cierrePorDia.keys()])].sort().reverse();

  const total = gastos.reduce((s, g) => s + g.monto, 0);
  const porConcepto = new Map<string, number>();
  for (const g of gastos) {
    const clave = g.concepto.trim().toLowerCase();
    porConcepto.set(clave, (porConcepto.get(clave) ?? 0) + g.monto);
  }
  const top = [...porConcepto.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const ventasLibreta = cierres.reduce((s, c) => s + Number(c.venta_total ?? 0), 0);
  const query = (m: string) => `/dashboard/gastos?restauranteId=${seleccionado.id}&mes=${m}`;

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="gastos">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              Gastos ·
              {' '}
              {seleccionado.nombre}
            </h1>
            <p className="text-sm text-muted-foreground capitalize">{nombreMes(mes)}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="icon" aria-label="Mes anterior">
              <Link href={query(moverMes(mes, -1))}><ChevronLeft className="size-4" /></Link>
            </Button>
            <Button asChild variant="outline" size="icon" aria-label="Mes siguiente" disabled={mes >= mesActual}>
              {mes >= mesActual ? <span><ChevronRight className="size-4" /></span> : <Link href={query(moverMes(mes, 1))}><ChevronRight className="size-4" /></Link>}
            </Button>
            <AgregarGasto restauranteId={seleccionado.id} diaInicial={hoy} />
            <Button asChild variant="outline" className="gap-2">
              <a href={`/api/gastos/exportar?restauranteId=${seleccionado.id}&mes=${mes}`} download>
                <Download className="size-4" />
                Exportar a Excel
              </a>
            </Button>
            <ImportarGastos restauranteId={seleccionado.id} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dato titulo="Total gastos del mes" valor={formatearPesos(total)} detalle={`${gastos.length} gastos`} />
          <Dato titulo="Días con gastos" valor={String(porDia.size)} detalle={porDia.size ? `Promedio por día ${formatearPesos(total / porDia.size)}` : undefined} />
          <Dato titulo="Venta anotada en la libreta" valor={formatearPesos(ventasLibreta)} detalle={cierres.length ? `${cierres.length} días con cierre anotado` : 'Sin cierres importados'} />
          <Dato titulo="Mayor gasto" valor={top[0] ? formatearPesos(top[0][1]) : '—'} detalle={top[0] ? top[0][0] : undefined} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader>
              <CardTitle>Gastos por día</CardTitle>
              <CardDescription>Toca un día para ver el detalle.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {diasOrdenados.length === 0 && (
                <p className="text-sm text-muted-foreground">No hay gastos este mes. Importa la libreta o una factura, o usa «Agregar gasto».</p>
              )}
              {diasOrdenados.map((dia) => {
                const lista = porDia.get(dia) ?? [];
                const cierre = cierrePorDia.get(dia);
                const suma = lista.reduce((s, g) => s + g.monto, 0);
                return (
                  <details key={dia} className="rounded-md border">
                    <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="capitalize">{nombreDia(dia)}</span>
                      <span className="font-semibold tabular-nums">{formatearPesos(suma)}</span>
                    </summary>
                    <div className="border-t px-3 py-2">
                      <table className="w-full text-sm">
                        <tbody>
                          {lista.map(g => (
                            <tr key={g.id} className="border-b last:border-0">
                              <td className="py-1">
                                {g.cantidad ? `${g.cantidad} × ` : ''}
                                {g.concepto}
                                {g.proveedor && <span className="text-muted-foreground">{` · ${g.proveedor}`}</span>}
                              </td>
                              <td className="py-1 text-xs text-muted-foreground">{ORIGEN[g.origen]}</td>
                              <td className="py-1 text-right tabular-nums">{formatearPesos(g.monto)}</td>
                              <td className="w-8 py-1 text-right"><EliminarGasto id={g.id} concepto={g.concepto} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {cierre && (
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {cierre.gastos_anotados != null && (
                            <span>
                              Gastos anotados
                              {' '}
                              {formatearPesos(cierre.gastos_anotados)}
                            </span>
                          )}
                          {cierre.efectivo != null && (
                            <span>
                              Efectivo
                              {' '}
                              {formatearPesos(cierre.efectivo)}
                            </span>
                          )}
                          {cierre.nequi != null && (
                            <span>
                              Nequi
                              {' '}
                              {formatearPesos(cierre.nequi)}
                            </span>
                          )}
                          {cierre.qr != null && (
                            <span>
                              QR
                              {' '}
                              {formatearPesos(cierre.qr)}
                            </span>
                          )}
                          {cierre.daviplata != null && (
                            <span>
                              Daviplata
                              {' '}
                              {formatearPesos(cierre.daviplata)}
                            </span>
                          )}
                          {cierre.venta_total != null && (
                            <span className="font-medium text-foreground">
                              Venta total
                              {' '}
                              {formatearPesos(cierre.venta_total)}
                            </span>
                          )}
                          {cierre.personal?.length > 0 && (
                            <span className="w-full">{cierre.personal.map(p => `${p.rol}: ${p.nombres.join(', ')}`).join(' · ')}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </CardContent>
          </Card>

          <Card className="self-start">
            <CardHeader>
              <CardTitle>En qué se gasta más</CardTitle>
            </CardHeader>
            <CardContent>
              {top.length === 0
                ? <p className="text-sm text-muted-foreground">Sin datos.</p>
                : (
                    <table className="w-full text-sm">
                      <tbody>
                        {top.map(([concepto, valor]) => (
                          <tr key={concepto} className="border-b last:border-0">
                            <td className="py-1 capitalize">{concepto}</td>
                            <td className="py-1 text-right tabular-nums">{formatearPesos(valor)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
