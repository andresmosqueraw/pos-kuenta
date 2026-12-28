'use client';

import type { DatosEmpleado, Frecuencia } from './actions';
import { Banknote, Loader2, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatearPesos } from '@/utils/Moneda';
import { cambiarActivoEmpleadoAction, eliminarPagoAction, guardarEmpleadoAction, pagarEmpleadoAction } from './actions';

export type Empleado = {
  id: number;
  nombre: string;
  documento: string | null;
  cargo: string | null;
  telefono: string | null;
  pago: number | null;
  frecuencia: Frecuencia;
  activo: boolean;
};

export const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = { dia: 'por día', semana: 'por semana', quincena: 'por quincena', mes: 'por mes' };

const VACIO: DatosEmpleado = { nombre: '', documento: '', cargo: '', telefono: '', pago: '', frecuencia: 'quincena' };

/** Botón «Nuevo empleado» o lápiz de un empleado, con su formulario. */
export function FormEmpleado({ restauranteId, empleado }: { restauranteId: number; empleado?: Empleado }) {
  const inicial: DatosEmpleado = empleado
    ? {
        id: empleado.id,
        nombre: empleado.nombre,
        documento: empleado.documento ?? '',
        cargo: empleado.cargo ?? '',
        telefono: empleado.telefono ?? '',
        pago: empleado.pago ? String(empleado.pago) : '',
        frecuencia: empleado.frecuencia,
      }
    : VACIO;
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<DatosEmpleado>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const campo = (k: keyof DatosEmpleado) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDatos(d => ({ ...d, [k]: e.target.value }));
  const id = empleado?.id ?? 'nuevo';

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await guardarEmpleadoAction(restauranteId, datos);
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
        {empleado
          ? <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${empleado.nombre}`}><Pencil className="size-4" /></Button>
          : (
              <Button type="button" className="gap-2">
                <Plus className="size-4" />
                Nuevo empleado
              </Button>
            )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{empleado ? 'Editar empleado' : 'Nuevo empleado'}</DialogTitle>
          <DialogDescription>Solo el nombre es obligatorio. El pago acordado se propone al registrar cada pago.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`enom-${id}`}>Nombre</Label>
            <Input id={`enom-${id}`} value={datos.nombre} onChange={campo('nombre')} required maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ecar-${id}`}>Cargo</Label>
              <Input id={`ecar-${id}`} value={datos.cargo} onChange={campo('cargo')} placeholder="Ej.: cocina, mesera" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`edoc-${id}`}>Cédula</Label>
              <Input id={`edoc-${id}`} value={datos.documento} onChange={campo('documento')} inputMode="numeric" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`etel-${id}`}>Teléfono</Label>
            <Input id={`etel-${id}`} value={datos.telefono} onChange={campo('telefono')} inputMode="tel" />
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`epag-${id}`}>Pago acordado</Label>
              <Input id={`epag-${id}`} value={datos.pago} onChange={campo('pago')} inputMode="numeric" placeholder="Ej.: 650000" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`efre-${id}`}>Cada</Label>
              <select id={`efre-${id}`} value={datos.frecuencia} onChange={campo('frecuencia')} className="h-9 rounded-md border bg-transparent px-2 text-sm">
                <option value="dia">Día</option>
                <option value="semana">Semana</option>
                <option value="quincena">Quincena</option>
                <option value="mes">Mes</option>
              </select>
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

/** Registrar un pago a un empleado (queda como gasto). */
export function PagarEmpleado({ restauranteId, empleado, hoy }: { restauranteId: number; empleado: Empleado; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(hoy);
  const [monto, setMonto] = useState('');
  const [detalle, setDetalle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const valor = Number(monto.replace(/\D/g, '') || 0);

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await pagarEmpleadoAction(restauranteId, { empleadoId: empleado.id, dia, monto: valor, detalle });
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
          setDia(hoy);
          setMonto(empleado.pago ? String(empleado.pago) : '');
          setDetalle(empleado.frecuencia === 'quincena' ? 'Quincena' : empleado.frecuencia === 'semana' ? 'Semana' : empleado.frecuencia === 'mes' ? 'Mes' : 'Día');
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <Banknote className="size-4" />
          Pagar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{`Pagar a ${empleado.nombre}`}</DialogTitle>
          <DialogDescription>El pago queda anotado como gasto de ese día.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`pdia-${empleado.id}`}>Fecha</Label>
              <Input id={`pdia-${empleado.id}`} type="date" value={dia} onChange={e => setDia(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`pmon-${empleado.id}`}>Valor</Label>
              <Input id={`pmon-${empleado.id}`} value={monto} onChange={e => setMonto(e.target.value)} inputMode="numeric" required />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pdet-${empleado.id}`}>Detalle</Label>
            <Input id={`pdet-${empleado.id}`} value={detalle} onChange={e => setDetalle(e.target.value)} placeholder="Ej.: Quincena 1-15 dic, adelanto, prima" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pendiente || valor <= 0}>
              {pendiente && <Loader2 className="size-4 animate-spin" />}
              {valor > 0 ? `Pagar ${formatearPesos(valor)}` : 'Escribe el valor'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CambiarActivo({ restauranteId, empleado }: { restauranteId: number; empleado: Empleado }) {
  const [pendiente, iniciar] = useTransition();
  const retirar = empleado.activo;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={retirar ? `Retirar a ${empleado.nombre}` : `Volver a activar a ${empleado.nombre}`}
      title={retirar ? 'Ya no trabaja aquí' : 'Volver a activar'}
      disabled={pendiente}
      onClick={() => {
        // eslint-disable-next-line no-alert
        if (!retirar || window.confirm(`¿${empleado.nombre} ya no trabaja aquí? Sus pagos anteriores se conservan.`)) {
          iniciar(async () => {
            const r = await cambiarActivoEmpleadoAction(restauranteId, empleado.id, !retirar);
            if (!r.ok) {
              // eslint-disable-next-line no-alert
              window.alert(r.error);
            }
          });
        }
      }}
    >
      {pendiente
        ? <Loader2 className="size-4 animate-spin" />
        : retirar ? <UserMinus className="size-4 text-muted-foreground" /> : <UserPlus className="size-4 text-muted-foreground" />}
    </Button>
  );
}

export function EliminarPago({ restauranteId, id, texto }: { restauranteId: number; id: number; texto: string }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={`Eliminar pago ${texto}`}
      disabled={pendiente}
      onClick={() => {
        // eslint-disable-next-line no-alert
        if (window.confirm(`¿Eliminar el pago ${texto}? También sale de Gastos.`)) {
          iniciar(async () => {
            const r = await eliminarPagoAction(restauranteId, id);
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
