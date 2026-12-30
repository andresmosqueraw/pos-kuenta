'use client';

import type { AdminState } from './actions';
import type { PlanLocal } from '@/utils/Planes';
import { Trash2 } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatearPesos } from '@/utils/Moneda';
import { AHORRO_ANUAL, PLANES } from '@/utils/Planes';
import {
  activarSuscripcionAction,
  actualizarLocalAction,
  eliminarProductoAction,
  guardarCategoriaAction,
  guardarImpuestoAction,
  guardarProductoAction,
} from './actions';
import { FotoProducto } from './FotoProducto';

const inicial: AdminState = {};

function Mensaje({ state }: { state: AdminState }) {
  if (state.error) {
    return <p role="alert" className="text-sm text-destructive">{state.error}</p>;
  }
  if (state.ok) {
    return <p role="status" className="text-sm text-emerald-600">{state.ok}</p>;
  }
  return null;
}

export function ActivarSuscripcionForm({ restauranteId, email, enPrueba }: { restauranteId: number; email?: string; enPrueba: boolean }) {
  const [state, action, pending] = useActionState(activarSuscripcionAction, inicial);
  const [plan, setPlan] = useState<PlanLocal>('anual');
  const precio = `${formatearPesos(PLANES[plan].precio)} ${PLANES[plan].cada}`;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">¿Cómo quieres pagar?</legend>
        {(['anual', 'mensual'] as const).map(p => (
          <div key={p} className="flex items-start gap-2 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
            <input id={`plan-${p}`} type="radio" name="plan" value={p} checked={plan === p} onChange={() => setPlan(p)} className="mt-1" />
            <label htmlFor={`plan-${p}`} className="flex-1 cursor-pointer">
              <span className="block font-medium">{`${formatearPesos(PLANES[p].precio)} ${PLANES[p].cada}`}</span>
              <span className="text-muted-foreground">{p === 'anual' ? `Ahorras ${formatearPesos(AHORRO_ANUAL)} al año` : 'Se cobra cada mes'}</span>
            </label>
          </div>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="payerEmail">Correo de tu cuenta de Mercado Pago</Label>
        <Input id="payerEmail" name="payerEmail" type="email" defaultValue={email} required autoComplete="email" />
      </div>
      <Mensaje state={state} />
      <Button type="submit" disabled={pending}>{pending ? 'Abriendo Mercado Pago…' : enPrueba ? `Dejar pago listo (cobra ${precio} al terminar la prueba)` : `Pagar ${precio} con Mercado Pago`}</Button>
    </form>
  );
}

export function DatosLocalForm({ restaurante }: { restaurante: { id: number; nombre: string; direccion: string | null; telefono: string | null } }) {
  const [state, action, pending] = useActionState(actualizarLocalAction, inicial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="restauranteId" value={restaurante.id} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="nombreLocal">Nombre</Label>
        <Input id="nombreLocal" name="nombre" defaultValue={restaurante.nombre} required maxLength={80} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="direccionLocal">Dirección</Label>
        <Input id="direccionLocal" name="direccion" defaultValue={restaurante.direccion ?? ''} maxLength={160} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="telefonoLocal">Teléfono</Label>
        <Input id="telefonoLocal" name="telefono" defaultValue={restaurante.telefono ?? ''} maxLength={30} />
      </div>
      <Mensaje state={state} />
      <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Guardando…' : 'Guardar datos'}</Button>
    </form>
  );
}

export function CategoriaForm({
  restauranteId,
  categoria,
}: {
  restauranteId: number;
  categoria?: { id: number; nombre: string; orden: number | null; visible: boolean | null };
}) {
  const [state, action, pending] = useActionState(guardarCategoriaAction, inicial);
  const nueva = !categoria;
  return (
    <form action={action} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="restauranteId" value={restauranteId} />
        {categoria && <input type="hidden" name="categoriaId" value={categoria.id} />}
        <Input name="nombre" defaultValue={categoria?.nombre} placeholder="Nueva categoría" required className="min-w-40 flex-1" aria-label="Nombre de la categoría" />
        <Input name="orden" type="number" defaultValue={categoria?.orden ?? ''} placeholder="Orden" className="w-20" aria-label="Orden" />
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" name="visible" defaultChecked={categoria?.visible ?? true} />
          Visible
        </label>
        <Button type="submit" size="sm" variant={nueva ? 'default' : 'outline'} disabled={pending}>
          {nueva ? 'Agregar' : 'Guardar'}
        </Button>
      </div>
      <Mensaje state={state} />
    </form>
  );
}

type ProductoEditable = { id: number; nombre: string; precio: number; categoriaId: number | null; disponible: boolean; imagen?: string; imagenPropia?: boolean };

export function ProductoForm({
  restauranteId,
  categorias,
  producto,
}: {
  restauranteId: number;
  categorias: { id: number; nombre: string }[];
  producto?: ProductoEditable;
}) {
  const [state, action, pending] = useActionState(guardarProductoAction, inicial);
  const [estadoEliminar, eliminar, eliminando] = useActionState(eliminarProductoAction, inicial);
  const nuevo = !producto;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {producto?.imagen && (
          <FotoProducto
            restauranteId={restauranteId}
            productoId={producto.id}
            nombre={producto.nombre}
            imagen={producto.imagen}
            imagenPropia={!!producto.imagenPropia}
          />
        )}
        <form action={action} className="flex flex-1 flex-wrap items-center gap-2">
          <input type="hidden" name="restauranteId" value={restauranteId} />
          {producto && <input type="hidden" name="productoId" value={producto.id} />}
          <Input name="nombre" defaultValue={producto?.nombre} placeholder="Nombre del producto" required className="min-w-48 flex-1" aria-label="Nombre del producto" />
          <Input name="precio" inputMode="numeric" defaultValue={producto ? String(producto.precio) : ''} placeholder="Precio" required className="w-28" aria-label="Precio" />
          <Select name="categoriaId" defaultValue={String(producto ? (producto.categoriaId ?? 0) : (categorias[0]?.id ?? 0))}>
            <SelectTrigger className="w-40" aria-label="Categoría">
              <SelectValue placeholder="Categoría" />
            </SelectTrigger>
            <SelectContent>
              {producto && producto.categoriaId === null && <SelectItem value="0">Sin categoría</SelectItem>}
              {categorias.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.nombre}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="disponible" defaultChecked={producto?.disponible ?? true} className="size-4 accent-primary" />
            Disponible
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? 'Guardando…' : nuevo ? 'Agregar' : 'Guardar'}
          </Button>
        </form>
        {producto && (
          <form
            action={eliminar}
            onSubmit={(e) => {
              // eslint-disable-next-line no-alert
              if (!window.confirm(`¿Eliminar "${producto.nombre}" del menú? Las ventas anteriores no se borran.`)) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="restauranteId" value={restauranteId} />
            <input type="hidden" name="productoId" value={producto.id} />
            <Button type="submit" size="icon" variant="ghost" disabled={eliminando} aria-label={`Eliminar ${producto.nombre}`} title={`Eliminar ${producto.nombre}`}>
              <Trash2 className="size-4" />
            </Button>
          </form>
        )}
      </div>
      <Mensaje state={state} />
      <Mensaje state={estadoEliminar} />
    </div>
  );
}

export function ImpuestoForm({ restauranteId, valor }: { restauranteId: number; valor: string }) {
  const [state, action, pending] = useActionState(guardarImpuestoAction, inicial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="impuestoLocal">Impuesto incluido en los precios</Label>
        <Select name="impuesto" defaultValue={valor}>
          <SelectTrigger id="impuestoLocal" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="inc-8">Impoconsumo 8 % (restaurantes)</SelectItem>
            <SelectItem value="iva-19">IVA 19 %</SelectItem>
            <SelectItem value="iva-5">IVA 5 %</SelectItem>
            <SelectItem value="ninguno">Sin impuesto (no responsable de IVA)</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Míralo en el RUT del local, casilla 53 (responsabilidades): 48 = IVA, 49 = no responsable de IVA, 33 = impoconsumo. Solo cambia cómo se desglosa la factura; el precio que paga el cliente es el mismo.
        </p>
      </div>
      <Mensaje state={state} />
      <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Guardando…' : 'Guardar impuesto'}</Button>
    </form>
  );
}
