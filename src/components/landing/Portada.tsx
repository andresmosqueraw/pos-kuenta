import { ArrowRight, Camera, Check, FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { formatearPesos } from '@/utils/Moneda';
import { WhatsApp } from './WhatsApp';

const VENTAS = [
  { dia: '01/12', metodo: 'Efectivo', total: 612_000 },
  { dia: '02/12', metodo: 'Nequi', total: 584_500 },
  { dia: '03/12', metodo: 'Efectivo', total: 701_000 },
  { dia: '04/12', metodo: 'Tarjeta', total: 655_300 },
];

const LIBRETA = [
  { concepto: 'Pollo', monto: 185_000 },
  { concepto: 'Verduras', monto: 64_000 },
  { concepto: 'Gas', monto: 92_000 },
];

const tarjeta = 'rounded-2xl bg-white text-[#1b1310] shadow-2xl shadow-black/50';

/** Piezas de la app con datos de ejemplo, sueltas y giradas */
function Collage() {
  return (
    <div className="relative mx-auto mt-14 w-full max-w-5xl md:h-[460px]" role="img" aria-label="Ejemplo de la app: la libreta leída desde una foto, el Excel del mes y lo que le quedó al local">
      <div aria-hidden="true" className="flex flex-col items-center md:block">
        <div className={`${tarjeta} relative z-10 -mb-1 w-60 -rotate-6 self-start p-5 md:absolute md:top-16 md:left-0 md:mb-0`}>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Camera className="size-4 text-[#b4571f]" />
            Foto de la libreta
          </div>
          <div className="mt-4 divide-y divide-dashed divide-black/15 text-sm">
            {LIBRETA.map(g => (
              <div key={g.concepto} className="flex justify-between py-2">
                <span>{g.concepto}</span>
                <span className="tabular-nums">{formatearPesos(g.monto)}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900">
            <Check className="size-3.5" />
            3 gastos leídos
          </p>
        </div>

        <div className={`${tarjeta} w-full max-w-lg overflow-hidden md:absolute md:top-0 md:left-1/2 md:-translate-x-1/2`}>
          <div className="flex items-center gap-2 border-b border-black/10 px-5 py-4 text-sm font-semibold">
            <FileSpreadsheet className="size-4 text-emerald-700" />
            contabilidad-diciembre.xlsx
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-black/[0.04] text-xs text-black/60">
              <tr>
                <th className="px-5 py-2.5 font-medium">Día</th>
                <th className="px-3 py-2.5 font-medium">Pago</th>
                <th className="px-5 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {VENTAS.map(v => (
                <tr key={v.dia}>
                  <td className="px-5 py-3 tabular-nums">{v.dia}</td>
                  <td className="px-3 py-3">{v.metodo}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatearPesos(v.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex gap-1 overflow-hidden border-t border-black/10 bg-black/[0.03] px-3 pt-2 pb-16 text-xs whitespace-nowrap md:pb-24">
            <span className="rounded-t bg-white px-3 py-1.5 font-medium">Ventas</span>
            <span className="px-3 py-1.5 text-black/60">Resumen diario</span>
            <span className="px-3 py-1.5 text-black/60">Gastos</span>
            <span className="px-3 py-1.5 text-black/60">Cuentas</span>
          </div>
        </div>

        <div className="relative z-10 -mt-10 w-64 rotate-3 self-end rounded-2xl bg-[#e78a53] p-5 text-[#1b1310] shadow-2xl shadow-black/50 md:absolute md:right-4 md:bottom-4 md:mt-0 md:w-72">
          <p className="text-sm font-medium">Esto te quedó este mes</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{formatearPesos(4_820_000)}</p>
          <div className="mt-4 space-y-1 text-sm">
            <div className="flex justify-between">
              <span>Vendiste</span>
              <span className="tabular-nums">{formatearPesos(18_200_000)}</span>
            </div>
            <div className="flex justify-between">
              <span>Gastos</span>
              <span className="tabular-nums">{formatearPesos(13_380_000)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Portada() {
  return (
    <section className="overflow-hidden px-5 pt-16 pb-24 md:pt-24">
      <div className="mx-auto max-w-3xl text-center">
        <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance text-white md:text-6xl">
          El mes de cada restaurante, en un solo Excel
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-pretty text-white/70">
          Kuenta es el punto de venta que tus clientes usan en la caja. Tú entras y descargas ventas, gastos y facturas ya ordenados, sin perseguir libretas.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-5 sm:flex-row sm:gap-7">
          <Link
            href="/sign-up"
            className="inline-flex items-center gap-3 rounded-xl bg-[#e78a53] px-6 py-3.5 font-semibold text-[#1b1310] transition-colors hover:bg-[#f09a66] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e78a53]"
          >
            Probar 14 días gratis
            <ArrowRight className="size-5" />
          </Link>
          <WhatsApp className="py-2 text-white/80 hover:text-white">Hablar por WhatsApp</WhatsApp>
        </div>
      </div>
      <Collage />
      <p className="mt-8 text-center text-xs text-white/50">Los datos de estas imágenes son un ejemplo.</p>
    </section>
  );
}
