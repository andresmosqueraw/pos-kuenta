import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getReporteAnual } from '@/services/reportes.service';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { formatearPesos } from '@/utils/Moneda';
import { QuedoEsteMes } from './QuedoEsteMes';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Pesos en millones o miles para que la tabla quepa: $ 30,6 M · $ 850 mil */
function corto(valor: number) {
  if (!valor) {
    return '—';
  }
  if (Math.abs(valor) >= 1_000_000) {
    return `$ ${(valor / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  }
  return `$ ${Math.round(valor / 1000).toLocaleString('es-CO')} mil`;
}

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; anio?: string; mes?: string }>;
}) {
  const { restauranteId, anio: anioParam, mes: mesParam } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const hoy = diaTrabajo(new Date());
  const anioActual = Number(hoy.slice(0, 4));
  const pedido = Number(anioParam);
  const anio = Number.isInteger(pedido) && pedido >= 2020 && pedido <= anioActual ? pedido : anioActual;
  const reporte = await getReporteAnual(seleccionado.id, anio);
  const enlace = (a: number) => `/dashboard/reportes?restauranteId=${seleccionado.id}&anio=${a}`;

  // Categorías × meses, de la que más vende a la que menos
  const tabla = new Map<string, { meses: number[]; cantidades: number[]; total: number }>();
  for (const c of reporte?.categorias ?? []) {
    const fila = tabla.get(c.categoria) ?? { meses: Array.from({ length: 12 }, () => 0), cantidades: Array.from({ length: 12 }, () => 0), total: 0 };
    fila.meses[c.mes - 1]! += Number(c.total);
    fila.cantidades[c.mes - 1]! += Number(c.cantidad);
    fila.total += Number(c.total);
    tabla.set(c.categoria, fila);
  }
  const filas = [...tabla.entries()].sort((a, b) => b[1].total - a[1].total);
  const porMes = Array.from({ length: 12 }, (_, i) => reporte?.meses.find(m => m.mes === i + 1));
  const totalAnio = porMes.reduce((s, m) => s + Number(m?.total ?? 0), 0);
  const ventasAnio = porMes.reduce((s, m) => s + Number(m?.ventas ?? 0), 0);
  const mesesConVentas = porMes.filter(m => m && Number(m.total) > 0).length;
  const mesPorDefecto = anio === anioActual ? hoy.slice(0, 7) : `${anio}-12`;

  const mesResumen = mesParam && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(mesParam) && mesParam.startsWith(`${anio}-`) && mesParam <= hoy.slice(0, 7) ? mesParam : mesPorDefecto;

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="reportes">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              Reportes
            </h1>
            <p className="text-sm text-muted-foreground">Lo que te quedó cada mes y las ventas por categoría. Las ventas anuladas no suman.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="icon" aria-label="Año anterior">
              <Link href={enlace(anio - 1)}><ChevronLeft className="size-4" /></Link>
            </Button>
            <span className="min-w-16 text-center font-medium tabular-nums">{anio}</span>
            {anio < anioActual
              ? (
                  <Button asChild variant="outline" size="icon" aria-label="Año siguiente">
                    <Link href={enlace(anio + 1)}><ChevronRight className="size-4" /></Link>
                  </Button>
                )
              : (
                  <Button variant="outline" size="icon" disabled aria-label="Año siguiente"><ChevronRight className="size-4" /></Button>
                )}
          </div>
        </div>

        {seleccionado.rol === 'admin' && (
          <Suspense key={mesResumen} fallback={<Card className="py-6"><CardContent className="text-sm text-muted-foreground">Calculando cuánto te quedó…</CardContent></Card>}>
            <QuedoEsteMes restauranteId={seleccionado.id} mes={mesResumen} hoy={hoy} />
          </Suspense>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardDescription>{`Vendido en ${anio}`}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{formatearPesos(totalAnio)}</CardTitle>
            </CardHeader>
          </Card>
          <Card className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardDescription>Ventas</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{ventasAnio.toLocaleString('es-CO')}</CardTitle>
            </CardHeader>
            <CardContent className="px-4 text-sm text-muted-foreground">
              {`Ticket promedio ${formatearPesos(ventasAnio ? totalAnio / ventasAnio : 0)}`}
            </CardContent>
          </Card>
          <Card className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardDescription>Promedio por mes</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{formatearPesos(mesesConVentas ? totalAnio / mesesConVentas : 0)}</CardTitle>
            </CardHeader>
            <CardContent className="px-4 text-sm text-muted-foreground">{`${mesesConVentas} meses con ventas`}</CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Ventas por categoría</CardTitle>
            <CardDescription>Cuánto vendió cada categoría del menú cada mes.</CardDescription>
          </CardHeader>
          <CardContent>
            {!reporte
              ? <p className="text-sm text-destructive">No se pudo cargar el reporte. Recarga la página.</p>
              : filas.length === 0
                ? <p className="text-sm text-muted-foreground">{`No hay ventas en ${anio}.`}</p>
                : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[900px] text-sm">
                        <thead>
                          <tr className="border-b text-muted-foreground">
                            <th className="py-2 pr-3 text-left font-medium">Categoría</th>
                            {MESES.map(m => <th key={m} className="px-1.5 py-2 text-right font-medium">{m}</th>)}
                            <th className="py-2 pl-3 text-right font-medium">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filas.map(([categoria, f]) => (
                            <tr key={categoria} className="border-b last:border-0">
                              <td className="py-1.5 pr-3 font-medium">{categoria}</td>
                              {f.meses.map((v, i) => (
                                <td
                                  // eslint-disable-next-line react/no-array-index-key
                                  key={i}
                                  className="px-1.5 py-1.5 text-right whitespace-nowrap tabular-nums"
                                  title={v ? `${f.cantidades[i]} unidades · ${formatearPesos(v)}` : undefined}
                                >
                                  {corto(v)}
                                </td>
                              ))}
                              <td className="py-1.5 pl-3 text-right font-semibold whitespace-nowrap tabular-nums">{formatearPesos(f.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 font-semibold">
                            <td className="py-2 pr-3">Total</td>
                            {porMes.map((m, i) => (
                              // eslint-disable-next-line react/no-array-index-key
                              <td key={i} className="px-1.5 py-2 text-right whitespace-nowrap tabular-nums">{corto(Number(m?.total ?? 0))}</td>
                            ))}
                            <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{formatearPesos(totalAnio)}</td>
                          </tr>
                          <tr className="text-muted-foreground">
                            <td className="py-1 pr-3">Ventas</td>
                            {porMes.map((m, i) => (
                              // eslint-disable-next-line react/no-array-index-key
                              <td key={i} className="px-1.5 py-1 text-right tabular-nums">{m?.ventas ? Number(m.ventas).toLocaleString('es-CO') : '—'}</td>
                            ))}
                            <td className="py-1 pl-3 text-right tabular-nums">{ventasAnio.toLocaleString('es-CO')}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="size-5" />
              Exportar para la contadora
            </CardTitle>
            <CardDescription>
              Un Excel del mes con las ventas (base, impuesto y total), las facturas electrónicas, las notas crédito, los gastos y un comprobante contable con cuentas del PUC que ella puede cambiar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action="/api/contabilidad/exportar" method="get" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="restauranteId" value={seleccionado.id} />
              <div className="flex flex-col gap-2">
                <Label htmlFor="mesContable">Mes</Label>
                <Input id="mesContable" name="mes" type="month" defaultValue={mesPorDefecto} max={hoy.slice(0, 7)} className="w-44" required />
              </div>
              <Button type="submit" className="gap-2">
                <Download className="size-4" />
                Descargar Excel
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
