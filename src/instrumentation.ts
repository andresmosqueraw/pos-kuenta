import type { Instrumentation } from 'next';
import { capturarErrorServidor } from '@/libs/PostHogServer';

export async function register() {}

/** Errores de componentes de servidor, rutas y acciones: van a PostHog. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') {
    return;
  }
  await capturarErrorServidor(error, {
    ruta: request.path.split('?')[0],
    metodo: request.method,
    tipo: context.routeType,
    origen: context.routerKind,
  });
};
