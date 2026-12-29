'use client';

import type { ClienteGuardado, FacturaDeVenta, ResultadoFactura } from '@/services/factura-electronica.service';
import type { ClienteFactura, TipoDocumento } from '@/utils/FacturaElectronica';
import { ExternalLink, FileCheck2, FileText, Loader2, Search, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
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
      <span>{`${factura.global ? 'Incluida en la factura global' : 'Factura electrónica'} ${factura.numero ?? ''}`}</span>
      {factura.estado === 'pendiente' && <span className="text-xs text-amber-700 dark:text-amber-400">(enviándose a la DIAN)</span>}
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
/** Busca entre los clientes guardados del local mientras se escribe. */
function useClientesGuardados(restauranteId: number | undefined, texto: string, activo: boolean) {
  const [clientes, setClientes] = useState<ClienteGuardado[]>([]);
  useEffect(() => {
    if (!restauranteId || !activo) {
      return;
    }
    const control = new AbortController();
    const espera = setTimeout(() => {
      fetch(`/api/factura/clientes?restauranteId=${restauranteId}&q=${encodeURIComponent(texto.trim())}`, { signal: control.signal })
        .then(r => r.json())
        .then((d: { clientes?: ClienteGuardado[] }) => setClientes(d.clientes ?? []))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(espera);
      control.abort();
    };
  }, [restauranteId, texto, activo]);
  return clientes;
}

export function FacturarVenta({
  ventaId,
  restauranteId,
  facturaInicial = null,
  alAbrir,
  size = 'default',
  activa = true,
}: {
  /** false: el local aún no tiene la facturación conectada; se puede ver todo pero no enviar */
  activa?: boolean;
  /** null mientras el cobro se registra: se puede abrir y llenar, y se emite cuando llegue el número */
  ventaId: number | null;
  /** Para buscar entre los clientes guardados del local */
  restauranteId?: number;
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
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const clientes = useClientesGuardados(restauranteId, busqueda, abierto && conDatos);

  if (factura) {
    return (
      <span className="inline-flex flex-col gap-0.5">
        <FacturaEmitida factura={factura} />
        {prueba && <span className="text-xs text-muted-foreground">Emitida en modo de prueba: no tiene validez ante la DIAN.</span>}
      </span>
    );
  }

  const elegir = (c: ClienteGuardado) => {
    setDocumento(c.documento);
    setNumero(c.numero);
    setNombre(c.nombre);
    setCorreo(c.correo ?? '');
    setBusqueda('');
  };

  const emitir = async () => {
    if (ventaId === null) {
      return;
    }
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
          <DialogTitle>{ventaId === null ? 'Factura electrónica · registrando la venta…' : `Factura electrónica · Venta #${ventaId}`}</DialogTitle>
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
            {restauranteId && (
              <div className="flex flex-col gap-1.5">
                <div className="relative">
                  <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="Buscar cliente guardado"
                    placeholder="Buscar cliente guardado (cédula, NIT o nombre)"
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    className="pl-8"
                  />
                </div>
                {clientes.length > 0 && (
                  <div className="flex max-h-36 flex-col overflow-y-auto rounded-md border">
                    {clientes.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => elegir(c)}
                        className="flex items-center gap-2 border-b px-3 py-1.5 text-left text-sm last:border-0 hover:bg-muted"
                      >
                        <UserRound className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{c.nombre}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.numero}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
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

        {!activa && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            Este local todavía no tiene la facturación electrónica conectada con la DIAN. Puedes revisar todo, pero no se envía.
          </p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" onClick={emitir} disabled={enviando || !activa || ventaId === null}>
            {(enviando || ventaId === null) && <Loader2 className="size-4 animate-spin" />}
            {ventaId === null ? 'Registrando la venta…' : enviando ? 'Enviando a la DIAN…' : 'Emitir factura'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
