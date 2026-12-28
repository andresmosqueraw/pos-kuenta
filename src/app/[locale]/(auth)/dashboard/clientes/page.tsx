import type { ClienteGuardado } from '@/services/factura-electronica.service';
import { Search } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { TIPOS_DOCUMENTO } from '@/utils/FacturaElectronica';
import { formatearPesos } from '@/utils/Moneda';
import { EliminarCliente, FormCliente } from './AccionesCliente';

const nombreDocumento = (codigo: string) => (codigo === '31' ? 'NIT' : TIPOS_DOCUMENTO.find(t => t.codigo === codigo)?.nombre.replace('Cédula de ciudadanía', 'C.C.') ?? codigo);

export default async function ClientesPage({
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
    .from('cliente_factura')
    .select('id, documento, numero, nombre, correo, direccion, telefono')
    .eq('restaurante_id', seleccionado.id)
    .order('nombre');
  if (texto) {
    consulta = consulta.or(`numero.ilike.${texto}%,nombre.ilike.%${texto}%`);
  }
  const [{ data: clientes }, { data: facturas }] = await Promise.all([
    consulta,
    supabase
      .from('factura_electronica')
      .select('cliente, total, creado_en')
      .eq('restaurante_id', seleccionado.id)
      .eq('estado', 'emitida'),
  ]);

  // Cuántas facturas y cuánto se le ha facturado a cada cliente
  const compras = new Map<string, { facturas: number; total: number; ultima: string }>();
  for (const f of facturas ?? []) {
    const c = f.cliente as { tipo: string; documento?: string; numero?: string };
    if (c.tipo !== 'cliente' || !c.numero) {
      continue;
    }
    const clave = `${c.documento}-${c.numero}`;
    const a = compras.get(clave) ?? { facturas: 0, total: 0, ultima: '' };
    a.facturas += 1;
    a.total += Number(f.total ?? 0);
    a.ultima = f.creado_en > a.ultima ? f.creado_en : a.ultima;
    compras.set(clave, a);
  }
  const lista = (clientes ?? []) as ClienteGuardado[];

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="clientes">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              Clientes ·
              {' '}
              {seleccionado.nombre}
            </h1>
            <p className="text-sm text-muted-foreground">Los clientes que piden factura electrónica. Al facturar se buscan por cédula/NIT o nombre, y los nuevos se guardan solos.</p>
          </div>
          <FormCliente restauranteId={seleccionado.id} />
        </div>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{`${lista.length} ${lista.length === 1 ? 'cliente' : 'clientes'}${texto ? ` con «${texto}»` : ''}`}</CardTitle>
              <CardDescription>Cédula, NIT, nombre y correo para la factura.</CardDescription>
            </div>
            <form method="get" className="flex items-center gap-2">
              <input type="hidden" name="restauranteId" value={seleccionado.id} />
              <Input name="q" defaultValue={q ?? ''} placeholder="Buscar por nombre o documento" className="w-64" />
              <Button type="submit" variant="outline" size="icon" aria-label="Buscar"><Search className="size-4" /></Button>
            </form>
          </CardHeader>
          <CardContent>
            {lista.length === 0
              ? <p className="text-sm text-muted-foreground">{texto ? 'Ningún cliente coincide.' : 'Todavía no hay clientes. Se guardan solos al hacer una factura electrónica a nombre de alguien.'}</p>
              : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Nombre</th>
                          <th className="py-2 pr-3 font-medium">Documento</th>
                          <th className="py-2 pr-3 font-medium">Contacto</th>
                          <th className="py-2 pr-3 text-right font-medium">Facturado</th>
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map((c) => {
                          const compra = compras.get(`${c.documento}-${c.numero}`);
                          return (
                            <tr key={c.id} className="border-b last:border-0">
                              <td className="py-2 pr-3 font-medium">{c.nombre}</td>
                              <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{`${nombreDocumento(c.documento)} ${c.numero}`}</td>
                              <td className="py-2 pr-3 text-muted-foreground">
                                {[c.correo, c.telefono, c.direccion].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                                {compra ? `${formatearPesos(compra.total)} · ${compra.facturas} ${compra.facturas === 1 ? 'factura' : 'facturas'}` : '—'}
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <FormCliente restauranteId={seleccionado.id} cliente={c} />
                                <EliminarCliente restauranteId={seleccionado.id} id={c.id} nombre={c.nombre} />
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
      </div>
    </DashboardShell>
  );
}
