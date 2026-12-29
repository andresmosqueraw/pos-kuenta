'use server';

import { createHash, randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { registrarEvento } from '@/libs/PostHogServer';
import { createClient } from '@/libs/supabase/server';

export type ClaveCelular = { error?: string; clave?: string };

/**
 * Crea la clave con la que el celular de la cuenta envía los avisos de pago.
 * Solo se muestra una vez; en la base queda su huella (sha256). Crear otra
 * desconecta el celular anterior.
 */
export async function conectarCelularAction(cuentaId: number): Promise<ClaveCelular> {
  const supabase = await createClient();
  const { data: cuenta } = await supabase.from('cuenta_bancaria').select('id, restaurante_id').eq('id', cuentaId).maybeSingle();
  if (!cuenta) {
    return { error: 'No encontré la cuenta o no eres administrador del local.' };
  }
  const clave = randomBytes(24).toString('base64url');
  const { error } = await supabase
    .from('cuenta_bancaria')
    .update({ aviso_clave_hash: createHash('sha256').update(clave).digest('hex'), aviso_conectado_en: new Date().toISOString(), ultimo_aviso_en: null })
    .eq('id', cuentaId);
  if (error) {
    return { error: error.message };
  }
  await registrarEvento('celular de cuenta conectado', cuenta.restaurante_id, { cuentaId });
  revalidatePath('/[locale]/dashboard/transacciones', 'page');
  return { clave };
}

export async function desconectarCelularAction(cuentaId: number): Promise<ClaveCelular> {
  const supabase = await createClient();
  const { error } = await supabase
    .from('cuenta_bancaria')
    .update({ aviso_clave_hash: null, aviso_conectado_en: null })
    .eq('id', cuentaId);
  revalidatePath('/[locale]/dashboard/transacciones', 'page');
  return error ? { error: error.message } : {};
}
