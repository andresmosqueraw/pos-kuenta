'use client';

import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { agregarGastoAction, eliminarGastoAction } from './actions';

export function AgregarGasto({ restauranteId, diaInicial }: { restauranteId: number; diaInicial: string }) {
  const [dia, setDia] = useState(diaInicial);
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    const valor = Number(monto.replace(/\D/g, ''));
    startTransition(async () => {
      const r = await agregarGastoAction(restauranteId, { dia, concepto, monto: valor });
      if (r.error) {
        setError(r.error);
        return;
      }
      setError(null);
      setConcepto('');
      setMonto('');
    });
  };

  return (
    <form onSubmit={guardar} className="flex flex-wrap items-end gap-2">
      <Input type="date" value={dia} onChange={e => setDia(e.target.value)} className="w-40" aria-label="Fecha" />
      <Input value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Qué se pagó (ej. Aguacate)" className="min-w-48 flex-1" aria-label="Concepto" />
      <Input
        inputMode="numeric"
        value={monto ? Number(monto.replace(/\D/g, '')).toLocaleString('es-CO') : ''}
        onChange={e => setMonto(e.target.value.replace(/\D/g, ''))}
        placeholder="Valor"
        className="w-36 text-right tabular-nums"
        aria-label="Valor"
      />
      <Button type="submit" disabled={pendiente} className="gap-1">
        {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        Agregar
      </Button>
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
    </form>
  );
}

export function EliminarGasto({ id, concepto }: { id: number; concepto: string }) {
  const [pendiente, startTransition] = useTransition();
  // Primer toque pide confirmar; el segundo elimina
  const [confirmar, setConfirmar] = useState(false);

  if (confirmar) {
    return (
      <Button
        variant="destructive"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={pendiente}
        onBlur={() => !pendiente && setConfirmar(false)}
        onClick={() => startTransition(async () => {
          await eliminarGastoAction(id);
          setConfirmar(false);
        })}
      >
        {pendiente ? <Loader2 className="size-3.5 animate-spin" /> : '¿Eliminar?'}
      </Button>
    );
  }

  return (
    <Button variant="ghost" size="icon" className="size-7" aria-label={`Eliminar ${concepto}`} onClick={() => setConfirmar(true)}>
      <Trash2 className="size-3.5" />
    </Button>
  );
}
