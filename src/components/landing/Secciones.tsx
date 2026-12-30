import { Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { formatearPesos } from '@/utils/Moneda';
import { AHORRO_ANUAL, PLANES } from '@/utils/Planes';
import { MENSAJE_MENU, WhatsApp, WHATSAPP_VISIBLE } from './WhatsApp';

const titulo = 'text-3xl font-semibold tracking-tight text-balance text-white md:text-4xl';

const PASOS = [
  { titulo: 'Montamos el local de tu cliente', texto: 'Él crea su cuenta y manda una foto del menú. Le dejamos los platos y las mesas listos, gratis, para que empiece a vender.' },
  { titulo: 'Te da acceso con tu correo', texto: 'Ves todos los locales que llevas en una sola cuenta y cambias de uno a otro.' },
  { titulo: 'Descargas el mes', texto: 'Eliges el mes, bajas el Excel y trabajas con datos que ya están clasificados.' },
];

const HOJAS = [
  { nombre: 'Ventas', texto: 'Cada venta con su base, su impuesto y cómo la pagaron' },
  { nombre: 'Resumen diario', texto: 'Efectivo, otros medios y gastos de cada día' },
  { nombre: 'Facturas electrónicas', texto: 'Número, cliente y CUFE' },
  { nombre: 'Notas crédito', texto: 'Con la factura que corrigen y el motivo' },
  { nombre: 'Gastos', texto: 'Proveedor, concepto y tipo de gasto' },
  { nombre: 'Comprobante contable', texto: 'Débitos y créditos con cuentas del PUC que tú puedes cambiar' },
];

const FUNCIONES = [
  { titulo: 'Vende y cobra', texto: 'Mesas, domicilios y para llevar. Efectivo, Nequi y tarjeta quedan separados al cerrar la caja.' },
  { titulo: 'Sube la foto de la libreta', texto: 'La app lee los gastos escritos a mano. El dueño los revisa antes de guardarlos.' },
  { titulo: 'Ve cuánto le quedó', texto: 'Ventas menos gastos de cada mes, con el detalle de en qué se fue la plata.' },
  { titulo: 'Lleva lo demás ahí mismo', texto: 'Inventario, proveedores y pagos de nómina, sin otra app ni otro cuaderno.' },
];

const PREGUNTAS = [
  {
    p: '¿Sirve para facturar electrónicamente?',
    r: 'Sí. Kuenta envía las facturas directo a la DIAN. Antes, cada local debe tener su certificado digital y quedar habilitado ante la DIAN; la app trae los pasos y las pruebas para hacerlo.',
  },
  {
    p: '¿Puedo llevar varios clientes?',
    r: 'Sí. Cada dueño le da acceso a tu correo y tú los ves todos en la misma cuenta. Cada local paga su propia suscripción.',
  },
  {
    p: '¿Funciona con mi programa contable?',
    r: 'No hay una conexión directa. Descargas un Excel con un comprobante de débitos y créditos, y cambias las cuentas del PUC para que coincidan con las tuyas.',
  },
  {
    p: '¿Quién monta el menú?',
    r: 'Nosotros, gratis. El dueño crea su cuenta, manda el menú por WhatsApp y le dejamos los platos, los precios y las mesas listos. Después puede cambiarlos cuando quiera.',
  },
  {
    p: '¿Hay que instalar algo?',
    r: 'No. Se abre en el navegador del celular, la tableta o el computador, y necesita internet.',
  },
  {
    p: '¿Qué pasa cuando terminan los 14 días?',
    r: `El dueño elige pagar ${formatearPesos(PLANES.mensual.precio)} al mes o ${formatearPesos(PLANES.anual.precio)} al año con Mercado Pago.`,
  },
];

export function ComoFunciona() {
  return (
    <section id="como-funciona" className="scroll-mt-20 px-5 py-20">
      <div className="mx-auto max-w-5xl">
        <h2 className={titulo}>De la caja a tu escritorio</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {PASOS.map((paso, i) => (
            <li key={paso.titulo} className="border-t border-white/20 pt-5">
              <span className="text-sm font-semibold text-[#e78a53]">{`Paso ${i + 1}`}</span>
              <h3 className="mt-2 text-xl font-semibold text-white">{paso.titulo}</h3>
              <p className="mt-2 text-white/70">{paso.texto}</p>
            </li>
          ))}
        </ol>
        <WhatsApp mensaje={MENSAJE_MENU} className="mt-10 rounded-xl bg-white px-5 py-3 text-[#1b1310] hover:bg-white/85">Mandar el menú por WhatsApp</WhatsApp>
      </div>
    </section>
  );
}

export function ExcelDelMes() {
  return (
    <section id="excel" className="scroll-mt-20 px-5 py-10">
      <div className="mx-auto grid max-w-5xl gap-10 rounded-3xl bg-[#e78a53] p-6 text-[#1b1310] md:grid-cols-[2fr_3fr] md:p-12">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-balance md:text-4xl">Todo lo que necesitas para cerrar el mes</h2>
          <p className="mt-4 text-lg">Un archivo por local, con una hoja para cada cosa.</p>
        </div>
        <ul className="divide-y divide-black/10 rounded-2xl bg-white px-5">
          {HOJAS.map(h => (
            <li key={h.nombre} className="py-3.5 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-4">
              <span className="block font-semibold">{h.nombre}</span>
              <span className="text-black/70">{h.texto}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ParaElDueno() {
  return (
    <section className="px-5 py-20">
      <div className="mx-auto max-w-5xl">
        <h2 className={titulo}>Y al dueño también le sirve</h2>
        <p className="mt-4 max-w-xl text-lg text-white/70">Por eso lo usa todos los días, y por eso los datos te llegan completos.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {FUNCIONES.map(f => (
            <div key={f.titulo} className="rounded-2xl bg-white/[0.06] p-6">
              <h3 className="text-xl font-semibold text-white">{f.titulo}</h3>
              <p className="mt-2 text-white/70">{f.texto}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Precio({ precio, cada, nota, destacado }: { precio: number; cada: string; nota: string; destacado?: boolean }) {
  return (
    <div className={`flex flex-col rounded-2xl p-7 ${destacado ? 'bg-white text-[#1b1310]' : 'bg-white/[0.06] text-white'}`}>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-4xl font-bold tracking-tight tabular-nums">{formatearPesos(precio)}</span>
        <span className="opacity-70">{cada}</span>
      </p>
      <p className="mt-2 opacity-80">{nota}</p>
      <Link
        href="/sign-up"
        className={`mt-7 rounded-xl px-5 py-3 text-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e78a53] ${destacado ? 'bg-[#e78a53] hover:bg-[#f09a66]' : 'bg-white/10 hover:bg-white/20'}`}
      >
        Probar 14 días gratis
      </Link>
    </div>
  );
}

export function Precios() {
  return (
    <section id="precios" className="scroll-mt-20 px-5 py-20">
      <div className="mx-auto max-w-3xl">
        <h2 className={titulo}>Un precio por local, con todo incluido</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <Precio {...PLANES.anual} nota={`Ahorra ${formatearPesos(AHORRO_ANUAL)} frente a pagar cada mes`} destacado />
          <Precio {...PLANES.mensual} nota="Las mismas funciones, pagando mes a mes" />
        </div>
        <p className="mt-6 flex items-center gap-2 text-white/70">
          <Check className="size-5 shrink-0 text-[#e78a53]" />
          La prueba no pide tarjeta.
        </p>
      </div>
    </section>
  );
}

export function Preguntas() {
  return (
    <section id="preguntas" className="scroll-mt-20 px-5 py-20">
      <div className="mx-auto max-w-3xl">
        <h2 className={titulo}>Preguntas frecuentes</h2>
        <div className="mt-8 divide-y divide-white/15 border-y border-white/15">
          {PREGUNTAS.map(({ p, r }) => (
            <details key={p} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-medium text-white [&::-webkit-details-marker]:hidden">
                {p}
                <ChevronDown className="size-5 shrink-0 text-white/60 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-6 text-white/70">{r}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-white/[0.06] p-6">
          <p className="text-lg text-white">¿Tienes otra pregunta? Escríbeme.</p>
          <WhatsApp className="rounded-xl bg-white px-5 py-3 text-[#1b1310] hover:bg-white/85">{WHATSAPP_VISIBLE}</WhatsApp>
        </div>
      </div>
    </section>
  );
}
