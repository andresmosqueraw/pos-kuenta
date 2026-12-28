import type { Proveedor } from './AccionesProveedor';
import { Search } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { formatearPesos } from '@/utils/Moneda';
import { normalizarNombre, proveedorDeGasto } from '@/utils/VinculoGastos';
import { AgregarDesdeGastos, EliminarProveedor, FormProveedor } from './AccionesProveedor';

const POR_CONSULTA = 1000;

export default async function ProveedoresPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; q?: string }>;
}) {
  const { restauranteId, q } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  const supabase = await createClient();
  const texto = (q ?? '').trim().replace(/[%,()*]/g, '');
  let consulta = supabase
    .from('proveedor')
    .select('id, nombre, nit, telefono, correo, direccion, notas')
    .eq('restaurante_id', seleccionado.id)
    .order('nombre');
  if (texto) {
    consulta = consulta.or(`nombre.ilike.%${texto}%,nit.ilike.${texto}%,notas.ilike.%${texto}%`);
  }
  type GastoLigero = { proveedor: string | null; concepto: string; monto: number; categoria: string | null };
  // Un local puede tener miles de gastos: se leen por partes
  const leerGastos = async () => {
    const todos: GastoLigero[] = [];
    for (let pagina = 0; pagina < 20; pagina++) {
      const { data, error } = await supabase
        .from('gasto')
        .select('proveedor, concepto, monto, categoria')
        .eq('restaurante_id', seleccionado.id)
        .order('id')
        .range(pagina * POR_CONSULTA, (pagina + 1) * POR_CONSULTA - 1);
      if (error) {
        console.error('❌ [proveedores] gastos:', error);
        break;
      }
      todos.push(...(data as GastoLigero[]));
      if (data.length < POR_CONSULTA) {
        break;
      }
    }
    return todos;
  };
  const [{ data: proveedores }, { data: todosLosProveedores }, gastos] = await Promise.all([
    consulta,
    supabase.from('proveedor').select('id, nombre').eq('restaurante_id', seleccionado.id),
    leerGastos(),
  ]);

  // Cuánto se le ha pagado a cada proveedor: gastos con su nombre como proveedor
  // o, en la libreta, con su nombre como concepto ("Fama", "Colandes")
  const pagado = new Map<number, { gastos: number; total: number }>();
  // Conceptos de tipo «Proveedor (insumos)» que no son de ningún proveedor registrado
  const sinRegistrar = new Map<string, { nombre: string; gastos: number; total: number }>();
  for (const g of gastos) {
    if (g.categoria === 'nomina') {
      continue;
    }
    const prov = proveedorDeGasto(g, todosLosProveedores ?? []);
    if (!prov) {
      const nombre = (g.proveedor ?? '').trim() || g.concepto.trim();
      const k = normalizarNombre(nombre);
      if (k && (g.categoria === 'proveedor' || g.proveedor)) {
        const c = sinRegistrar.get(k) ?? { nombre, gastos: 0, total: 0 };
        c.gastos += 1;
        c.total += Number(g.monto ?? 0);
        sinRegistrar.set(k, c);
      }
      continue;
    }
    const a = pagado.get(prov.id) ?? { gastos: 0, total: 0 };
    a.gastos += 1;
    a.total += Number(g.monto ?? 0);
    pagado.set(prov.id, a);
  }
  const lista = (proveedores ?? []) as Proveedor[];
  const candidatos = [...sinRegistrar.values()].sort((a, b) => b.total - a.total).slice(0, 40);

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="proveedores">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              Proveedores ·
              {' '}
              {seleccionado.nombre}
            </h1>
            <p className="text-sm text-muted-foreground">A quién le compra el local. Al anotar un gasto puedes elegir el proveedor de esta lista.</p>
          </div>
          <FormProveedor restauranteId={seleccionado.id} />
        </div>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{`${lista.length} ${lista.length === 1 ? 'proveedor' : 'proveedores'}${texto ? ` con «${texto}»` : ''}`}</CardTitle>
              <CardDescription>Nombre, NIT y contacto. «Pagado en gastos» suma las facturas y los renglones de la libreta que llevan su nombre.</CardDescription>
            </div>
            <form method="get" className="flex items-center gap-2">
              <input type="hidden" name="restauranteId" value={seleccionado.id} />
              <Input name="q" defaultValue={q ?? ''} placeholder="Buscar proveedor" className="w-64" />
              <Button type="submit" variant="outline" size="icon" aria-label="Buscar"><Search className="size-4" /></Button>
            </form>
          </CardHeader>
          <CardContent>
            {lista.length === 0
              ? <p className="text-sm text-muted-foreground">{texto ? 'Ningún proveedor coincide.' : 'Todavía no hay proveedores. Agrégalos con «Nuevo proveedor».'}</p>
              : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Nombre</th>
                          <th className="py-2 pr-3 font-medium">NIT</th>
                          <th className="py-2 pr-3 font-medium">Contacto</th>
                          <th className="py-2 pr-3 text-right font-medium">Pagado en gastos</th>
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map((p) => {
                          const pago = pagado.get(p.id);
                          return (
                            <tr key={p.id} className="border-b last:border-0">
                              <td className="py-2 pr-3">
                                <span className="font-medium">{p.nombre}</span>
                                {p.notas && <div className="text-xs text-muted-foreground">{p.notas}</div>}
                              </td>
                              <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{p.nit ?? '—'}</td>
                              <td className="py-2 pr-3 text-muted-foreground">
                                {[p.telefono, p.correo, p.direccion].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                                {pago ? `${formatearPesos(pago.total)} · ${pago.gastos} ${pago.gastos === 1 ? 'gasto' : 'gastos'}` : '—'}
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <FormProveedor restauranteId={seleccionado.id} proveedor={p} />
                                <EliminarProveedor restauranteId={seleccionado.id} id={p.id} nombre={p.nombre} />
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

        {!texto && candidatos.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Aparecen en gastos pero no están registrados</CardTitle>
              <CardDescription>
                Lo que se anotó como «Proveedor (insumos)» en la libreta o en facturas. Algunos son productos (Pollo, Varios, Plaza) y otros son proveedores: agrega solo los que sean a quién se le compra, y sus gastos anteriores se le suman de una vez.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Como aparece en gastos</th>
                      <th className="py-2 pr-3 text-right font-medium">Veces</th>
                      <th className="py-2 pr-3 text-right font-medium">Total</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {candidatos.map(c => (
                      <tr key={c.nombre} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{c.nombre}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{c.gastos}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{formatearPesos(c.total)}</td>
                        <td className="py-2 text-right"><AgregarDesdeGastos restauranteId={seleccionado.id} nombre={c.nombre} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sinRegistrar.size > candidatos.length && (
                <p className="mt-2 text-xs text-muted-foreground">{`Se muestran los ${candidatos.length} que más suman de ${sinRegistrar.size}.`}</p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardShell>
  );
}
