import type { CierreLibreta, GastoGuardado } from '@/services/gastos.service';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createClient } from '@/libs/supabase/server';
import { getGastosEntre } from '@/services/gastos.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { nombreCategoria } from '@/utils/CategoriaGasto';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { formatearPesos } from '@/utils/Moneda';
import { resolverPeriodo } from '@/utils/PeriodoGastos';
import { AgregarGasto, EditarGasto, EliminarGasto } from './AccionesGasto';
import { ImportarGastos } from './ImportarGastos';
import { SelectorPeriodo } from './SelectorPeriodo';

function nombreDia(dia: string) {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
}

const DIAS_POR_PAGINA = 10;

const ORIGEN: Record<GastoGuardado['origen'], string> = { libreta: 'Libreta', factura: 'Factura', manual: 'A mano', nomina: 'Nómina' };

/** Diferencia entre lo que suman los gastos de la libreta y el total "Gastos" que anotó la cajera (0 si cuadra o no hay total). */
function descuadreLibreta(lista: GastoGuardado[], cierre: CierreLibreta | undefined) {
  if (!cierre?.gastos_anotados || !lista.some(g => g.origen === 'libreta')) {
    return 0;
  }
  const suma = lista.filter(g => g.origen === 'libreta').reduce((s, g) => s + g.monto, 0);
  const dif = Math.round(suma - Number(cierre.gastos_anotados));
  // Menos de $1.000 suele ser la cajera redondeando: no vale la pena marcarlo
  return Math.abs(dif) >= 1000 ? dif : 0;
}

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
  searchParams: Promise<{ restauranteId?: string; mes?: string; periodo?: string; fecha?: string; pagina?: string }>;
}) {
  const { restauranteId, pagina: paginaParam, ...params } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const hoy = diaTrabajo(new Date());
  const rango = resolverPeriodo(params, hoy);
  const { gastos, cierres } = await getGastosEntre(seleccionado.id, rango.desde, rango.hasta);

  const porDia = new Map<string, GastoGuardado[]>();
  for (const g of gastos) {
    porDia.set(g.dia, [...(porDia.get(g.dia) ?? []), g]);
  }
  const cierrePorDia = new Map<string, CierreLibreta>(cierres.map(c => [c.dia, c]));
  const todosLosDias = [...new Set([...porDia.keys(), ...cierrePorDia.keys()])].sort().reverse();
  const diasSinCuadrar = todosLosDias.filter(d => descuadreLibreta(porDia.get(d) ?? [], cierrePorDia.get(d)) !== 0).length;
  const totalPaginas = Math.max(1, Math.ceil(todosLosDias.length / DIAS_POR_PAGINA));
  const pagina = Math.min(totalPaginas, Math.max(1, Number.parseInt(paginaParam ?? '1', 10) || 1));
  const diasOrdenados = todosLosDias.slice((pagina - 1) * DIAS_POR_PAGINA, pagina * DIAS_POR_PAGINA);

  const total = gastos.reduce((s, g) => s + g.monto, 0);
  const porConcepto = new Map<string, number>();
  for (const g of gastos) {
    const clave = g.concepto.trim().toLowerCase();
    porConcepto.set(clave, (porConcepto.get(clave) ?? 0) + g.monto);
  }
  const top = [...porConcepto.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const porCategoria = new Map<string, number>();
  for (const g of gastos) {
    const c = g.categoria ?? '';
    porCategoria.set(c, (porCategoria.get(c) ?? 0) + g.monto);
  }
  const tipos = [...porCategoria.entries()].sort((a, b) => b[1] - a[1]);
  const ventasLibreta = cierres.reduce((s, c) => s + Number(c.venta_total ?? 0), 0);
  const query = (f: string) => `/dashboard/gastos?restauranteId=${seleccionado.id}&periodo=${rango.periodo}&fecha=${f}`;
  const queryPagina = (n: number) => `${query(rango.fecha)}${n > 1 ? `&pagina=${n}` : ''}`;
  // En periodos largos los días se agrupan por mes
  const agruparPorMes = rango.periodo !== 'dia' && rango.periodo !== 'mes';
  const nombreMesDe = (dia: string) => new Date(`${dia.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const totalMes = new Map<string, number>();
  for (const g of gastos) {
    totalMes.set(g.dia.slice(0, 7), (totalMes.get(g.dia.slice(0, 7)) ?? 0) + g.monto);
  }

  // Sugerencias de proveedor al anotar un gasto
  const { data: proveedores } = await (await createClient())
    .from('proveedor')
    .select('nombre')
    .eq('restaurante_id', seleccionado.id)
    .order('nombre');

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="gastos">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <datalist id="lista-proveedores">
          {(proveedores ?? []).map(p => <option key={p.nombre} value={p.nombre} />)}
        </datalist>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              Gastos ·
              {' '}
              {seleccionado.nombre}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SelectorPeriodo restauranteId={seleccionado.id} periodo={rango.periodo} fecha={rango.fecha} hoy={hoy} />
            <Button asChild variant="outline" size="icon" aria-label="Periodo anterior">
              {/* Se precargan completos: al tocar la flecha el periodo ya está listo */}
              <Link href={query(rango.anterior)} prefetch><ChevronLeft className="size-4" /></Link>
            </Button>
            <span className="inline-block min-w-28 text-center text-sm font-medium whitespace-nowrap first-letter:uppercase">{rango.titulo}</span>
            <Button asChild variant="outline" size="icon" aria-label="Periodo siguiente" disabled={!rango.siguiente}>
              {rango.siguiente ? <Link href={query(rango.siguiente)} prefetch><ChevronRight className="size-4" /></Link> : <span><ChevronRight className="size-4" /></span>}
            </Button>
            <AgregarGasto restauranteId={seleccionado.id} diaInicial={hoy} />
            <Button asChild variant="outline" className="gap-2">
              <a href={`/api/gastos/exportar?restauranteId=${seleccionado.id}&periodo=${rango.periodo}&fecha=${rango.fecha}`} download>
                <Download className="size-4" />
                Exportar a Excel
              </a>
            </Button>
            <ImportarGastos restauranteId={seleccionado.id} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dato titulo="Total gastos del periodo" valor={formatearPesos(total)} detalle={`${gastos.length} gastos`} />
          <Dato titulo="Días con gastos" valor={String(porDia.size)} detalle={porDia.size ? `Promedio por día ${formatearPesos(total / porDia.size)}` : undefined} />
          <Dato titulo="Venta anotada en la libreta" valor={formatearPesos(ventasLibreta)} detalle={cierres.length ? `${cierres.length} días con cierre anotado` : 'Sin cierres importados'} />
          <Dato titulo="Mayor gasto" valor={top[0] ? formatearPesos(top[0][1]) : '—'} detalle={top[0] ? top[0][0] : undefined} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader>
              <CardTitle>Gastos por día</CardTitle>
              <CardDescription>
                Toca un día para ver el detalle.
                {totalPaginas > 1 && ` ${todosLosDias.length} días en ${totalPaginas} páginas.`}
                {diasSinCuadrar > 0 && (
                  <span className="mt-1 block font-medium text-destructive">
                    {diasSinCuadrar === 1 ? '1 día no cuadra' : `${diasSinCuadrar} días no cuadran`}
                    {' '}
                    con el total de gastos anotado en la libreta: están marcados en rojo.
                  </span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {diasOrdenados.length === 0 && (
                <p className="text-sm text-muted-foreground">No hay gastos en este periodo. Importa la libreta o una factura, o usa «Agregar gasto».</p>
              )}
              {diasOrdenados.map((dia, i) => {
                const mesNuevo = agruparPorMes && dia.slice(0, 7) !== diasOrdenados[i - 1]?.slice(0, 7);
                const lista = porDia.get(dia) ?? [];
                const cierre = cierrePorDia.get(dia);
                const suma = lista.reduce((s, g) => s + g.monto, 0);
                const descuadre = descuadreLibreta(lista, cierre);
                return (
                  <div key={dia} className="flex flex-col gap-2">
                    {mesNuevo && (
                      <div className="mt-2 flex items-baseline justify-between px-1 text-sm font-semibold first:mt-0">
                        <span className="first-letter:uppercase">{nombreMesDe(dia)}</span>
                        <span className="tabular-nums">{formatearPesos(totalMes.get(dia.slice(0, 7)) ?? 0)}</span>
                      </div>
                    )}
                    <details className={`rounded-md border ${descuadre ? 'border-destructive/50' : ''}`}>
                      <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="capitalize">{nombreDia(dia)}</span>
                        <span className="flex items-center gap-2">
                          {descuadre !== 0 && (
                            <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs whitespace-nowrap text-destructive">
                              No cuadra
                              {' '}
                              {descuadre > 0 ? '+' : '−'}
                              {formatearPesos(Math.abs(descuadre))}
                            </span>
                          )}
                          <span className="font-semibold tabular-nums">{formatearPesos(suma)}</span>
                        </span>
                      </summary>
                      <div className="border-t px-3 py-2">
                        {descuadre !== 0 && (
                          <div className="mb-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
                            <p className="font-medium text-destructive">
                              Los gastos de la libreta suman
                              {' '}
                              {formatearPesos(Number(cierre?.gastos_anotados ?? 0) + descuadre)}
                              {' '}
                              y la cajera anotó
                              {' '}
                              {formatearPesos(Number(cierre?.gastos_anotados ?? 0))}
                              {`: ${descuadre > 0 ? 'sobran' : 'faltan'} ${formatearPesos(Math.abs(descuadre))}.`}
                            </p>
                            <p className="text-muted-foreground">
                              {cierre?.notas || 'Revisa los valores contra la libreta: puede ser una cifra mal leída o un error de suma de la cajera.'}
                            </p>
                          </div>
                        )}
                        <table className="w-full text-sm">
                          <tbody>
                            {lista.map(g => (
                              <tr key={g.id} className="border-b last:border-0">
                                <td className="py-1">
                                  {g.cantidad ? `${g.cantidad} × ` : ''}
                                  {g.concepto}
                                  {g.proveedor && <span className="text-muted-foreground">{` · ${g.proveedor}`}</span>}
                                </td>
                                <td className="py-1 pr-2">
                                  <span className={`rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${g.categoria === 'nomina' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400' : 'bg-muted text-muted-foreground'}`}>
                                    {nombreCategoria(g.categoria)}
                                  </span>
                                </td>
                                <td className="py-1 text-xs text-muted-foreground">{ORIGEN[g.origen]}</td>
                                <td className="py-1 text-right tabular-nums">{formatearPesos(g.monto)}</td>
                                <td className="w-16 py-1 text-right whitespace-nowrap">
                                  <EditarGasto gasto={g} hoy={hoy} />
                                  <EliminarGasto id={g.id} concepto={g.concepto} />
                                </td>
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
                  </div>
                );
              })}
              {totalPaginas > 1 && (
                <nav aria-label="Páginas de días" className="mt-2 flex flex-wrap items-center justify-center gap-1">
                  <Button asChild variant="outline" size="sm" disabled={pagina === 1}>
                    {pagina > 1
                      ? (
                          <Link href={queryPagina(pagina - 1)} scroll={false}>
                            <ChevronLeft className="size-4" />
                            Anterior
                          </Link>
                        )
                      : (
                          <span>
                            <ChevronLeft className="size-4" />
                            Anterior
                          </span>
                        )}
                  </Button>
                  {Array.from({ length: totalPaginas }, (_, i) => i + 1).map(n => (
                    <Button key={n} asChild variant={n === pagina ? 'default' : 'ghost'} size="sm" className="min-w-8 px-2 tabular-nums">
                      <Link href={queryPagina(n)} scroll={false} aria-current={n === pagina ? 'page' : undefined}>{n}</Link>
                    </Button>
                  ))}
                  <Button asChild variant="outline" size="sm" disabled={pagina === totalPaginas}>
                    {pagina < totalPaginas
                      ? (
                          <Link href={queryPagina(pagina + 1)} scroll={false}>
                            Siguiente
                            <ChevronRight className="size-4" />
                          </Link>
                        )
                      : (
                          <span>
                            Siguiente
                            <ChevronRight className="size-4" />
                          </span>
                        )}
                  </Button>
                </nav>
              )}
            </CardContent>
          </Card>

          <div className="flex flex-col gap-6 self-start">
            <Card>
              <CardHeader>
                <CardTitle>Por tipo de gasto</CardTitle>
              </CardHeader>
              <CardContent>
                {tipos.length === 0
                  ? <p className="text-sm text-muted-foreground">Sin datos.</p>
                  : (
                      <table className="w-full text-sm">
                        <tbody>
                          {tipos.map(([tipo, valor]) => (
                            <tr key={tipo} className="border-b last:border-0">
                              <td className="py-1">{nombreCategoria(tipo)}</td>
                              <td className="py-1 pl-2 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{total ? `${Math.round((valor / total) * 100)} %` : ''}</td>
                              <td className="py-1 text-right tabular-nums">{formatearPesos(valor)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
              </CardContent>
            </Card>

            <Card>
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
      </div>
    </DashboardShell>
  );
}
