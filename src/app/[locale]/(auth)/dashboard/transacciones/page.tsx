import type { Cuenta, Transaccion } from './TransaccionesLocal';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { getBaseUrl } from '@/utils/Helpers';
import { formatearPesos } from '@/utils/Moneda';
import { CuentasLocal, ImportarExtracto, TablaTransacciones } from './TransaccionesLocal';

export const dynamic = 'force-dynamic';

const POR_PAGINA = 200;

function hoyBogota() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function haceDias(dias: number) {
  const d = new Date(`${hoyBogota()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

type FilaCuadre = { dia: string; ventas_nequi: number; num_ventas: number; ingresos_nequi: number; num_ingresos: number };

export default async function TransaccionesPage({
  searchParams,
}: {
  searchParams: Promise<{ restauranteId?: string; cuenta?: string; desde?: string; hasta?: string; q?: string }>;
}) {
  const params = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(params.restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }
  if (seleccionado.rol !== 'admin') {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="transacciones">
        <p className="p-6 text-sm">Solo el administrador del local ve las transacciones de las cuentas.</p>
      </DashboardShell>
    );
  }

  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  const desde = fecha.test(params.desde ?? '') ? params.desde! : haceDias(30);
  const hasta = fecha.test(params.hasta ?? '') ? params.hasta! : hoyBogota();
  const cuentaId = Number(params.cuenta) || null;
  const texto = (params.q ?? '').trim().replace(/[%,()*]/g, '');

  const supabase = await createClient();
  let consulta = supabase
    .from('transaccion_bancaria')
    .select('id, cuenta_id, fecha, hora, descripcion, contraparte, valor, saldo, referencia, origen')
    .eq('restaurante_id', seleccionado.id)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: false })
    .order('hora', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false })
    .limit(POR_PAGINA);
  if (cuentaId) {
    consulta = consulta.eq('cuenta_id', cuentaId);
  }
  if (texto) {
    consulta = consulta.or(`descripcion.ilike.%${texto}%,contraparte.ilike.%${texto}%,referencia.ilike.%${texto}%`);
  }

  const [{ data: cuentas }, { data: transacciones, error }, { data: cuadre }] = await Promise.all([
    supabase.from('cuenta_bancaria').select('id, entidad, numero, titular, activa, aviso_conectado_en, ultimo_aviso_en, ultimo_aviso_texto').eq('restaurante_id', seleccionado.id).order('id'),
    consulta,
    supabase.rpc('cuadre_nequi', { p_restaurante_id: seleccionado.id, p_desde: desde, p_hasta: hasta }),
  ]);
  if (error) {
    console.error('❌ [transacciones]', error);
  }
  const lista = (transacciones ?? []) as Transaccion[];
  const entradas = lista.filter(t => t.valor > 0).reduce((s, t) => s + Number(t.valor), 0);
  const salidas = lista.filter(t => t.valor < 0).reduce((s, t) => s + Number(t.valor), 0);
  const filasCuadre = ((cuadre ?? []) as FilaCuadre[]).filter(f => f.num_ingresos > 0);

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="transacciones">
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <Card>
          <CardHeader>
            <CardTitle>Cuentas del local</CardTitle>
            <CardDescription>Las cuentas a las que pagan los clientes. Con el celular conectado, cada pago que llega aparece al instante; el extracto mensual lo confirma.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <CuentasLocal restauranteId={seleccionado.id} cuentas={(cuentas ?? []) as Cuenta[]} urlAviso={`${getBaseUrl()}/api/transacciones/aviso`} />
            {(cuentas ?? []).length > 0 && <ImportarExtracto restauranteId={seleccionado.id} cuentas={(cuentas ?? []) as Cuenta[]} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transacciones</CardTitle>
            <CardDescription>
              {`Del ${desde} al ${hasta}: entró ${formatearPesos(entradas)} y salió ${formatearPesos(Math.abs(salidas))}${lista.length === POR_PAGINA ? ` (se muestran los ${POR_PAGINA} más recientes)` : ''}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="mb-4 grid gap-2 sm:grid-cols-5 sm:items-end" method="get">
              <input type="hidden" name="restauranteId" value={seleccionado.id} />
              <label className="flex flex-col gap-1 text-sm">
                Cuenta
                <select name="cuenta" defaultValue={cuentaId ?? ''} className="h-9 rounded-md border bg-background px-2">
                  <option value="">Todas</option>
                  {(cuentas ?? []).map(c => <option key={c.id} value={c.id}>{`${c.entidad.charAt(0).toUpperCase()}${c.entidad.slice(1)} ${c.numero}`}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Desde
                <input type="date" name="desde" defaultValue={desde} className="h-9 rounded-md border bg-background px-2" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Hasta
                <input type="date" name="hasta" defaultValue={hasta} className="h-9 rounded-md border bg-background px-2" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Buscar
                <input name="q" defaultValue={texto} placeholder="Nombre o referencia" className="h-9 rounded-md border bg-background px-2" />
              </label>
              <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">Filtrar</button>
            </form>
            <TablaTransacciones transacciones={lista} cuentas={(cuentas ?? []) as Cuenta[]} />
          </CardContent>
        </Card>

        {filasCuadre.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Cuadre de Nequi</CardTitle>
              <CardDescription>Por día de trabajo: lo cobrado por Nequi en Kuenta contra lo que entró a las cuentas Nequi. Solo días con extracto cargado.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3">Día</th>
                    <th className="py-2 pr-3 text-right">Ventas Nequi en Kuenta</th>
                    <th className="py-2 pr-3 text-right">Entró a Nequi</th>
                    <th className="py-2 text-right">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {filasCuadre.map((f) => {
                    const dif = Number(f.ingresos_nequi) - Number(f.ventas_nequi);
                    return (
                      <tr key={f.dia} className="border-b last:border-0">
                        <td className="py-2 pr-3">{f.dia}</td>
                        <td className="py-2 pr-3 text-right">{`${formatearPesos(Number(f.ventas_nequi))} (${f.num_ventas})`}</td>
                        <td className="py-2 pr-3 text-right">{`${formatearPesos(Number(f.ingresos_nequi))} (${f.num_ingresos})`}</td>
                        <td className={`py-2 text-right ${Math.abs(dif) < 1 ? 'text-emerald-600' : dif < 0 ? 'text-destructive' : 'text-amber-600'}`}>
                          {Math.abs(dif) < 1 ? 'Cuadra' : formatearPesos(dif)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted-foreground">Negativo: se registró en Kuenta como Nequi pero no aparece en la cuenta. Positivo: entró a Nequi más de lo registrado (otros ingresos o ventas marcadas como efectivo).</p>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardShell>
  );
}
