'use client';

import type { Periodo } from '@/utils/PeriodoGastos';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PERIODOS } from '@/utils/PeriodoGastos';

/** Desplegable para ver los gastos por año, semestre, trimestre, mes o día. */
export function SelectorPeriodo({ restauranteId, periodo, fecha, hoy }: { restauranteId: number; periodo: Periodo; fecha: string; hoy: string }) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const ir = (p: Periodo, f: string) => startTransition(() => router.push(`/dashboard/gastos?restauranteId=${restauranteId}&periodo=${p}&fecha=${f}`));

  return (
    <div className={`flex items-center gap-2 ${pendiente ? 'opacity-60' : ''}`}>
      <Select value={periodo} onValueChange={v => ir(v as Periodo, fecha)}>
        <SelectTrigger className="w-32" aria-label="Ver gastos por">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIODOS.map(p => <SelectItem key={p.valor} value={p.valor}>{p.nombre}</SelectItem>)}
        </SelectContent>
      </Select>
      {periodo === 'dia' && (
        <Input type="date" value={fecha} max={hoy} onChange={e => e.target.value && ir('dia', e.target.value)} className="w-40" aria-label="Día" />
      )}
    </div>
  );
}
