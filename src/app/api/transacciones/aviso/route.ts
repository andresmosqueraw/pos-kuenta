import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { leerAviso } from '@/utils/Transacciones';

/**
 * Recibe la notificación que reenvía el celular de la cuenta (MacroDroid u otra app).
 * La clave de la cuenta va en el encabezado "x-kuenta-clave" (o ?clave=).
 * Cuerpo: JSON {titulo, texto}, formulario o texto plano con la notificación.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const clave = request.headers.get('x-kuenta-clave') ?? url.searchParams.get('clave') ?? '';
  const crudo = (await request.text().catch(() => '')).slice(0, 4000);

  let titulo = '';
  let texto = crudo;
  try {
    const json = JSON.parse(crudo) as { titulo?: unknown; texto?: unknown; title?: unknown; text?: unknown };
    titulo = String(json.titulo ?? json.title ?? '');
    texto = String(json.texto ?? json.text ?? '');
  } catch {
    if (/^[\w%.-]+=/.test(crudo)) {
      const form = new URLSearchParams(crudo);
      titulo = form.get('titulo') ?? form.get('title') ?? '';
      texto = form.get('texto') ?? form.get('text') ?? crudo;
    }
  }

  const aviso = leerAviso(titulo, texto);
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc('registrar_aviso_pago', {
    p_clave: clave,
    p_texto: `${titulo} | ${texto}`.slice(0, 500),
    p_valor: aviso.tipo === 'ingreso' ? aviso.valor : null,
    p_contraparte: aviso.contraparte,
  });
  if (error) {
    console.error('❌ [api/transacciones/aviso]', error.message);
    return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
  }
  const estado = (data as { estado: string }[] | null)?.[0]?.estado ?? 'error';
  if (estado === 'clave_invalida') {
    return NextResponse.json({ error: 'Clave inválida.' }, { status: 401 });
  }
  return NextResponse.json({ estado, valor: aviso.valor, contraparte: aviso.contraparte });
}
