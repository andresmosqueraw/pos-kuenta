'use client';

import { MapPin, Search, Table } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import CartSidebar from '@/components/cart-sidebar';
import CategorySidebar, { BotonGuardarYVolver } from '@/components/category-sidebar';
import { MenuDelDiaBoton } from '@/components/MenuDelDiaBoton';
import ProductGrid from '@/components/product-grid';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { nombreMesa } from '@/utils/NombreMesa';
import { precargarCompleta } from '@/utils/RutasPOS';
import { EsqueletoPOS } from './components/EsqueletoPOS';
import { GestionCategorias } from './components/GestionCategorias';
import { GestionProductos } from './components/GestionProductos';
import { datosFrescos, recargarDatosPOS, useDatosPOS } from './datos/pos-store';

function Aviso({ titulo, texto, enlace }: { titulo: string; texto: string; enlace?: { href: string; texto: string } }) {
  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="text-center">
        <h1 className="text-2xl font-bold">{titulo}</h1>
        <p className="text-muted-foreground">{texto}</p>
        {enlace && (
          <Link href={enlace.href} className="mt-4 inline-block underline underline-offset-4">{enlace.texto}</Link>
        )}
      </div>
    </div>
  );
}

export function POSClient({ restauranteId, generado }: { restauranteId: number | null; generado: number }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const searchParams = useSearchParams();
  const router = useRouter();
  const datos = useDatosPOS(restauranteId);
  const primeraVez = useRef(true);

  // Obtener información del tipo de pedido
  const tipo = searchParams.get('tipo');
  const id = searchParams.get('id');
  const numero = searchParams.get('numero');
  const nombrePuesto = nombreMesa({ numero_mesa: numero, nombre: searchParams.get('nombre') });
  const clienteId = searchParams.get('clienteId');

  // Si el servidor volvió a pintar la página (p. ej. tras editar productos), traer los datos nuevos
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    if (restauranteId) {
      void recargarDatosPOS(restauranteId);
    }
  }, [generado, restauranteId]);

  // Volver a mesas queda listo para abrir sin esperar
  useEffect(() => {
    if (restauranteId) {
      precargarCompleta(router, `/dashboard?restauranteId=${restauranteId}`);
    }
  }, [restauranteId, router]);

  // Sin caja de hoy (y el dato es reciente): abrirla se hace en Mesas
  const sinCaja = !!datos && !datos.sinAcceso && datos.suscripcionActiva && !datos.cajaLista && restauranteId !== null && datosFrescos(restauranteId);
  useEffect(() => {
    if (sinCaja) {
      router.replace(`/dashboard?restauranteId=${restauranteId}&caja=1`);
    }
  }, [sinCaja, restauranteId, router]);

  if (!restauranteId) {
    return <Aviso titulo="Error" texto="No se especificó el restaurante" />;
  }
  if (!datos || sinCaja) {
    return <EsqueletoPOS />;
  }
  if (datos.sinAcceso) {
    return <Aviso titulo="Sin acceso" texto="No tienes permiso para vender en este local" enlace={{ href: '/dashboard', texto: 'Volver' }} />;
  }
  if (!datos.suscripcionActiva) {
    return <Aviso titulo="Suscripción inactiva" texto="Activa la suscripción de este local para poder vender" enlace={{ href: `/dashboard/administrar?restauranteId=${restauranteId}`, texto: 'Ir a activar' }} />;
  }
  if (datos.productos.length === 0 && !datos.gestion) {
    return <Aviso titulo="Sin Productos" texto="Este restaurante no tiene productos disponibles" />;
  }

  const { productos, categorias, gestion } = datos;

  return (
    <div className="flex h-screen bg-background">
      <main className="flex h-screen flex-1 flex-col overflow-hidden">
        <div className="sticky top-0 z-10 border-b bg-background p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <BotonGuardarYVolver />
              <h1 className="shrink-0 text-2xl font-bold">Punto de Venta</h1>
              {tipo && (
                <span
                  className={cn(
                    'flex min-w-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm',
                    tipo === 'mesa' ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-blue-500/40 bg-blue-500/10',
                  )}
                >
                  {tipo === 'mesa'
                    ? (
                        <>
                          <Table className="size-4 shrink-0 text-emerald-500" />
                          <span className="font-medium">{nombrePuesto}</span>
                          <span className="text-xs text-muted-foreground">{`(ID: ${id ?? ''})`}</span>
                        </>
                      )
                    : (
                        <>
                          <MapPin className="size-4 shrink-0 text-blue-500" />
                          <span className="truncate font-medium">Domicilio</span>
                          <span className="text-xs text-muted-foreground">{`(Cliente ID: ${clienteId ?? ''})`}</span>
                        </>
                      )}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <MenuDelDiaBoton nombreLocal={datos.restaurante?.nombre} />
              {gestion && <GestionProductos {...gestion} />}
              <div className="relative w-64">
                <Search className="absolute top-2.5 left-2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar productos..."
                  className="pl-8"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          <ProductGrid
            category={selectedCategory}
            searchQuery={searchQuery}
            productos={productos}
          />
        </div>

        <CategorySidebar
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          categorias={categorias}
          accion={gestion ? <GestionCategorias restauranteId={gestion.restauranteId} categorias={gestion.categorias} /> : undefined}
        />
      </main>

      <CartSidebar />
    </div>
  );
}
