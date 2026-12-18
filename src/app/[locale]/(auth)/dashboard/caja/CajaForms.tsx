'use client';

import type { CajaActionState } from './actions';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatearPesos, parsearPesos } from '@/utils/Moneda';
import { abrirCajaAction, cerrarCajaAction } from './actions';

const estadoInicial: CajaActionState = {};

function MensajeError({ error }: { error?: string }) {
  if (!error) {
    return null;
  }
  return <p role="alert" className="text-sm text-destructive">{error}</p>;
}

export function AbrirCajaForm({ restauranteId }: { restauranteId: number }) {
  const [state, formAction, pending] = useActionState(abrirCajaAction, estadoInicial);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="montoInicial">Efectivo inicial (base)</Label>
        <Input id="montoInicial" name="montoInicial" inputMode="numeric" placeholder="Ej: 100.000" required autoComplete="off" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="notasApertura">Notas (opcional)</Label>
        <Input id="notasApertura" name="notas" placeholder="Ej: turno de la mañana" autoComplete="off" />
      </div>
      <MensajeError error={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Abriendo…' : 'Abrir caja'}
      </Button>
    </form>
  );
}

export function CerrarCajaForm({
  cajaId,
  efectivoEsperado,
}: {
  cajaId: number;
  efectivoEsperado: number;
}) {
  const [state, formAction, pending] = useActionState(cerrarCajaAction, estadoInicial);
  const [contado, setContado] = useState('');
  const valorContado = parsearPesos(contado);
  const diferencia = valorContado === null ? null : valorContado - efectivoEsperado;

  return (
    <form
      action={formAction}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        // eslint-disable-next-line no-alert
        if (!window.confirm('¿Cerrar la caja? Después de cerrarla no se pueden registrar ventas hasta abrir otra.')) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="cajaId" value={cajaId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="efectivoContado">Efectivo contado en la caja</Label>
        <Input
          id="efectivoContado"
          name="efectivoContado"
          inputMode="numeric"
          placeholder="Ej: 350.000"
          required
          autoComplete="off"
          value={contado}
          onChange={e => setContado(e.target.value)}
        />
        {diferencia !== null && (
          <p className={diferencia === 0 ? 'text-sm text-emerald-600' : 'text-sm text-amber-600'}>
            {diferencia === 0 && 'Cuadra exacto con lo esperado.'}
            {diferencia > 0 && `Sobran ${formatearPesos(diferencia)}.`}
            {diferencia < 0 && `Faltan ${formatearPesos(-diferencia)}.`}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="notasCierre">Notas (opcional)</Label>
        <Input id="notasCierre" name="notas" placeholder="Ej: se pagó un domicilio en efectivo" autoComplete="off" />
      </div>
      <MensajeError error={state.error} />
      <Button type="submit" variant="destructive" disabled={pending}>
        {pending ? 'Cerrando…' : 'Cerrar caja'}
      </Button>
    </form>
  );
}
