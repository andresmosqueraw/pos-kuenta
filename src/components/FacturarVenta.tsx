'use client';

import type { FacturaDeVenta, ResultadoFactura } from '@/services/factura-electronica.service';
import type { ClienteFactura, TipoDocumento } from '@/utils/FacturaElectronica';
import { ExternalLink, FileCheck2, FileText, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { TIPOS_DOCUMENTO } from '@/utils/FacturaElectronica';

/** Número y enlace de una factura ya emitida. */
export function FacturaEmitida({ factura, className }: { factura: FacturaDeVenta; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400', className)}>
      <FileCheck2 className="size-4 shrink-0" />
      <span>{`Factura electrónica ${factura.numero ?? ''}`}</span>
      {factura.url_publica && (
        <a href={factura.url_publica} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-4">
          Ver
          <ExternalLink className="size-3" />
        </a>
      )}
    </span>
  );
}

/**
 * Botón opcional para emitir la factura electrónica de una venta ya cobrada.
 * Si no se toca, la venta queda solo con el recibo normal.
 */
export function FacturarVenta({
  ventaId,
  facturaInicial = null,
  alAbrir,
  size = 'default',
}: {
  ventaId: number;
  facturaInicial?: FacturaDeVenta | null;
  alAbrir?: () => void;
  size?: 'default' | 'sm';
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [factura, setFactura] = useState<FacturaDeVenta | null>(facturaInicial);
  const [prueba, setPrueba] = useState(false);
  const [conDatos, setConDatos] = useState(false);
  const [documento, setDocumento] = useState<TipoDocumento>('13');
  const [numero, setNumero] = useState('');
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (factura) {
    return (
      <span className="inline-flex flex-col gap-0.5">
        <FacturaEmitida factura={factura} />
        {prueba && <span className="text-xs text-muted-foreground">Emitida en modo de prueba: no tiene validez ante la DIAN.</span>}
      </span>
    );
  }

  const emitir = async () => {
    setError(null);
    setEnviando(true);
    const cliente: ClienteFactura = conDatos
      ? { tipo: 'cliente', documento, numero: numero.trim(), nombre: nombre.trim(), correo: correo.trim() || undefined }
      : { tipo: 'consumidor_final' };
    try {
      const r = await fetch('/api/factura/emitir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ventaId, cliente }),
      });
      const data = (await r.json().catch(() => ({ ok: false, error: 'No se pudo emitir la factura.' }))) as ResultadoFactura;
      if (!data.ok) {
        setError(data.error);
        return;
      }
      setFactura(data.factura);
      setPrueba(data.prueba);
      setAbierto(false);
      router.refresh();
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          alAbrir?.();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size={size}>
          <FileText className="size-4" />
          Factura electrónica
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Factura electrónica · Venta #${ventaId}`}</DialogTitle>
          <DialogDescription>Se envía a la DIAN. Hazla solo si el cliente la pide.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="A nombre de">
          {[
            { valor: false, texto: 'Consumidor final' },
            { valor: true, texto: 'Con datos del cliente' },
          ].map(o => (
            <button
              key={o.texto}
              type="button"
              role="radio"
              aria-checked={conDatos === o.valor}
              onClick={() => setConDatos(o.valor)}
              className={cn(
                'rounded-md border px-3 py-2 text-sm',
                conDatos === o.valor ? 'border-2 border-primary font-medium' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {o.texto}
            </button>
          ))}
        </div>

        {conDatos && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-[12rem_1fr] gap-2">
              <div className="flex flex-col gap-1.5">
                <Label>Documento</Label>
                <Select value={documento} onValueChange={v => setDocumento(v as TipoDocumento)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIPOS_DOCUMENTO.map(t => <SelectItem key={t.codigo} value={t.codigo}>{t.nombre}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`fe-num-${ventaId}`}>Número</Label>
                <Input
                  id={`fe-num-${ventaId}`}
                  inputMode={documento === '41' ? 'text' : 'numeric'}
                  placeholder={documento === '31' ? 'NIT sin dígito de verificación' : 'Sin puntos'}
                  value={numero}
                  onChange={e => setNumero(e.target.value.replace(/[\s.-]/g, ''))}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`fe-nom-${ventaId}`}>{documento === '31' ? 'Razón social' : 'Nombre completo'}</Label>
              <Input id={`fe-nom-${ventaId}`} value={nombre} onChange={e => setNombre(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`fe-mail-${ventaId}`}>Correo (opcional, para enviarle la factura)</Label>
              <Input id={`fe-mail-${ventaId}`} type="email" value={correo} onChange={e => setCorreo(e.target.value)} />
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" onClick={emitir} disabled={enviando}>
            {enviando && <Loader2 className="size-4 animate-spin" />}
            {enviando ? 'Enviando a la DIAN…' : 'Emitir factura'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
