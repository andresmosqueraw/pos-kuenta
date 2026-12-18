'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/libs/supabase/server';
import { mensajeErrorCaja } from '@/services/caja.service';

export type CrearLocalState = { error?: string };

export async function crearLocalAction(_prev: CrearLocalState, formData: FormData): Promise<CrearLocalState> {
  const nombre = String(formData.get('nombre') ?? '').trim();
  const direccion = String(formData.get('direccion') ?? '').trim();
  const telefono = String(formData.get('telefono') ?? '').trim();

  if (!nombre) {
    return { error: 'Escribe el nombre del local.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('crear_local', {
    p_nombre: nombre,
    p_direccion: direccion,
    p_telefono: telefono,
  });

  if (error || !data) {
    console.error('❌ [crearLocalAction] Error:', error);
    return { error: mensajeErrorCaja(error?.message) };
  }

  revalidatePath('/[locale]/dashboard', 'layout');
  redirect(`/dashboard/administrar?restauranteId=${data}&nuevo=1`);
}
