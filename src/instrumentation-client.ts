// PostHog en el navegador: analítica, grabaciones de sesión y errores.
// https://posthog.com/docs/libraries/next-js
import posthog from 'posthog-js';

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

if (token && process.env.NODE_ENV === 'production') {
  posthog.init(token, {
    // Pasa por /ingest (rewrite en next.config.ts) para que no lo bloqueen
    api_host: '/ingest',
    ui_host: 'https://us.posthog.com',
    defaults: '2026-08-30',
    capture_exceptions: true,
    // Solo se crean perfiles de personas que inician sesión
    person_profiles: 'identified_only',
    session_recording: {
      // El POS maneja nombres, NIT, teléfonos y montos de clientes: no se graba lo que se escribe
      maskAllInputs: true,
    },
  });
}
