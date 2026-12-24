'use client';

import { Loader2, Pencil } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ajustarExistenciaAction } from './actions';

const cantidad = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });

export function AjustarExistencia({
  restauranteId,
  productoId,
  nombre,
  stock,
}: {
  restauranteId: number;
  productoId: number;
  nombre: string;
  stock: number | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState(stock === null ? '' : String(stock));
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const guardar = (nuevo: number | null) => {
    setError(null);
    startTransition(async () => {
      const r = await ajustarExistenciaAction(restauranteId, productoId, nuevo, nota);
      if (r.error) {
        setError(r.error);
        return;
      }
      setAbierto(false);
      setNota('');
    });
  };

  const numero = Number(valor.replace(',', '.'));
  const valido = valor.trim() !== '' && Number.isFinite(numero) && numero >= 0;

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setValor(stock === null ? '' : String(stock));
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2 tabular-nums">
          {stock === null ? <span className="text-muted-foreground">Llevar inventario</span> : cantidad(stock)}
          <Pencil className="size-3.5 text-muted-foreground" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{nombre}</DialogTitle>
          <DialogDescription>
            {stock === null ? 'Este producto aún no lleva inventario.' : `Hay ${cantidad(stock)} en el sistema. Escribe cuántas hay de verdad.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`stock-${productoId}`}>Existencia</Label>
            <Input
              id={`stock-${productoId}`}
              inputMode="decimal"
              value={valor}
              onChange={e => setValor(e.target.value.replace(/[^\d.,]/g, ''))}
              onKeyDown={e => e.key === 'Enter' && valido && guardar(numero)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`nota-${productoId}`}>Motivo (opcional)</Label>
            <Input id={`nota-${productoId}`} placeholder="Conteo, llegó mercancía, daño…" value={nota} onChange={e => setNota(e.target.value)} maxLength={120} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {stock !== null
            ? <Button type="button" variant="ghost" className="text-muted-foreground" disabled={pendiente} onClick={() => guardar(null)}>No llevar inventario</Button>
            : <span />}
          <Button type="button" disabled={!valido || pendiente} onClick={() => guardar(numero)}>
            {pendiente && <Loader2 className="size-4 animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
