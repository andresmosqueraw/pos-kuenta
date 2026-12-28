import type { Empleado } from './AccionesNomina';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { formatearPesos } from '@/utils/Moneda';
import { empleadoDeConcepto, nombreEnTurno, normalizarNombre } from '@/utils/VinculoGastos';
import { CambiarActivo, EliminarPago, FormEmpleado, NOMBRE_FRECUENCIA, PagarEmpleado } from './AccionesNomina';

type Pago = { id: number; dia: string; concepto: string; monto: number; proveedor: string | null; empleado_id: number | null; origen: string };

const POR_CONSULTA = 1000;

const ORIGEN_PAGO: Record<string, string> = { nomina: 'Nómina', libreta: 'Libreta', factura: 'Factura', manual: 'Gastos' };

const fechaCorta = (dia: string) =>
  new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

const nombreMes = (mes: string) =>
  new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC', month: 'long' });

export default async function NominaPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string }>;
}) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }

  if (seleccionado.rol !== 'admin') {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="nomina">
        <div className="p-6 text-sm text-muted-foreground">Solo el administrador del local puede ver la nómina.</div>
      </DashboardShell>
    );
  }

  const hoy = diaTrabajo(new Date());
  const mes = hoy.slice(0, 7);
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const mesAnterior = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;

  const supabase = await createClient();
  // Pagos hechos aquí y gastos de nómina importados de la libreta o anotados en Gastos
  const leerPagos = async () => {
    const todos: Pago[] = [];
    for (let pagina = 0; pagina < 10; pagina++) {
      const { data, error } = await supabase
        .from('gasto')
        .select('id, dia, concepto, monto, proveedor, empleado_id, origen')
        .eq('restaurante_id', seleccionado.id)
        .or('origen.eq.nomina,categoria.eq.nomina')
        .order('dia', { ascending: false })
        .order('id', { ascending: false })
        .range(pagina * POR_CONSULTA, (pagina + 1) * POR_CONSULTA - 1);
      if (error) {
        console.error('❌ [nomina] pagos:', error);
        break;
      }
      todos.push(...(data as Pago[]));
      if (data.length < POR_CONSULTA) {
        break;
      }
    }
    return todos;
  };
  const [{ data: empleados }, pagos] = await Promise.all([
    supabase
      .from('empleado')
      .select('id, nombre, documento, cargo, telefono, pago, frecuencia, activo')
      .eq('restaurante_id', seleccionado.id)
      .order('activo', { ascending: false })
      .order('nombre'),
    leerPagos(),
  ]);

  const lista = (empleados ?? []) as Empleado[];
  const porId = new Map(lista.map(e => [e.id, e]));
  const listaPagos = pagos.map((p) => {
    // "T. Adriana" de la libreta se asocia al empleado que se llama así
    const empleado = (p.empleado_id !== null ? porId.get(p.empleado_id) : null) ?? empleadoDeConcepto(p.concepto, lista);
    const persona = empleado?.nombre ?? p.proveedor ?? nombreEnTurno(p.concepto);
    return { ...p, monto: Number(p.monto), empleado_id: empleado?.id ?? null, persona };
  });
  // Nombres de la libreta que no están entre los empleados, para que se puedan registrar
  const sinRegistrar = new Map<string, { nombre: string; veces: number }>();
  for (const p of listaPagos) {
    if (p.empleado_id === null && p.origen !== 'nomina' && p.persona) {
      const k = normalizarNombre(p.persona);
      const a = sinRegistrar.get(k) ?? { nombre: p.persona, veces: 0 };
      a.veces++;
      sinRegistrar.set(k, a);
    }
  }
  const nombresSinRegistrar = [...sinRegistrar.values()].sort((a, b) => b.veces - a.veces);
  const totalMes = listaPagos.filter(p => p.dia.startsWith(mes)).reduce((s, p) => s + p.monto, 0);
  const totalMesAnterior = listaPagos.filter(p => p.dia.startsWith(mesAnterior)).reduce((s, p) => s + p.monto, 0);
  const porEmpleado = new Map<number, { mes: number; ultimo: string | null }>();
  for (const p of listaPagos) {
    if (p.empleado_id === null) {
      continue;
    }
    const e = porEmpleado.get(p.empleado_id) ?? { mes: 0, ultimo: null };
    if (p.dia.startsWith(mes)) {
      e.mes += p.monto;
    }
    e.ultimo = e.ultimo && e.ultimo > p.dia ? e.ultimo : p.dia;
    porEmpleado.set(p.empleado_id, e);
  }
  const activos = lista.filter(e => e.activo);
  const retirados = lista.filter(e => !e.activo);

  const filaEmpleado = (e: Empleado) => {
    const resumen = porEmpleado.get(e.id);
    return (
      <tr key={e.id} className={`border-b last:border-0 ${e.activo ? '' : 'text-muted-foreground'}`}>
        <td className="py-2 pr-3">
          <span className="font-medium">{e.nombre}</span>
          <div className="text-xs text-muted-foreground">{[e.cargo, e.documento && `C.C. ${e.documento}`, e.telefono].filter(Boolean).join(' · ')}</div>
        </td>
        <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
          {e.pago ? `${formatearPesos(e.pago)} ${NOMBRE_FRECUENCIA[e.frecuencia]}` : '—'}
        </td>
        <td className="py-2 pr-3 whitespace-nowrap">{resumen?.ultimo ? fechaCorta(resumen.ultimo) : '—'}</td>
        <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{resumen?.mes ? formatearPesos(resumen.mes) : '—'}</td>
        <td className="py-2 text-right whitespace-nowrap">
          {e.activo && <PagarEmpleado restauranteId={seleccionado.id} empleado={e} hoy={hoy} />}
          <FormEmpleado restauranteId={seleccionado.id} empleado={e} />
          <CambiarActivo restauranteId={seleccionado.id} empleado={e} />
        </td>
      </tr>
    );
  };

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="nomina">
      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              Nómina ·
              {' '}
              {seleccionado.nombre}
            </h1>
            <p className="text-sm text-muted-foreground">Empleados y lo que se les paga. Cada pago queda también en Gastos, y los turnos de la libreta aparecen aquí.</p>
          </div>
          <FormEmpleado restauranteId={seleccionado.id} />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{`Pagado en ${nombreMes(mes)}`}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{formatearPesos(totalMes)}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{`Pagado en ${nombreMes(mesAnterior)}`}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{formatearPesos(totalMesAnterior)}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Empleados activos</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{activos.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Empleados</CardTitle>
            <CardDescription>
              Con «Pagar» se anota lo que se le pagó a cada uno. Los turnos de la libreta («T. Adriana») se suman al empleado que se llama así.
              {nombresSinRegistrar.length > 0 && (
                <span className="mt-1 block">
                  {`En la libreta hay turnos de personas que no están registradas: ${nombresSinRegistrar.slice(0, 12).map(n => `${n.nombre} (${n.veces})`).join(', ')}${nombresSinRegistrar.length > 12 ? '…' : ''}. Regístralas con «Nuevo empleado» para ver lo que se les ha pagado.`}
                </span>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {lista.length === 0
              ? <p className="text-sm text-muted-foreground">Todavía no hay empleados. Agrégalos con «Nuevo empleado».</p>
              : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Empleado</th>
                          <th className="py-2 pr-3 font-medium">Pago acordado</th>
                          <th className="py-2 pr-3 font-medium">Último pago</th>
                          <th className="py-2 pr-3 text-right font-medium">{`Pagado en ${nombreMes(mes)}`}</th>
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {activos.map(filaEmpleado)}
                        {retirados.length > 0 && (
                          <tr>
                            <td colSpan={5} className="pt-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Ya no trabajan aquí</td>
                          </tr>
                        )}
                        {retirados.map(filaEmpleado)}
                      </tbody>
                    </table>
                  </div>
                )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pagos</CardTitle>
            <CardDescription>Los últimos 50 pagos de nómina: los hechos aquí y los turnos importados de la libreta o anotados en Gastos.</CardDescription>
          </CardHeader>
          <CardContent>
            {listaPagos.length === 0
              ? <p className="text-sm text-muted-foreground">Todavía no hay pagos de nómina.</p>
              : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Fecha</th>
                          <th className="py-2 pr-3 font-medium">Empleado</th>
                          <th className="py-2 pr-3 font-medium">Detalle</th>
                          <th className="py-2 pr-3 font-medium">Origen</th>
                          <th className="py-2 pr-3 text-right font-medium">Valor</th>
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {listaPagos.slice(0, 50).map(p => (
                          <tr key={p.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 whitespace-nowrap">{fechaCorta(p.dia)}</td>
                            <td className="py-2 pr-3 font-medium">{p.persona ?? <span className="font-normal text-muted-foreground">Varios</span>}</td>
                            <td className="py-2 pr-3 text-muted-foreground">{p.concepto.replace(/^Nómina( · )?/, '') || '—'}</td>
                            <td className="py-2 pr-3 text-xs text-muted-foreground">{ORIGEN_PAGO[p.origen] ?? p.origen}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{formatearPesos(p.monto)}</td>
                            <td className="py-2 text-right">
                              {/* Los de la libreta se corrigen en Gastos */}
                              {p.origen === 'nomina' && <EliminarPago restauranteId={seleccionado.id} id={p.id} texto={`de ${formatearPesos(p.monto)} a ${p.persona ?? 'empleado'}`} />}
                            </td>
                          </tr>
                        ))}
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
