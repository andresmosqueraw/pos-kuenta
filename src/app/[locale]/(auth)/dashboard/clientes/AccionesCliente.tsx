'use client';

import type { DatosCliente } from './actions';
import type { ClienteGuardado } from '@/services/factura-electronica.service';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TIPOS_DOCUMENTO } from '@/utils/FacturaElectronica';
import { eliminarClienteAction, guardarClienteAction } from './actions';

const VACIO: DatosCliente = { documento: '13', numero: '', nombre: '', correo: '', direccion: '', telefono: '' };

/** Botón «Nuevo cliente» o lápiz de un cliente, con su formulario. */
export function FormCliente({ restauranteId, cliente }: { restauranteId: number; cliente?: ClienteGuardado }) {
  const inicial: DatosCliente = cliente
    ? { id: cliente.id, documento: cliente.documento, numero: cliente.numero, nombre: cliente.nombre, correo: cliente.correo ?? '', direccion: cliente.direccion ?? '', telefono: cliente.telefono ?? '' }
    : VACIO;
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<DatosCliente>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const campo = (k: keyof DatosCliente) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDatos(d => ({ ...d, [k]: e.target.value }));
  const id = cliente?.id ?? 'nuevo';

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await guardarClienteAction(restauranteId, datos);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setAbierto(false);
    });
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setDatos(inicial);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        {cliente
          ? <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${cliente.nombre}`}><Pencil className="size-4" /></Button>
          : (
              <Button type="button" className="gap-2">
                <Plus className="size-4" />
                Nuevo cliente
              </Button>
            )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{cliente ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>Con estos datos se hace la factura electrónica cuando el cliente la pida.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`doc-${id}`}>Documento</Label>
              <select id={`doc-${id}`} value={datos.documento} onChange={campo('documento')} className="h-9 rounded-md border bg-transparent px-2 text-sm">
                {TIPOS_DOCUMENTO.map(t => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`num-${id}`}>Número</Label>
              <Input id={`num-${id}`} value={datos.numero} onChange={campo('numero')} inputMode="numeric" placeholder="Sin puntos" required />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`nom-${id}`}>Nombre o razón social</Label>
            <Input id={`nom-${id}`} value={datos.nombre} onChange={campo('nombre')} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`cor-${id}`}>Correo (le llega la factura)</Label>
            <Input id={`cor-${id}`} type="email" value={datos.correo} onChange={campo('correo')} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`tel-${id}`}>Teléfono</Label>
              <Input id={`tel-${id}`} value={datos.telefono} onChange={campo('telefono')} inputMode="tel" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`dir-${id}`}>Dirección</Label>
              <Input id={`dir-${id}`} value={datos.direccion} onChange={campo('direccion')} />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pendiente}>
              {pendiente && <Loader2 className="size-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EliminarCliente({ restauranteId, id, nombre }: { restauranteId: number; id: number; nombre: string }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={`Eliminar ${nombre}`}
      disabled={pendiente}
      onClick={() => {
        // eslint-disable-next-line no-alert
        if (window.confirm(`¿Eliminar a ${nombre} de los clientes? Las facturas que ya se le hicieron no cambian.`)) {
          iniciar(async () => {
            const r = await eliminarClienteAction(restauranteId, id);
            if (!r.ok) {
              // eslint-disable-next-line no-alert
              window.alert(r.error);
            }
          });
        }
      }}
    >
      {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4 text-muted-foreground" />}
    </Button>
  );
}
