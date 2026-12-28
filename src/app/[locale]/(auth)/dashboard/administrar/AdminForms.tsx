'use client';

import type { AdminState } from './actions';
import { Trash2 } from 'lucide-react';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  activarSuscripcionAction,
  actualizarLocalAction,
  agregarMesasAction,
  asignarZonaAction,
  eliminarMesaAction,
  eliminarProductoAction,
  guardarCategoriaAction,
  guardarImpuestoAction,
  guardarProductoAction,
  nombrarMesaAction,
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

export function ActivarSuscripcionForm({ restauranteId, email, texto }: { restauranteId: number; email?: string; texto: string }) {
  const [state, action, pending] = useActionState(activarSuscripcionAction, inicial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="payerEmail">Correo de tu cuenta de Mercado Pago</Label>
        <Input id="payerEmail" name="payerEmail" type="email" defaultValue={email} required autoComplete="email" />
      </div>
      <Mensaje state={state} />
      <Button type="submit" disabled={pending}>{pending ? 'Abriendo Mercado Pago…' : texto}</Button>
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

const SIN_ZONAS: string[] = [];

export function AgregarMesasForm({ restauranteId, zonas = SIN_ZONAS }: { restauranteId: number; zonas?: string[] }) {
  const [state, action, pending] = useActionState(agregarMesasAction, inicial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="cantidadMesas">Agregar mesas</Label>
        <Input id="cantidadMesas" name="cantidad" type="number" min={1} max={50} defaultValue={1} className="w-24" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="zonaNuevas">
          Zona
          {' '}
          <span className="font-normal text-muted-foreground">(opcional)</span>
        </Label>
        <Input id="zonaNuevas" name="zona" list="zonas-local" maxLength={40} placeholder="Ej. Salón, Terraza" className="w-44" />
      </div>
      <datalist id="zonas-local">
        {zonas.map(z => <option key={z} value={z} />)}
      </datalist>
      <Button type="submit" disabled={pending}>{pending ? 'Agregando…' : 'Agregar'}</Button>
      <div className="basis-full"><Mensaje state={state} /></div>
    </form>
  );
}

/** Nombre propio para lo que no es una mesa: «Para llevar 1», «Caja 1», «Barra». */
export function NombrarMesaForm({ restauranteId }: { restauranteId: number }) {
  const [state, action, pending] = useActionState(nombrarMesaAction, inicial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="nombrarNumero">Número</Label>
        <Input id="nombrarNumero" name="numero" type="number" min={1} className="w-20" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="nombrarNombre">Nombre</Label>
        <Input id="nombrarNombre" name="nombre" maxLength={40} placeholder="Ej. Para llevar 1 · vacío = Mesa N" className="w-60" />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Guardando…' : 'Cambiar nombre'}</Button>
      <p className="basis-full text-xs text-muted-foreground">Para lo que no es una mesa (para llevar, barra, caja): así aparece en la pantalla de venta, el recibo y los reportes.</p>
      <div className="basis-full"><Mensaje state={state} /></div>
    </form>
  );
}

export function AsignarZonaForm({ restauranteId }: { restauranteId: number }) {
  const [state, action, pending] = useActionState(asignarZonaAction, inicial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="zonaDesde">De la mesa</Label>
        <Input id="zonaDesde" name="desde" type="number" min={1} className="w-20" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="zonaHasta">a la</Label>
        <Input id="zonaHasta" name="hasta" type="number" min={1} className="w-20" required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="zonaNombre">Zona</Label>
        <Input id="zonaNombre" name="zona" list="zonas-local" maxLength={40} placeholder="Vacío = sin zona" className="w-44" />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Guardando…' : 'Poner en la zona'}</Button>
      <div className="basis-full"><Mensaje state={state} /></div>
    </form>
  );
}

export function EliminarMesaButton({ mesaId, nombre }: { mesaId: number; nombre: string }) {
  const [state, action, pending] = useActionState(eliminarMesaAction, inicial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        // eslint-disable-next-line no-alert
        if (!window.confirm(`¿Eliminar «${nombre}»?`)) {
          e.preventDefault();
        }
      }}
      className="flex flex-col items-center"
    >
      <input type="hidden" name="mesaId" value={mesaId} />
      <Button type="submit" size="icon" variant="ghost" disabled={pending} aria-label={`Eliminar ${nombre}`} title={state.error ?? `Eliminar ${nombre}`}>
        <Trash2 className={cn('size-4', state.error && 'text-destructive')} />
      </Button>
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
