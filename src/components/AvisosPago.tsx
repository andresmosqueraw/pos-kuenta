'use client';

import { BellRing, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/libs/supabase/client';
import { formatearPesos } from '@/utils/Moneda';

type Aviso = { id: number; valor: number; contraparte: string | null; hora: string | null };

const DURACION_MS = 60_000;

function sonar() {
  try {
    const ctx = new AudioContext();
    for (const [i, f] of [880, 1320].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.3);
    }
  } catch {}
}

/** Muestra en cualquier pantalla del local cada pago que llega a sus cuentas (aviso del celular). */
export function AvisosPago({ restauranteId }: { restauranteId: number }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const router = useRouter();
  const ruta = usePathname();
  const enTransacciones = useRef(false);

  useEffect(() => {
    enTransacciones.current = ruta.includes('/transacciones');
  }, [ruta]);

  useEffect(() => {
    const relojes: ReturnType<typeof setTimeout>[] = [];
    const supabase = createClient();
    let activo = true;
    let canal: ReturnType<typeof supabase.channel> | null = null;
    // La conexión en vivo debe llevar la sesión: sin ella la base (RLS) no envía los pagos
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!activo || !data.session) {
        return;
      }
      await supabase.realtime.setAuth(data.session.access_token);
      canal = supabase
        .channel(`pagos-${restauranteId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'transaccion_bancaria', filter: `restaurante_id=eq.${restauranteId}` },
          (cambio) => {
            const t = cambio.new as { id: number; valor: number; contraparte: string | null; hora: string | null; origen: string };
            if (t.origen !== 'aviso' || Number(t.valor) <= 0) {
              return;
            }
            setAvisos(a => [{ id: t.id, valor: Number(t.valor), contraparte: t.contraparte, hora: t.hora }, ...a].slice(0, 4));
            sonar();
            const reloj = setTimeout(() => setAvisos(a => a.filter(x => x.id !== t.id)), DURACION_MS);
            relojes.push(reloj);
            if (enTransacciones.current) {
              router.refresh();
            }
          },
        )
        .subscribe((estado) => {
          if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') {
            console.warn('⚠️ [AvisosPago] conexión en vivo:', estado);
          }
        });
    });
    return () => {
      activo = false;
      relojes.forEach(clearTimeout);
      if (canal) {
        void supabase.removeChannel(canal);
      }
    };
  }, [restauranteId, router]);

  if (avisos.length === 0) {
    return null;
  }
  return (
    <div className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {avisos.map(a => (
        <div key={a.id} role="status" className="flex items-start gap-3 rounded-lg border border-emerald-500/40 bg-background p-3 shadow-lg">
          <BellRing className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">{`Llegó ${formatearPesos(a.valor)} por Nequi`}</span>
            <span className="truncate text-sm text-muted-foreground">{`${a.contraparte ?? 'Pago recibido'}${a.hora ? ` · ${a.hora.slice(0, 5)}` : ''}`}</span>
          </div>
          <button type="button" aria-label="Cerrar aviso" className="text-muted-foreground hover:text-foreground" onClick={() => setAvisos(x => x.filter(y => y.id !== a.id))}>
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
