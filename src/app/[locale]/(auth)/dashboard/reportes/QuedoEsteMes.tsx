import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getGastosEntre } from '@/services/gastos.service';
import { getVentasContables } from '@/services/reportes.service';
import { nombreCategoria } from '@/utils/CategoriaGasto';
import { formatearPesos } from '@/utils/Moneda';
import { resolverPeriodo } from '@/utils/PeriodoGastos';
import { calcularResumenMes } from '@/utils/ResumenMes';

/** Desde cuántos días incompletos vale la pena avisar (un domingo cerrado con un gasto suelto no) */
const DIAS_AVISO = 3;

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** «Esto te quedó este mes»: ventas menos gastos del negocio. */
export async function QuedoEsteMes({ restauranteId, mes, hoy }: { restauranteId: number; mes: string; hoy: string }) {
  const rango = resolverPeriodo({ periodo: 'mes', fecha: `${mes}-01` }, hoy);
  const enCurso = mes === hoy.slice(0, 7);
  const [ventas, { gastos, incompleto }] = await Promise.all([
    getVentasContables(restauranteId, rango.desde, rango.hasta),
    getGastosEntre(restauranteId, rango.desde, rango.hasta),
  ]);
  const enlace = (dia: string) => `/dashboard/reportes?restauranteId=${restauranteId}&anio=${dia.slice(0, 4)}&mes=${dia.slice(0, 7)}`;
  const enlaceGastos = `/dashboard/gastos?restauranteId=${restauranteId}&mes=${mes}`;
  const r = ventas && !incompleto ? calcularResumenMes(ventas, gastos) : null;
  // Con días de gastos sin sus ventas, la resta da una pérdida que no existió: se avisa en vez de mostrarla
  const faltanVentas = r ? r.diasSinVentas >= DIAS_AVISO : false;
  const sinDatos = r && r.vendido === 0 && r.gastos === 0 && r.personales === 0;

  return (
    <Card className="py-6">
      <CardHeader>
        <CardTitle>{enCurso ? 'Esto te ha quedado este mes' : 'Esto te quedó este mes'}</CardTitle>
        <CardDescription className="first-letter:uppercase">{enCurso ? `${rango.titulo}, hasta hoy` : rango.titulo}</CardDescription>
        <CardAction className="flex gap-2">
          <Button asChild variant="outline" size="icon" aria-label="Mes anterior">
            <Link href={enlace(rango.anterior)} scroll={false}><ChevronLeft className="size-4" /></Link>
          </Button>
          {rango.siguiente
            ? (
                <Button asChild variant="outline" size="icon" aria-label="Mes siguiente">
                  <Link href={enlace(rango.siguiente)} scroll={false}><ChevronRight className="size-4" /></Link>
                </Button>
              )
            : <Button variant="outline" size="icon" disabled aria-label="Mes siguiente"><ChevronRight className="size-4" /></Button>}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!r && <p className="text-sm text-destructive">No se pudieron cargar las ventas o los gastos. Recarga la página.</p>}
        {sinDatos && <p className="text-sm text-muted-foreground">No hay ventas ni gastos en este mes.</p>}
        {r && !sinDatos && (
          <>
            {r.vendido === 0
              ? <Aviso>Hay gastos, pero ninguna venta en la app este mes: no se puede calcular cuánto te quedó.</Aviso>
              : r.gastos > 0 && !faltanVentas && (
                <p className={`text-4xl font-bold tabular-nums ${r.quedo < 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {formatearPesos(r.quedo)}
                </p>
              )}
            <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
              <dt>Vendiste</dt>
              <dd className="text-right font-medium">{formatearPesos(r.vendido)}</dd>
              <dt>Gastos del negocio</dt>
              <dd className="text-right font-medium">{r.gastos > 0 ? `− ${formatearPesos(r.gastos)}` : formatearPesos(0)}</dd>
              {r.porCategoria.map(c => (
                <div key={c.categoria ?? 'sin-tipo'} className="col-span-2 grid grid-cols-subgrid text-muted-foreground">
                  <dt className="pl-4">{nombreCategoria(c.categoria)}</dt>
                  <dd className="text-right">{formatearPesos(c.monto)}</dd>
                </div>
              ))}
            </dl>
            {r.personales > 0 && (
              <p className="text-sm">
                {`Aparte sacaste ${formatearPesos(r.personales)} para gastos personales.`}
              </p>
            )}
            {r.vendido > 0 && r.gastos === 0 && (
              <Aviso>
                {'No hay gastos del negocio anotados: esto es lo que vendiste, no lo que te quedó. '}
                <Link href={enlaceGastos} className="font-medium underline underline-offset-4">Anotar gastos</Link>
              </Aviso>
            )}
            {r.vendido > 0 && r.gastos > 0 && !faltanVentas && r.diasSinGastos >= DIAS_AVISO && (
              <Aviso>
                {`Hay ${r.diasSinGastos} días con ventas y sin gastos anotados: puede que te haya quedado menos. `}
                <Link href={enlaceGastos} className="font-medium underline underline-offset-4">Revisar gastos</Link>
              </Aviso>
            )}
            {r.vendido > 0 && faltanVentas && (
              <Aviso>{`Todavía no se puede calcular cuánto te quedó: hay ${r.diasSinVentas} días con gastos y sin ventas en la app.`}</Aviso>
            )}
            <p className="text-xs text-muted-foreground">
              Ventas menos los gastos anotados. No descuenta los impuestos por pagar ni lo que falte por anotar.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
