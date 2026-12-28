import type { FacturaDeVenta, NotaCreditoDeVenta } from '@/services/factura-electronica.service';
import type { VentaDelDia, VentasDelDia } from '@/services/ventas.service';
import { BarChart3, ChevronLeft, ChevronRight, Download, ExternalLink, MapPin, Table } from 'lucide-react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { FacturaEmitida, FacturarVenta } from '@/components/FacturarVenta';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { estadoFacturacion } from '@/libs/facturacion';
import { getFacturasDeVentas, getNotasDeVentas, getPendientesFacturaGlobal } from '@/services/factura-electronica.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getVentasDelDia } from '@/services/ventas.service';
import { diaTrabajo, esDiaValido, sumarDias } from '@/utils/DiaTrabajo';
import { nombreMetodoPago } from '@/utils/MetodoPago';
import { formatearPesos } from '@/utils/Moneda';
import { nombreMesa } from '@/utils/NombreMesa';
import { AnularVenta, FacturaGlobal } from './AccionesVenta';
import { SelectorDia } from './SelectorDia';

const POR_PAGINA = 25;

function nombreDia(dia: string) {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-CO', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('es-CO', {
    timeZone: 'America/Bogota',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function Dato({ titulo, valor, detalle }: { titulo: string; valor: string; detalle?: React.ReactNode }) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription>{titulo}</CardDescription>
        {valor && <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>}
      </CardHeader>
      {detalle && <CardContent className="px-4 text-sm text-muted-foreground">{detalle}</CardContent>}
    </Card>
  );
}

function Pedido({ venta }: { venta: VentaDelDia }) {
  if (venta.tipo === 'MESA') {
    return (
      <span className="flex items-center gap-1.5">
        <Table className="size-4 text-emerald-500" />
        {nombreMesa({ numero_mesa: venta.mesa, nombre: venta.mesa_nombre })}
        {venta.zona && !venta.mesa_nombre && <span className="text-muted-foreground">{` · ${venta.zona}`}</span>}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5">
      <MapPin className="size-4 text-blue-500" />
      Domicilio
      {venta.cliente && ` · ${venta.cliente}`}
    </span>
  );
}

function ListaVentas({ restauranteId, ventas, facturas, notas, facturacion }: {
  restauranteId: number;
  ventas: VentaDelDia[];
  facturas: Record<number, FacturaDeVenta>;
  notas: Record<number, NotaCreditoDeVenta>;
  facturacion: boolean;
}) {
  if (ventas.length === 0) {
    return <p className="text-sm text-muted-foreground">No hubo ventas este día.</p>;
  }
  return (
    <div className="divide-y rounded-md border">
      {ventas.map(v => (
        <details key={v.id} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
            <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{hora(v.momento)}</span>
            <span className={`min-w-0 flex-1 truncate ${v.anulada_en ? 'text-muted-foreground line-through' : ''}`}><Pedido venta={v} /></span>
            {v.anulada_en && (
              <span className="shrink-0 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Anulada</span>
            )}
            {facturas[v.id] && (
              <span className="hidden shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 sm:inline dark:text-emerald-400">
                {facturas[v.id]!.numero}
              </span>
            )}
            <span className="hidden shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground sm:inline">
              {nombreMetodoPago(v.metodo_pago)}
            </span>
            <span className={`w-28 shrink-0 text-right font-medium tabular-nums ${v.anulada_en ? 'text-muted-foreground line-through' : ''}`}>{formatearPesos(v.total)}</span>
          </summary>
          <div className="bg-muted/30 px-10 py-3 text-sm">
            <table className="w-full">
              <tbody>
                {v.items.map((item, i) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <tr key={i}>
                    <td className="py-0.5 pr-3 text-muted-foreground tabular-nums">
                      {item.cantidad}
                      ×
                    </td>
                    <td className="w-full py-0.5">{item.nombre}</td>
                    <td className="py-0.5 pl-3 text-right whitespace-nowrap tabular-nums">{formatearPesos(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 border-t pt-2 text-xs text-muted-foreground">
              <span>
                Venta #
                {v.id}
              </span>
              <span>{nombreMetodoPago(v.metodo_pago)}</span>
              {v.metodo_pago === 'efectivo' && (
                <>
                  <span>
                    Recibido
                    {' '}
                    {formatearPesos(v.dinero_recibido)}
                  </span>
                  <span>
                    Cambio
                    {' '}
                    {formatearPesos(v.cambio_dado)}
                  </span>
                </>
              )}
              {v.direccion && <span>{v.direccion}</span>}
            </div>
            {v.anulada_en && (
              <p className="mt-2 text-xs text-destructive">
                {`Anulada el ${new Date(v.anulada_en).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' })}`}
                {v.anulada_por && ` por ${v.anulada_por}`}
                {v.motivo_anulacion && ` · ${v.motivo_anulacion}`}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {facturas[v.id]
                ? <FacturaEmitida factura={facturas[v.id]!} />
                : !v.anulada_en && <FacturarVenta ventaId={v.id} restauranteId={restauranteId} activa={facturacion} size="sm" />}
              {notas[v.id] && (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  {`Nota crédito ${notas[v.id]!.numero ?? ''}`}
                  {notas[v.id]!.url_publica && (
                    <a href={notas[v.id]!.url_publica!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-4">
                      Ver
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </span>
              )}
              {!v.anulada_en && <AnularVenta ventaId={v.id} total={Number(v.total)} facturada={Boolean(facturas[v.id])} />}
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

function MasVendidos({ productos }: { productos: VentasDelDia['productos'] }) {
  if (productos.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin productos vendidos.</p>;
  }
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-muted-foreground">
        <tr>
          <th className="py-1.5 font-medium">Producto</th>
          <th className="py-1.5 text-right font-medium">Cant.</th>
          <th className="py-1.5 text-right font-medium">Total</th>
        </tr>
      </thead>
      <tbody>
        {productos.map(p => (
          <tr key={p.nombre} className="border-t">
            <td className="py-1.5 pr-2">{p.nombre}</td>
            <td className="py-1.5 text-right tabular-nums">{p.cantidad}</td>
            <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">{formatearPesos(p.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function VentasPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; dia?: string; pagina?: string }>;
}) {
  const { restauranteId, dia: diaParam, pagina: paginaParam } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);

  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const hoy = diaTrabajo(new Date());
  const dia = esDiaValido(diaParam) && diaParam <= hoy ? diaParam : hoy;
  const datos = await getVentasDelDia(seleccionado.id, dia);
  const enlace = (d: string) => `/dashboard/ventas?restauranteId=${seleccionado.id}&dia=${d}`;
  const enlacePagina = (p: number) => `${enlace(dia)}&pagina=${p}`;

  const totalVentas = datos?.ventas.length ?? 0;
  const paginas = Math.max(1, Math.ceil(totalVentas / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Math.floor(Number(paginaParam)) || 1));
  const desde = (pagina - 1) * POR_PAGINA;
  const ventasPagina = datos?.ventas.slice(desde, desde + POR_PAGINA) ?? [];
  const facturacion = (await estadoFacturacion(seleccionado.id)).conectada;
  const idsPagina = ventasPagina.map(v => v.id);
  const [facturas, notas, pendientesGlobal] = await Promise.all([
    getFacturasDeVentas(idsPagina),
    getNotasDeVentas(idsPagina),
    getPendientesFacturaGlobal(seleccionado.id, dia),
  ]);

  const resumen = datos?.resumen;
  const promedio = resumen && resumen.num_ventas > 0 ? resumen.total / resumen.num_ventas : 0;
  const porMetodo = Object.entries(resumen?.por_metodo ?? {}).sort((a, b) => b[1] - a[1]);
  const porTipo = resumen?.por_tipo ?? {};

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="ventas">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              Ventas ·
              {' '}
              {seleccionado.nombre}
            </h1>
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {nombreDia(dia)}
              {dia === hoy && ' (hoy)'}
              {' · de 5:00 a. m. a 4:59 a. m.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="icon" aria-label="Día anterior">
              {/* Se precarga completo: al tocar la flecha el día ya está listo */}
              <Link href={enlace(sumarDias(dia, -1))} prefetch><ChevronLeft className="size-4" /></Link>
            </Button>
            <SelectorDia key={dia} restauranteId={seleccionado.id} dia={dia} max={hoy} />
            {dia < hoy
              ? (
                  <Button asChild variant="outline" size="icon" aria-label="Día siguiente">
                    {/* Hoy no se precarga: las ventas cambian a cada rato y se vería algo viejo */}
                    <Link href={enlace(sumarDias(dia, 1))} prefetch={sumarDias(dia, 1) === hoy ? null : true}><ChevronRight className="size-4" /></Link>
                  </Button>
                )
              : (
                  <Button variant="outline" size="icon" disabled aria-label="Día siguiente">
                    <ChevronRight className="size-4" />
                  </Button>
                )}
            {dia !== hoy && (
              <Button asChild variant="outline">
                <Link href={enlace(hoy)}>Hoy</Link>
              </Button>
            )}
            {pendientesGlobal && (
              <FacturaGlobal
                key={`${dia}-${pendientesGlobal.ventas.length}`}
                restauranteId={seleccionado.id}
                dia={dia}
                ventas={pendientesGlobal.ventas.length}
                total={Number(pendientesGlobal.total)}
                activa={facturacion}
              />
            )}
            <Button asChild variant="outline" className="gap-2">
              <Link href={`/dashboard/reportes?restauranteId=${seleccionado.id}&anio=${dia.slice(0, 4)}`}>
                <BarChart3 className="size-4" />
                Reporte por mes
              </Link>
            </Button>
            <Button asChild className="gap-2">
              <a href={`/api/ventas/exportar?restauranteId=${seleccionado.id}&dia=${dia}`} download>
                <Download className="size-4" />
                Exportar a Excel
              </a>
            </Button>
          </div>
        </div>

        {!datos
          ? <p className="text-sm text-destructive">No se pudieron cargar las ventas. Recarga la página.</p>
          : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Dato titulo="Total vendido" valor={formatearPesos(resumen?.total)} />
                  <Dato
                    titulo="Ventas"
                    valor={String(resumen?.num_ventas ?? 0)}
                    detalle={(
                      <>
                        Promedio por venta
                        {' '}
                        {formatearPesos(promedio)}
                        {resumen?.anuladas?.num
                          ? <span className="block text-destructive">{`${resumen.anuladas.num} anulada${resumen.anuladas.num === 1 ? '' : 's'} (${formatearPesos(resumen.anuladas.total)}) no suman`}</span>
                          : null}
                      </>
                    )}
                  />
                  <Dato
                    titulo="Por método de pago"
                    valor={porMetodo.length ? '' : formatearPesos(0)}
                    detalle={porMetodo.length > 0 && (
                      <div className="flex flex-col gap-0.5 text-foreground">
                        {porMetodo.map(([metodo, total]) => (
                          <div key={metodo} className="flex justify-between gap-2">
                            <span className="text-muted-foreground">{nombreMetodoPago(metodo)}</span>
                            <span className="font-medium tabular-nums">{formatearPesos(total)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  />
                  <Dato
                    titulo="Mesas / domicilios"
                    valor={`${porTipo.MESA?.num ?? 0} / ${porTipo.DOMICILIO?.num ?? 0}`}
                    detalle={(
                      <>
                        {formatearPesos(porTipo.MESA?.total)}
                        {' en mesas · '}
                        {formatearPesos(porTipo.DOMICILIO?.total)}
                        {' en domicilios'}
                      </>
                    )}
                  />
                </div>

                <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
                  <Card>
                    <CardHeader>
                      <CardTitle>Ventas del día</CardTitle>
                      <CardDescription>Toca una venta para ver qué se vendió.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <ListaVentas restauranteId={seleccionado.id} ventas={ventasPagina} facturas={facturas} notas={notas} facturacion={facturacion} />
                      {paginas > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="text-muted-foreground tabular-nums">
                            {`Ventas ${desde + 1}–${desde + ventasPagina.length} de ${totalVentas}`}
                          </span>
                          <div className="flex items-center gap-1">
                            {pagina > 1
                              ? (
                                  <Button asChild variant="outline" size="sm">
                                    <Link href={enlacePagina(pagina - 1)} scroll={false}>
                                      <ChevronLeft className="size-4" />
                                      Anterior
                                    </Link>
                                  </Button>
                                )
                              : (
                                  <Button variant="outline" size="sm" disabled>
                                    <ChevronLeft className="size-4" />
                                    Anterior
                                  </Button>
                                )}
                            {Array.from({ length: paginas }, (_, i) => i + 1).map(p => (
                              <Button key={p} asChild variant={p === pagina ? 'default' : 'ghost'} size="sm" className="w-9 tabular-nums">
                                <Link href={enlacePagina(p)} scroll={false} aria-current={p === pagina ? 'page' : undefined}>{p}</Link>
                              </Button>
                            ))}
                            {pagina < paginas
                              ? (
                                  <Button asChild variant="outline" size="sm">
                                    <Link href={enlacePagina(pagina + 1)} scroll={false}>
                                      Siguiente
                                      <ChevronRight className="size-4" />
                                    </Link>
                                  </Button>
                                )
                              : (
                                  <Button variant="outline" size="sm" disabled>
                                    Siguiente
                                    <ChevronRight className="size-4" />
                                  </Button>
                                )}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                  <Card className="self-start">
                    <CardHeader>
                      <CardTitle>Más vendidos</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <MasVendidos productos={datos.productos} />
                    </CardContent>
                  </Card>
                </div>
              </>
            )}
      </div>
    </DashboardShell>
  );
}
