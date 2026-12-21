'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Cambia de día apenas se elige una fecha (sin botón "Ver"). */
export function SelectorDia({ restauranteId, dia, max }: { restauranteId: number; dia: string; max: string }) {
  const router = useRouter();
  const [cargando, startTransition] = useTransition();

  return (
    <Input
      type="date"
      defaultValue={dia}
      max={max}
      aria-label="Día"
      className={cn('w-40', cargando && 'opacity-60')}
      onChange={(e) => {
        const nuevo = e.target.value;
        if (/^\d{4}-\d{2}-\d{2}$/.test(nuevo) && nuevo >= '2020-01-01' && nuevo <= max) {
          startTransition(() => router.push(`/dashboard/ventas?restauranteId=${restauranteId}&dia=${nuevo}`));
        }
      }}
    />
  );
}
