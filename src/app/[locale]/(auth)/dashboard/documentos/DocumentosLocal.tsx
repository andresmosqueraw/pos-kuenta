'use client';

import { Download, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createClient } from '@/libs/supabase/client';

export type DocumentoLocal = {
  id: number;
  tipo: TipoDocumentoLocal;
  nombre: string;
  ruta: string;
  mime: string | null;
  tamano: number | null;
  vence: string | null;
  notas: string | null;
  creado_en: string;
};

type TipoDocumentoLocal = 'rut' | 'camara_comercio' | 'cedula' | 'certificado_firma' | 'resolucion_dian' | 'contrato' | 'otro';

const TIPOS: { id: TipoDocumentoLocal; nombre: string; ayuda: string; basico?: boolean }[] = [
  { id: 'rut', nombre: 'RUT', ayuda: 'Actualizado, con responsabilidades (casilla 53).', basico: true },
  { id: 'cedula', nombre: 'Cédula del titular', ayuda: 'Por ambos lados.', basico: true },
  { id: 'camara_comercio', nombre: 'Cámara de Comercio', ayuda: 'Solo si es empresa o comerciante inscrito. Vence a los 30 días para trámites.' },
  { id: 'certificado_firma', nombre: 'Certificado de firma digital', ayuda: 'Constancia de compra y fecha de vencimiento. El .p12 se sube en Facturación.' },
  { id: 'resolucion_dian', nombre: 'Resolución de facturación DIAN', ayuda: 'Formulario 1876 con el rango autorizado.' },
  { id: 'contrato', nombre: 'Contratos', ayuda: 'Arriendo, proveedores, empleados…' },
  { id: 'otro', nombre: 'Otros', ayuda: 'Permisos, Sayco, bomberos, sanidad…' },
];

const BUCKET = 'documentos-local';
const MAX_BYTES = 20 * 1024 * 1024;

function hoy() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function estadoVencimiento(vence: string | null) {
  if (!vence) {
    return null;
  }
  const dias = Math.round((Date.parse(vence) - Date.parse(hoy())) / 864e5);
  if (dias < 0) {
    return <span className="text-xs text-destructive">{`Vencido hace ${-dias} días`}</span>;
  }
  if (dias <= 30) {
    return <span className="text-xs text-amber-600">{`Vence en ${dias} días`}</span>;
  }
  return <span className="text-xs text-muted-foreground">{`Vence ${vence}`}</span>;
}

const peso = (b: number | null) => (b == null ? '' : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export function DocumentosLocal({ restauranteId, documentos }: { restauranteId: number; documentos: DocumentoLocal[] }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoDocumentoLocal>('rut');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vence, setVence] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const subir = async () => {
    setError(null);
    setOk(null);
    if (!archivo) {
      setError('Elige el archivo.');
      return;
    }
    if (archivo.size > MAX_BYTES) {
      setError('El archivo pesa más de 20 MB.');
      return;
    }
    setSubiendo(true);
    const supabase = createClient();
    const limpio = archivo.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\w.-]+/g, '_').slice(-80);
    const ruta = `${restauranteId}/${tipo}/${crypto.randomUUID()}-${limpio}`;
    const { error: e1 } = await supabase.storage.from(BUCKET).upload(ruta, archivo, { contentType: archivo.type || 'application/octet-stream' });
    if (e1) {
      setSubiendo(false);
      setError(`No se pudo subir: ${e1.message}`);
      return;
    }
    const { error: e2 } = await supabase.from('documento_local').insert({
      restaurante_id: restauranteId,
      tipo,
      nombre: archivo.name,
      ruta,
      mime: archivo.type || null,
      tamano: archivo.size,
      vence: vence || null,
      notas: notas.trim() || null,
    });
    setSubiendo(false);
    if (e2) {
      await supabase.storage.from(BUCKET).remove([ruta]);
      setError(`No se pudo guardar: ${e2.message}`);
      return;
    }
    setArchivo(null);
    setVence('');
    setNotas('');
    setOk('Documento guardado.');
    router.refresh();
  };

  const abrir = async (d: DocumentoLocal) => {
    setOcupado(d.id);
    const { data, error: e } = await createClient().storage.from(BUCKET).createSignedUrl(d.ruta, 120, { download: d.nombre });
    setOcupado(null);
    if (e || !data) {
      setError('No se pudo abrir el documento.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const borrar = async (d: DocumentoLocal) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`¿Borrar «${d.nombre}»? No se puede recuperar.`)) {
      return;
    }
    setOcupado(d.id);
    const supabase = createClient();
    const { error: e1 } = await supabase.from('documento_local').delete().eq('id', d.id);
    if (!e1) {
      await supabase.storage.from(BUCKET).remove([d.ruta]);
    }
    setOcupado(null);
    if (e1) {
      setError(`No se pudo borrar: ${e1.message}`);
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tipoDoc">Tipo de documento</Label>
          <Select value={tipo} onValueChange={v => setTipo(v as TipoDocumentoLocal)}>
            <SelectTrigger id="tipoDoc" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TIPOS.map(t => <SelectItem key={t.id} value={t.id}>{t.nombre}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{TIPOS.find(t => t.id === tipo)?.ayuda}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="archivoDoc">Archivo (PDF o foto, máx. 20 MB)</Label>
          <Input id="archivoDoc" type="file" accept=".pdf,image/*,.doc,.docx,.xlsx" onChange={e => setArchivo(e.target.files?.[0] ?? null)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="venceDoc">Vence (opcional)</Label>
          <Input id="venceDoc" type="date" value={vence} onChange={e => setVence(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notasDoc">Notas (opcional)</Label>
          <Input id="notasDoc" value={notas} onChange={e => setNotas(e.target.value)} placeholder="Ej. RUT actualizado en diciembre" />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {ok && <p role="status" className="text-sm text-emerald-600">{ok}</p>}
          <Button type="button" onClick={subir} disabled={subiendo || !archivo}>
            {subiendo ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {subiendo ? 'Subiendo…' : 'Subir documento'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        {TIPOS.map((t) => {
          const lista = documentos.filter(d => d.tipo === t.id);
          if (lista.length === 0 && !t.basico) {
            return null;
          }
          return (
            <section key={t.id} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t.nombre}</h3>
              {lista.length === 0 && <p className="text-sm text-amber-600">Falta subirlo.</p>}
              {lista.length > 0 && (
                <ul className="flex flex-col divide-y rounded-md border">
                  {lista.map(d => (
                    <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm">{d.nombre}</span>
                        <span className="text-xs text-muted-foreground">
                          {`Subido ${new Date(d.creado_en).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })} · ${peso(d.tamano)}${d.notas ? ` · ${d.notas}` : ''}`}
                        </span>
                        {estadoVencimiento(d.vence)}
                      </div>
                      <Button type="button" size="sm" variant="outline" onClick={() => abrir(d)} disabled={ocupado === d.id}>
                        <Download className="size-4" />
                        Ver
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => borrar(d)} disabled={ocupado === d.id} aria-label={`Borrar ${d.nombre}`}>
                        <Trash2 className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
