'use client';

import { motion } from 'framer-motion';
import { Check, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatearPesos } from '@/utils/Moneda';
import { AHORRO_ANUAL, PLANES } from '@/utils/Planes';

const incluye = [
  'Mesas, domicilios y caja',
  'Facturación electrónica con la DIAN',
  'Gastos leídos desde la foto de la libreta',
  'Cuánto te quedó cada mes',
  'Excel del mes para la contadora',
  'Inventario, nómina y proveedores',
];

export function PricingSection() {
  const [isAnnual, setIsAnnual] = useState(true);
  const plan = isAnnual ? PLANES.anual : PLANES.mensual;

  return (
    <section className="relative px-4 py-24">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mb-16 text-center"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 backdrop-blur-sm"
          >
            <Sparkles className="h-4 w-4 text-[#e78a53]" />
            <span className="text-sm font-medium text-white/80">Precios</span>
          </motion.div>

          <h2 className="mb-4 bg-gradient-to-r from-white via-white to-white/60 bg-clip-text text-4xl font-bold text-transparent md:text-5xl">
            Un solo plan, todo incluido
          </h2>

          <p className="mx-auto mb-8 max-w-2xl text-lg text-white/60">
            Un precio por local, con todas las funciones. Los primeros 14 días son gratis.
          </p>

          {/* Monthly/Annual Toggle */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mx-auto flex w-fit items-center justify-center gap-4 rounded-full border border-white/10 bg-white/5 p-1 backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={() => setIsAnnual(false)}
              className={`rounded-full px-6 py-2 text-sm font-medium transition-all duration-200 ${
                !isAnnual ? 'bg-[#e78a53] text-white shadow-lg' : 'text-white/60 hover:text-white/80'
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setIsAnnual(true)}
              className={`relative rounded-full px-6 py-2 text-sm font-medium transition-all duration-200 ${
                isAnnual ? 'bg-[#e78a53] text-white shadow-lg' : 'text-white/60 hover:text-white/80'
              }`}
            >
              Anual
            </button>
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mx-auto max-w-md rounded-2xl border border-[#e78a53]/30 bg-gradient-to-b from-[#e78a53]/10 to-transparent p-8 shadow-lg shadow-[#e78a53]/10 backdrop-blur-sm"
        >
          <div className="mb-8 text-center">
            <h3 className="mb-2 text-xl font-bold text-white">Kuenta para tu local</h3>
            <div className="mb-2 flex flex-wrap items-baseline justify-center gap-x-2">
              <span className="text-4xl font-bold text-white">{formatearPesos(plan.precio)}</span>
              <span className="text-lg text-white/60">{plan.cada}</span>
            </div>
            <p className="text-sm text-white/60">
              {isAnnual
                ? `Ahorras ${formatearPesos(AHORRO_ANUAL)} frente a pagar cada mes`
                : `Pagando el año completo ahorras ${formatearPesos(AHORRO_ANUAL)}`}
            </p>
          </div>

          <ul className="mb-8 space-y-4">
            {incluye.map(texto => (
              <li key={texto} className="flex items-center gap-3">
                <Check className="h-5 w-5 flex-shrink-0 text-[#e78a53]" />
                <span className="text-sm text-white/80">{texto}</span>
              </li>
            ))}
          </ul>

          <Link
            href="/sign-up"
            className="block w-full rounded-lg bg-gradient-to-r from-[#e78a53] to-[#e78a53]/80 px-6 py-3 text-center font-medium text-white shadow-lg shadow-[#e78a53]/25 transition-all duration-200 hover:shadow-[#e78a53]/40"
          >
            Probar 14 días gratis
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
