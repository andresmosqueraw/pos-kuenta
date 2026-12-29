import type { DocumentoLocal } from './DocumentosLocal';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { createClient } from '@/libs/supabase/server';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { DocumentosLocal } from './DocumentosLocal';

export const dynamic = 'force-dynamic';

export default async function DocumentosPage({ searchParams }: { searchParams: Promise<{ restauranteId?: string }> }) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }
  if (seleccionado.rol !== 'admin') {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="documentos">
        <p className="p-6 text-sm">Solo el administrador del local ve los documentos.</p>
      </DashboardShell>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('documento_local')
    .select('id, tipo, nombre, ruta, mime, tamano, vence, notas, creado_en')
    .eq('restaurante_id', seleccionado.id)
    .order('creado_en', { ascending: false });
  if (error) {
    console.error('❌ [documentos]', error);
  }

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="documentos">
      <div className="p-4 sm:p-6">
        <Card>
          <CardHeader>
            <CardTitle>Documentos del local</CardTitle>
            <CardDescription>RUT, Cámara de Comercio, cédula del titular, certificado de firma y resolución de la DIAN. Solo los ven los administradores.</CardDescription>
          </CardHeader>
          <CardContent>
            <DocumentosLocal restauranteId={seleccionado.id} documentos={(data ?? []) as DocumentoLocal[]} />
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
