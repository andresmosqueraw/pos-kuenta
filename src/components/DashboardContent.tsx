'use client';

import type { DomicilioConRestaurantes } from '@/services/restaurante.service';
import type { Mesa } from '@/types/database';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { claveCarrito, guardarCarrito, marcarCajaLista, precargarDatosPOS, traerCarrito, useEstadoPedidos } from '@/app/[locale]/(auth)/pos/datos/pos-store';
import { DomiciliosCard } from '@/components/DomiciliosCard';
import { MenuDelDiaBoton } from '@/components/MenuDelDiaBoton';
import { MesasCard } from '@/components/MesasCard';
import { useRestaurant } from '@/contexts/RestaurantContext';
import { precargarCompleta, restauranteDeDomicilio, urlPOSDomicilio, urlPOSMesa } from '@/utils/RutasPOS';

// Domicilios: ocultos por ahora (poner en true para mostrarlos de nuevo)
const MOSTRAR_DOMICILIOS = false;

export function DashboardContent({
  todasLasMesas,
  todosLosDomicilios,
  mesasConCarrito,
  domiciliosConCarrito,
  cajaLista = true,
  restauranteId,
  esAdmin = false,
  generadoEn,
  accionesMesas,
}: {
  /** Botones del encabezado de Mesas, junto a «Editar mesas» (abrir o cerrar caja) */
  accionesMesas?: React.ReactNode;
  /** Los administradores ven «Editar mesas» */
  esAdmin?: boolean;
  todasLasMesas: Mesa[];
  todosLosDomicilios: DomicilioConRestaurantes[];
  mesasConCarrito: number[];
  domiciliosConCarrito: number[];
  /** Hay caja abierta de hoy; si no, tocar una mesa abre la ventana de caja. */
  cajaLista?: boolean;
  restauranteId: number;
  /** Cuándo armó el servidor esta vista (para saber si lo del equipo es más nuevo). */
  generadoEn: number;
}) {
  const { selectedRestaurant } = useRestaurant();
  const router = useRouter();
  const pedidos = useEstadoPedidos();

  // El POS del local y el estado de la caja quedan en memoria para abrir mesas al instante
  React.useEffect(() => {
    if (restauranteId) {
      marcarCajaLista(restauranteId, cajaLista);
      precargarDatosPOS(restauranteId);
    }
  }, [restauranteId, cajaLista]);

  // Si esta vista salió de la memoria, PrecargaDashboard trae lo último del servidor por detrás

  // Al volver a la pestaña, actualizar por detrás
  React.useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        router.refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [router]);

  // Filtrar mesas por restaurante seleccionado
  const mesasFiltradas = React.useMemo(() => {
    if (!selectedRestaurant) {
      return todasLasMesas;
    }
    return todasLasMesas.filter(mesa => mesa.restaurante_id === selectedRestaurant.id);
  }, [todasLasMesas, selectedRestaurant]);

  // Filtrar domicilios por restaurante seleccionado
  // Los domicilios están relacionados con restaurantes a través de: domicilio → tipo_pedido → carrito → restaurante
  const domiciliosFiltrados = React.useMemo(() => {
    if (!selectedRestaurant) {
      return todosLosDomicilios;
    }
    return todosLosDomicilios.filter(domicilio =>
      domicilio.restaurantes_ids.includes(selectedRestaurant.id),
    );
  }, [todosLosDomicilios, selectedRestaurant]);

  // Dejar listo el POS de cada mesa y domicilio, y traer los pedidos abiertos
  React.useEffect(() => {
    for (const mesa of mesasFiltradas) {
      precargarCompleta(router, urlPOSMesa(mesa));
      if (mesasConCarrito.includes(mesa.id)) {
        void traerCarrito(mesa.restaurante_id, 'mesa', mesa.id);
      } else {
        guardarCarrito(claveCarrito(mesa.restaurante_id, 'mesa', mesa.id), { carritoId: null, items: [] }, generadoEn);
      }
    }
    for (const domicilio of domiciliosFiltrados) {
      const rid = restauranteDeDomicilio(domicilio);
      precargarCompleta(router, urlPOSDomicilio(domicilio));
      if (domiciliosConCarrito.includes(domicilio.id)) {
        void traerCarrito(rid, 'domicilio', domicilio.id);
      } else {
        guardarCarrito(claveCarrito(rid, 'domicilio', domicilio.id), { carritoId: null, items: [] }, generadoEn);
      }
    }
  }, [mesasFiltradas, domiciliosFiltrados, mesasConCarrito, domiciliosConCarrito, generadoEn, router]);

  // Ocupación: lo que cambió en este equipo después de que el servidor armó la vista manda
  const mesasOcupadas = React.useMemo(() => mesasFiltradas.filter((mesa) => {
    const local = pedidos.get(claveCarrito(mesa.restaurante_id, 'mesa', mesa.id));
    return local && local.t > generadoEn ? local.valor.items.length > 0 : mesasConCarrito.includes(mesa.id);
  }).map(m => m.id), [mesasFiltradas, pedidos, generadoEn, mesasConCarrito]);

  const domiciliosConCarritoFiltrados = React.useMemo(() => domiciliosFiltrados.filter((domicilio) => {
    const local = pedidos.get(claveCarrito(restauranteDeDomicilio(domicilio), 'domicilio', domicilio.id));
    return local && local.t > generadoEn ? local.valor.items.length > 0 : domiciliosConCarrito.includes(domicilio.id);
  }).map(d => d.id), [domiciliosFiltrados, pedidos, generadoEn, domiciliosConCarrito]);

  const domiciliosMostrados = domiciliosFiltrados;

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex hidden items-center justify-between">
        <h1 className="text-2xl font-bold">
          Punto de venta
          {selectedRestaurant && (
            <span className="ml-2 text-2xl font-bold">
              -
              {' '}
              {selectedRestaurant.nombre}
            </span>
          )}
        </h1>
      </div>

      <div className="flex flex-col gap-6">
        <MesasCard
          mesas={mesasFiltradas}
          mesasConCarrito={mesasOcupadas}
          cajaLista={cajaLista}
          editar={esAdmin ? { mesas: todasLasMesas, restauranteId } : undefined}
          acciones={(
            <>
              <MenuDelDiaBoton nombreLocal={selectedRestaurant?.nombre} size="sm" />
              {accionesMesas}
            </>
          )}
        />
        {MOSTRAR_DOMICILIOS && (
          <DomiciliosCard domicilios={domiciliosMostrados} domiciliosConCarrito={domiciliosConCarritoFiltrados} cajaLista={cajaLista} />
        )}
      </div>
    </div>
  );
}
