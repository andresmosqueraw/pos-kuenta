'use client';

import type { DatosProveedor } from './actions';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { eliminarProveedorAction, guardarProveedorAction } from './actions';

export type Proveedor = {
  id: number;
  nombre: string;
  nit: string | null;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  notas: string | null;
};

const VACIO: DatosProveedor = { nombre: '', nit: '', telefono: '', correo: '', direccion: '', notas: '' };

/** Botón «Nuevo proveedor» o lápiz de un proveedor, con su formulario. */
export function FormProveedor({ restauranteId, proveedor }: { restauranteId: number; proveedor?: Proveedor }) {
  const inicial: DatosProveedor = proveedor
    ? {
        id: proveedor.id,
        nombre: proveedor.nombre,
        nit: proveedor.nit ?? '',
        telefono: proveedor.telefono ?? '',
        correo: proveedor.correo ?? '',
        direccion: proveedor.direccion ?? '',
        notas: proveedor.notas ?? '',
      }
    : VACIO;
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<DatosProveedor>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const campo = (k: keyof DatosProveedor) => (e: React.ChangeEvent<HTMLInputElement>) => setDatos(d => ({ ...d, [k]: e.target.value }));
  const id = proveedor?.id ?? 'nuevo';

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await guardarProveedorAction(restauranteId, datos);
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
        {proveedor
          ? <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${proveedor.nombre}`}><Pencil className="size-4" /></Button>
          : (
              <Button type="button" className="gap-2">
                <Plus className="size-4" />
                Nuevo proveedor
              </Button>
            )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{proveedor ? 'Editar proveedor' : 'Nuevo proveedor'}</DialogTitle>
          <DialogDescription>A quién le compra el local. Solo el nombre es obligatorio.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pnom-${id}`}>Nombre</Label>
            <Input id={`pnom-${id}`} value={datos.nombre} onChange={campo('nombre')} required maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`pnit-${id}`}>NIT o cédula</Label>
              <Input id={`pnit-${id}`} value={datos.nit} onChange={campo('nit')} inputMode="numeric" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ptel-${id}`}>Teléfono</Label>
              <Input id={`ptel-${id}`} value={datos.telefono} onChange={campo('telefono')} inputMode="tel" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pcor-${id}`}>Correo</Label>
            <Input id={`pcor-${id}`} type="email" value={datos.correo} onChange={campo('correo')} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pdir-${id}`}>Dirección</Label>
            <Input id={`pdir-${id}`} value={datos.direccion} onChange={campo('direccion')} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pnot-${id}`}>Qué le compramos</Label>
            <Input id={`pnot-${id}`} value={datos.notas} onChange={campo('notas')} placeholder="Ej.: verduras, bebidas, aseo" />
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

export function EliminarProveedor({ restauranteId, id, nombre }: { restauranteId: number; id: number; nombre: string }) {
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
        if (window.confirm(`¿Eliminar a ${nombre} de los proveedores? Los gastos ya anotados no cambian.`)) {
          iniciar(async () => {
            const r = await eliminarProveedorAction(restauranteId, id);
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

/** Botón para pasar un concepto de los gastos («Fama») a la lista de proveedores. */
export function AgregarDesdeGastos({ restauranteId, nombre }: { restauranteId: number; nombre: string }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="gap-1"
      disabled={pendiente}
      onClick={() => {
        iniciar(async () => {
          const r = await guardarProveedorAction(restauranteId, { ...VACIO, nombre, notas: 'Agregado desde los gastos.' });
          if (!r.ok) {
            // eslint-disable-next-line no-alert
            window.alert(r.error);
          }
        });
      }}
    >
      {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
      Agregar como proveedor
    </Button>
  );
}
