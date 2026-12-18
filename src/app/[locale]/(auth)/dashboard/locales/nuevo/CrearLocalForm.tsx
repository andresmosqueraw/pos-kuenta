'use client';

import type { CrearLocalState } from './actions';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearLocalAction } from './actions';

export function CrearLocalForm() {
  const [state, formAction, pending] = useActionState(crearLocalAction, {} as CrearLocalState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="nombre">Nombre del local</Label>
        <Input id="nombre" name="nombre" placeholder="Ej: Pizzería La Esquina" required maxLength={80} autoComplete="organization" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="direccion">Dirección (opcional)</Label>
        <Input id="direccion" name="direccion" placeholder="Ej: Cra 7 # 45-10" maxLength={160} autoComplete="street-address" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="telefono">Teléfono (opcional)</Label>
        <Input id="telefono" name="telefono" inputMode="tel" placeholder="Ej: 300 123 4567" maxLength={30} autoComplete="tel" />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? 'Creando…' : 'Crear local'}
      </Button>
    </form>
  );
}
