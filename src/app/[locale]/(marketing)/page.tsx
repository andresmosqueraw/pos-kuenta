import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import Link from 'next/link';
import { Logo } from '@/components/landing/Logo';
import { Portada } from '@/components/landing/Portada';
import { ComoFunciona, ExcelDelMes, ParaElDueno, Precios, Preguntas } from '@/components/landing/Secciones';
import { WhatsApp, WHATSAPP_VISIBLE } from '@/components/landing/WhatsApp';

const title = 'Kuenta: el mes de cada restaurante, en un solo Excel';
const description = 'Punto de venta para restaurantes que le entrega a la contadora ventas, gastos y facturas ya ordenados. 14 días gratis.';

export const metadata: Metadata = { title, description, openGraph: { title, description, locale: 'es_CO', type: 'website' } };

const ENLACES = [
  { href: '#como-funciona', texto: 'Cómo funciona' },
  { href: '#excel', texto: 'El Excel' },
  { href: '#precios', texto: 'Precios' },
  { href: '#preguntas', texto: 'Preguntas' },
];

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="min-h-screen bg-[#1b1918] text-white">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#1b1918]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <Link href="/" aria-label="Kuenta, inicio"><Logo /></Link>
          <nav aria-label="Secciones" className="hidden gap-7 text-sm text-white/70 md:flex">
            {ENLACES.map(e => <a key={e.href} href={e.href} className="transition-colors hover:text-white">{e.texto}</a>)}
          </nav>
          <div className="flex items-center gap-1 text-sm font-medium whitespace-nowrap">
            <Link href="/sign-in" className="rounded-lg px-3 py-2 text-white/80 transition-colors hover:text-white">Entrar</Link>
            <Link href="/sign-up" className="rounded-lg bg-white px-4 py-2 text-[#1b1310] transition-colors hover:bg-white/85">Probar gratis</Link>
          </div>
        </div>
      </header>

      <main>
        <Portada />
        <ComoFunciona />
        <ExcelDelMes />
        <ParaElDueno />
        <Precios />
        <Preguntas />
      </main>

      <footer className="border-t border-white/10 px-5 py-10">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <Logo />
          <p className="text-sm text-white/60">Punto de venta para restaurantes en Colombia</p>
          <WhatsApp className="text-sm text-white/80 hover:text-white">{WHATSAPP_VISIBLE}</WhatsApp>
        </div>
      </footer>
    </div>
  );
}
