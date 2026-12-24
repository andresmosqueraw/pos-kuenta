import type { MovimientoInventario, ProductoInventario } from '@/services/inventario.service';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { getInventario, getMovimientosInventario } from '@/services/inventario.service';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { formatearFechaHora, formatearPesos } from '@/utils/Moneda';
import { AjustarExistencia } from './AjustarExistencia';
import { ImportarInventario } from './ImportarInventario';

const POCAS = 3;

const cantidad = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });

const TIPO: Record<MovimientoInventario['tipo'], string> = { importacion: 'Excel', ajuste: 'Ajuste', venta: 'Venta' };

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

function Existencia({ p, editable, restauranteId }: { p: ProductoInventario; editable: boolean; restauranteId: number }) {
  if (editable) {
    return <AjustarExistencia restauranteId={restauranteId} productoId={p.productoId} nombre={p.nombre} stock={p.stock} />;
  }
  return <span className="px-2 tabular-nums">{p.stock === null ? '—' : cantidad(p.stock)}</span>;
}

export default async function InventarioPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string }>;
}) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }
  const esAdmin = seleccionado.rol === 'admin';

  const [productos, movimientos] = await Promise.all([
    getInventario(seleccionado.id),
    getMovimientosInventario(seleccionado.id),
  ]);

  const conInventario = productos.filter(p => p.stock !== null);
  const unidades = conInventario.reduce((s, p) => s + Math.max(0, p.stock ?? 0), 0);
  const valorVenta = conInventario.reduce((s, p) => s + Math.max(0, p.stock ?? 0) * p.precio, 0);
  const conCosto = conInventario.filter(p => p.costo !== null);
  const valorCosto = conCosto.reduce((s, p) => s + Math.max(0, p.stock ?? 0) * (p.costo ?? 0), 0);
  const agotados = conInventario.filter(p => (p.stock ?? 0) <= 0).length;
  const pocas = conInventario.filter(p => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= POCAS).length;
  // Primero los que llevan inventario
  const ordenados = [...conInventario, ...productos.filter(p => p.stock === null)];

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="inventario">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">
            Inventario ·
            {' '}
            {seleccionado.nombre}
          </h1>
          {esAdmin && <ImportarInventario restauranteId={seleccionado.id} />}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dato
            titulo="Unidades en existencia"
            valor={cantidad(unidades)}
            detalle={`${conInventario.length} de ${productos.length} productos llevan inventario`}
          />
          <Dato titulo="Valor a precio de venta" valor={formatearPesos(valorVenta)} />
          <Dato
            titulo="Valor al costo"
            valor={conCosto.length > 0 ? formatearPesos(valorCosto) : '—'}
            detalle={conCosto.length > 0 ? `${conCosto.length} productos con costo` : 'Ningún producto tiene costo todavía'}
          />
          <Dato
            titulo="Agotados"
            valor={String(agotados)}
            detalle={pocas > 0 ? `${pocas} con ${POCAS} o menos` : undefined}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Productos</CardTitle>
              <CardDescription>
                {esAdmin
                  ? 'Toca la existencia para corregirla. Cada venta la descuenta sola.'
                  : 'Cada venta descuenta la existencia sola.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {productos.length === 0
                ? <p className="text-sm text-muted-foreground">Este local no tiene productos.</p>
                : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-left text-xs text-muted-foreground">
                          <tr className="border-b">
                            <th className="py-2 pr-3 font-medium">Producto</th>
                            <th className="hidden py-2 pr-3 font-medium sm:table-cell">Categoría</th>
                            <th className="py-2 pr-3 text-right font-medium">Precio</th>
                            <th className="py-2 pr-3 text-right font-medium">Existencia</th>
                            <th className="py-2 text-right font-medium">Valor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {ordenados.map((p) => {
                            const s = p.stock;
                            return (
                              <tr key={p.productoId}>
                                <td className="py-1.5 pr-3">
                                  {p.nombre}
                                  {s !== null && s <= 0 && <span className="ml-2 rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-600">Agotado</span>}
                                  {s !== null && s > 0 && s <= POCAS && <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700">Pocas</span>}
                                </td>
                                <td className="hidden py-1.5 pr-3 text-muted-foreground sm:table-cell">{p.categoria ?? '—'}</td>
                                <td className="py-1.5 pr-3 text-right tabular-nums">{formatearPesos(p.precio)}</td>
                                <td className={cn('py-1.5 pr-3 text-right', s !== null && s <= 0 && 'text-red-600')}>
                                  <Existencia p={p} editable={esAdmin} restauranteId={seleccionado.id} />
                                </td>
                                <td className="py-1.5 text-right text-muted-foreground tabular-nums">
                                  {s === null ? '—' : formatearPesos(Math.max(0, s) * p.precio)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
            </CardContent>
          </Card>

          <Card className="self-start">
            <CardHeader>
              <CardTitle>Últimos movimientos</CardTitle>
              <CardDescription>Ventas, ajustes e importaciones.</CardDescription>
            </CardHeader>
            <CardContent>
              {movimientos.length === 0
                ? <p className="text-sm text-muted-foreground">Todavía no hay movimientos.</p>
                : (
                    <ul className="divide-y text-sm">
                      {movimientos.map(m => (
                        <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate">{m.nombre}</p>
                            <p className="text-xs text-muted-foreground">
                              {`${TIPO[m.tipo]} · ${formatearFechaHora(m.creadoEn)}${m.nota && m.tipo === 'ajuste' ? ` · ${m.nota}` : ''}`}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className={cn('font-medium', m.cantidad < 0 ? 'text-red-600' : 'text-emerald-600')}>
                              {`${m.cantidad > 0 ? '+' : ''}${cantidad(m.cantidad)}`}
                            </p>
                            {m.stockResultante !== null && <p className="text-xs text-muted-foreground">{`Quedan ${cantidad(m.stockResultante)}`}</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
