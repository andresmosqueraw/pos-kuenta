import type { Emisor } from '@/libs/facturacion/dian/documentos';
import { DashboardShell } from '@/components/DashboardShell';
import { SinAccesoLocal } from '@/components/SinAccesoLocal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { estadoFacturacion } from '@/libs/facturacion';
import { llaveConfigurada } from '@/libs/facturacion/dian/cifrado';
import { faltantesEmisor } from '@/libs/facturacion/dian/documentos';
import { createAdminClient } from '@/libs/supabase/admin';
import { getEmailActual, resolverLocalSeleccionado } from '@/services/local-seleccionado';
import { formatearFechaHora } from '@/utils/Moneda';
import { CertificadoForm, EmisorForm, NumeracionForm, ProveedorForm, ReintentarPendientes, SetPruebas } from './FacturacionForms';

export const dynamic = 'force-dynamic';

function Paso({ hecho, children }: { hecho: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className={hecho ? 'text-emerald-600' : 'text-muted-foreground'}>{hecho ? '✓' : '○'}</span>
      <span>{children}</span>
    </li>
  );
}

function venceEnMenosDe30Dias(iso: string | null | undefined) {
  return Boolean(iso) && new Date(iso!).getTime() - Date.now() < 30 * 864e5;
}

export default async function FacturacionPage({ searchParams }: { searchParams: Promise<{ restauranteId?: string }> }) {
  const { restauranteId } = await searchParams;
  const { restaurantes, seleccionado } = await resolverLocalSeleccionado(restauranteId);
  if (!seleccionado) {
    return <SinAccesoLocal email={await getEmailActual()} />;
  }
  if (seleccionado.rol !== 'admin') {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="administrar">
        <p className="p-6 text-sm">Solo el administrador del local configura la facturación electrónica.</p>
      </DashboardShell>
    );
  }

  const id = seleccionado.id;
  let db;
  try {
    db = createAdminClient();
  } catch {
    return (
      <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="administrar">
        <p className="m-6 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          Falta la variable SUPABASE_SECRET_KEY en Vercel: sin ella el servidor no puede guardar certificados ni enviar a la DIAN.
        </p>
      </DashboardShell>
    );
  }
  const [{ data: local }, { data: secreto }, { data: numeraciones }, { data: documentos }, estado] = await Promise.all([
    db.from('facturacion_local').select('*').eq('restaurante_id', id).maybeSingle(),
    db.from('facturacion_secreto').select('certificado, software_pin').eq('restaurante_id', id).maybeSingle(),
    db.from('numeracion_dian').select('documento, ambiente, prefijo, resolucion, desde, hasta, siguiente, fecha_hasta').eq('restaurante_id', id).eq('activa', true).order('documento'),
    db.from('documento_dian').select('estado, set_pruebas').eq('restaurante_id', id),
    estadoFacturacion(id),
  ]);
  const emisor = (local?.emisor ?? {}) as Partial<Emisor>;
  const faltan = faltantesEmisor(emisor);
  const tieneCert = Boolean(secreto?.certificado);
  const tienePin = Boolean(secreto?.software_pin);
  const set = (documentos ?? []).filter(d => d.set_pruebas);
  const pendientes = (documentos ?? []).filter(d => !d.set_pruebas && d.estado === 'pendiente').length;
  const numPruebas = (numeraciones ?? []).some(n => n.documento === 'factura' && n.ambiente === 'pruebas');
  const numProd = (numeraciones ?? []).some(n => n.documento === 'factura' && n.ambiente === 'produccion');
  const porVencer = venceEnMenosDe30Dias(local?.certificado_vence);

  return (
    <DashboardShell restaurantes={restaurantes} restauranteSeleccionado={seleccionado} seccion="administrar">
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        <Card>
          <CardHeader>
            <CardTitle>Facturación electrónica</CardTitle>
            <CardDescription>
              {`Estado: ${estado.conectada ? 'conectada' : 'sin conectar'} · ${estado.proveedor === 'dian' ? 'DIAN directo' : 'Factus'} · ${estado.prueba ? 'pruebas' : 'producción'}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ProveedorForm restauranteId={id} proveedor={local?.proveedor ?? 'factus'} ambiente={local?.ambiente ?? 'pruebas'} />
            <ol className="flex flex-col gap-1 text-sm">
              <Paso hecho={llaveConfigurada()}>Llave de cifrado en el servidor (FACTURACION_LLAVE)</Paso>
              <Paso hecho={faltan.length === 0}>{faltan.length === 0 ? 'Datos del RUT completos' : `Datos del RUT: faltan ${faltan.join(', ')}`}</Paso>
              <Paso hecho={Boolean(local?.software_id) && tienePin}>Software propio registrado en la DIAN (Software ID y PIN)</Paso>
              <Paso hecho={tieneCert && !porVencer}>
                {tieneCert ? `Certificado de ${local?.certificado_titular ?? ''}, vence ${formatearFechaHora(local?.certificado_vence)}${porVencer ? ' — ¡renuévalo ya!' : ''}` : 'Certificado digital (.p12)'}
              </Paso>
              <Paso hecho={numPruebas}>Numeración de pruebas (SETP)</Paso>
              <Paso hecho={set.some(d => d.estado === 'aceptado')}>{`Set de pruebas enviado (${set.filter(d => d.estado === 'aceptado').length} aceptados de ${set.length})`}</Paso>
              <Paso hecho={Boolean(local?.habilitado_en)}>Habilitado por la DIAN</Paso>
              <Paso hecho={numProd}>Numeración de producción</Paso>
            </ol>
            {pendientes > 0 && (
              <div className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p>{`${pendientes} documento(s) esperando respuesta de la DIAN.`}</p>
                <ReintentarPendientes restauranteId={id} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>1. Datos del emisor y del software</CardTitle>
            <CardDescription>Tal como aparecen en el RUT del titular del local y en el portal de habilitación de la DIAN.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmisorForm restauranteId={id} emisor={emisor} softwareId={local?.software_id ?? ''} testSetId={local?.test_set_id ?? ''} tienePin={tienePin} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Certificado digital</CardTitle>
            <CardDescription>Firma de cada factura. Lo vende una entidad de certificación acreditada por la ONAC (Certicámara, GSE, Andes SCD…).</CardDescription>
          </CardHeader>
          <CardContent><CertificadoForm restauranteId={id} /></CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Numeración</CardTitle>
            <CardDescription>Para pruebas: prefijo SETP, 990000000 a 995000000, resolución 18760000001 y la clave técnica del set. Las notas crédito no necesitan resolución.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {(numeraciones ?? []).length > 0 && (
              <ul className="text-sm">
                {(numeraciones ?? []).map(n => (
                  <li key={`${n.documento}-${n.ambiente}`}>
                    {`${n.documento.replace('_', ' ')} · ${n.ambiente} · ${n.prefijo}${n.desde}–${n.prefijo}${n.hasta} · sigue ${n.prefijo}${n.siguiente}${n.fecha_hasta ? ` · vence ${n.fecha_hasta}` : ''}`}
                  </li>
                ))}
              </ul>
            )}
            <NumeracionForm restauranteId={id} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>4. Habilitación ante la DIAN</CardTitle>
            <CardDescription>Con el local en «DIAN directo» y «Pruebas», envía el set y revisa el resultado aquí y en el portal de la DIAN.</CardDescription>
          </CardHeader>
          <CardContent><SetPruebas restauranteId={id} habilitado={Boolean(local?.habilitado_en)} /></CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
