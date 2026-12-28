'use client';

import type { Mesa } from '@/types/database';
import { Check, Loader2, Plus, Settings2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { agregarPuestosAction, eliminarPuestoAction, guardarPuestoAction } from '@/app/[locale]/(auth)/dashboard/puestos-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

/** Una fila: nombre, zona y capacidad de un puesto, con guardar y borrar. */
function FilaPuesto({ mesa }: { mesa: Mesa }) {
  const router = useRouter();
  const inicial = { nombre: mesa.nombre ?? '', zona: mesa.zona ?? '', capacidad: mesa.capacidad ? String(mesa.capacidad) : '' };
  const [datos, setDatos] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const cambiado = datos.nombre !== inicial.nombre || datos.zona !== inicial.zona || datos.capacidad !== inicial.capacidad;
  const campo = (k: keyof typeof datos) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setGuardado(false);
    setDatos(d => ({ ...d, [k]: e.target.value }));
  };

  const guardar = () => {
    setError(null);
    iniciar(async () => {
      const r = await guardarPuestoAction(mesa.id, {
        nombre: datos.nombre,
        zona: datos.zona,
        capacidad: datos.capacidad ? Number(datos.capacidad) : null,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setGuardado(true);
      router.refresh();
    });
  };

  const eliminar = () => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`¿Eliminar «${mesa.nombre?.trim() || `Mesa ${mesa.numero_mesa}`}»? Solo se puede si nunca ha tenido pedidos.`)) {
      return;
    }
    setError(null);
    iniciar(async () => {
      const r = await eliminarPuestoAction(mesa.id);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <li className="flex flex-col gap-1 border-b py-3 last:border-0">
      <div className="flex items-end gap-2">
        <span className="w-8 shrink-0 pb-2 text-sm text-muted-foreground tabular-nums">{`#${mesa.numero_mesa}`}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor={`nombre-${mesa.id}`} className="text-xs text-muted-foreground">Nombre</Label>
          <Input id={`nombre-${mesa.id}`} value={datos.nombre} onChange={campo('nombre')} maxLength={40} placeholder={`Mesa ${mesa.numero_mesa}`} />
        </div>
        <div className="flex w-32 flex-col gap-1">
          <Label htmlFor={`zona-${mesa.id}`} className="text-xs text-muted-foreground">Zona</Label>
          <Input id={`zona-${mesa.id}`} value={datos.zona} onChange={campo('zona')} maxLength={40} list="zonas-puestos" placeholder="Sin zona" />
        </div>
        <div className="flex w-20 flex-col gap-1">
          <Label htmlFor={`cap-${mesa.id}`} className="text-xs text-muted-foreground">Personas</Label>
          <Input id={`cap-${mesa.id}`} value={datos.capacidad} onChange={campo('capacidad')} type="number" min={1} max={50} placeholder="—" />
        </div>
        <Button type="button" size="icon" variant={cambiado ? 'default' : 'ghost'} onClick={guardar} disabled={pendiente || !cambiado} aria-label="Guardar cambios" title="Guardar cambios">
          {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        </Button>
        <Button type="button" size="icon" variant="ghost" onClick={eliminar} disabled={pendiente} aria-label="Eliminar" title="Eliminar">
          <Trash2 className="size-4 text-muted-foreground" />
        </Button>
      </div>
      {error && <p role="alert" className="pl-10 text-xs text-destructive">{error}</p>}
      {guardado && !cambiado && !error && <p className="pl-10 text-xs text-emerald-600">Guardado</p>}
    </li>
  );
}

function AgregarPuestos({ restauranteId }: { restauranteId: number }) {
  const router = useRouter();
  const [cantidad, setCantidad] = useState('1');
  const [zona, setZona] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const agregar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await agregarPuestosAction(restauranteId, Number(cantidad), zona);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setCantidad('1');
      router.refresh();
    });
  };

  return (
    <form onSubmit={agregar} className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
      <p className="text-sm font-medium">Agregar mesas</p>
      <div className="flex items-end gap-2">
        <div className="flex w-20 flex-col gap-1">
          <Label htmlFor="agregar-cantidad" className="text-xs text-muted-foreground">Cuántas</Label>
          <Input id="agregar-cantidad" value={cantidad} onChange={e => setCantidad(e.target.value)} type="number" min={1} max={50} required />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="agregar-zona" className="text-xs text-muted-foreground">Zona (opcional)</Label>
          <Input id="agregar-zona" value={zona} onChange={e => setZona(e.target.value)} maxLength={40} list="zonas-puestos" placeholder="Ej. Salón, Terraza" />
        </div>
        <Button type="submit" disabled={pendiente} className="gap-1.5">
          {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Agregar
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Se numeran después de la última. Luego puedes ponerles nombre arriba.</p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

/**
 * Botón «Editar mesas» del Punto de venta (solo administradores): cambiar nombre, zona y
 * capacidad de cada puesto, agregar más o eliminar los que nunca han tenido pedidos.
 */
export function EditarPuestos({ mesas, restauranteId }: { mesas: Mesa[]; restauranteId: number }) {
  const zonas = [...new Set(mesas.map(m => m.zona).filter((z): z is string => Boolean(z)))].sort();
  const ordenadas = [...mesas].sort((a, b) => a.numero_mesa - b.numero_mesa);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <Settings2 className="size-4" />
          Editar mesas
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Editar mesas</SheetTitle>
          <SheetDescription>
            Ponle nombre a lo que no es una mesa (Para llevar, Barra, Caja) y agrúpalas por zona. Sin nombre se llama «Mesa N».
          </SheetDescription>
        </SheetHeader>
        <datalist id="zonas-puestos">
          {zonas.map(z => <option key={z} value={z} />)}
        </datalist>
        <div className="flex-1 overflow-y-auto px-4">
          <ul>
            {ordenadas.map(m => (
              <FilaPuesto key={`${m.id}-${m.nombre ?? ''}-${m.zona ?? ''}-${m.capacidad ?? ''}`} mesa={m} />
            ))}
          </ul>
        </div>
        <div className="border-t p-4">
          <AgregarPuestos restauranteId={restauranteId} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
