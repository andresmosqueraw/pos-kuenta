'use client';

import type { CategoriaGasto } from '@/utils/CategoriaGasto';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adivinarCategoria, CATEGORIAS_GASTO } from '@/utils/CategoriaGasto';
import { agregarGastoAction, editarGastoAction, eliminarGastoAction } from './actions';

export function AgregarGasto({ restauranteId, diaInicial }: { restauranteId: number; diaInicial: string }) {
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(diaInicial);
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [categoria, setCategoria] = useState<CategoriaGasto | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [guardados, setGuardados] = useState(0);
  const [pendiente, startTransition] = useTransition();

  const limpiar = () => {
    setConcepto('');
    setMonto('');
    setProveedor('');
    setCategoria('');
    setError(null);
  };

  const guardar = (otro: boolean) => {
    const valor = Number(monto.replace(/\D/g, ''));
    startTransition(async () => {
      const r = await agregarGastoAction(restauranteId, { dia, concepto, monto: valor, proveedor, categoria: categoria || undefined });
      if (r.error) {
        setError(r.error);
        return;
      }
      limpiar();
      if (otro) {
        setGuardados(n => n + 1);
      } else {
        setAbierto(false);
      }
    });
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setGuardados(0);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Plus className="size-4" />
          Agregar gasto
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar un gasto</DialogTitle>
          <DialogDescription>Para lo que no está en la libreta ni en una factura.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            guardar(false);
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid gap-1.5">
            <Label htmlFor="gasto-concepto">Qué se pagó</Label>
            <Input id="gasto-concepto" value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Ej. Aguacate, Arriendo, Gas" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="gasto-valor">Valor</Label>
              <Input
                id="gasto-valor"
                inputMode="numeric"
                value={monto ? `$ ${Number(monto).toLocaleString('es-CO')}` : ''}
                onChange={e => setMonto(e.target.value.replace(/\D/g, ''))}
                placeholder="$ 0"
                className="text-right text-lg tabular-nums"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="gasto-fecha">Fecha</Label>
              <Input id="gasto-fecha" type="date" value={dia} max={diaInicial} onChange={e => setDia(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="gasto-proveedor">
              Proveedor
              {' '}
              <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Input id="gasto-proveedor" list="lista-proveedores" value={proveedor} onChange={e => setProveedor(e.target.value)} placeholder="A quién se le pagó" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="gasto-tipo">Tipo de gasto</Label>
            <select id="gasto-tipo" value={categoria} onChange={e => setCategoria(e.target.value as CategoriaGasto | '')} className="h-9 rounded-md border bg-transparent px-2 text-sm">
              <option value="">Según lo que se pagó</option>
              {CATEGORIAS_GASTO.map(c => <option key={c.valor} value={c.valor}>{c.nombre}</option>)}
            </select>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {guardados > 0 && !error && (
            <p className="text-sm text-emerald-600">
              {guardados === 1 ? 'Gasto guardado. Puedes agregar otro.' : `${guardados} gastos guardados. Puedes agregar otro.`}
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" disabled={pendiente} onClick={() => guardar(true)}>
              Guardar y agregar otro
            </Button>
            <Button type="submit" disabled={pendiente} className="gap-1">
              {pendiente && <Loader2 className="size-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EliminarGasto({ id, concepto }: { id: number; concepto: string }) {
  const [pendiente, startTransition] = useTransition();
  // Primer toque pide confirmar; el segundo elimina
  const [confirmar, setConfirmar] = useState(false);

  if (confirmar) {
    return (
      <Button
        variant="destructive"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={pendiente}
        onBlur={() => !pendiente && setConfirmar(false)}
        onClick={() => startTransition(async () => {
          await eliminarGastoAction(id);
          setConfirmar(false);
        })}
      >
        {pendiente ? <Loader2 className="size-3.5 animate-spin" /> : '¿Eliminar?'}
      </Button>
    );
  }

  return (
    <Button variant="ghost" size="icon" className="size-7" aria-label={`Eliminar ${concepto}`} onClick={() => setConfirmar(true)}>
      <Trash2 className="size-3.5" />
    </Button>
  );
}

type GastoEditable = { id: number; dia: string; concepto: string; monto: number; cantidad: number | null; proveedor: string | null; categoria: CategoriaGasto | null };

export function EditarGasto({ gasto, hoy }: { gasto: GastoEditable; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(gasto.dia);
  const [concepto, setConcepto] = useState(gasto.concepto);
  const [monto, setMonto] = useState(String(gasto.monto));
  const [cantidad, setCantidad] = useState(gasto.cantidad == null ? '' : String(gasto.cantidad));
  const [proveedor, setProveedor] = useState(gasto.proveedor ?? '');
  const [categoria, setCategoria] = useState<CategoriaGasto>(() => gasto.categoria ?? adivinarCategoria(gasto.concepto));
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const reiniciar = () => {
    setDia(gasto.dia);
    setConcepto(gasto.concepto);
    setMonto(String(gasto.monto));
    setCantidad(gasto.cantidad == null ? '' : String(gasto.cantidad));
    setProveedor(gasto.proveedor ?? '');
    setCategoria(gasto.categoria ?? adivinarCategoria(gasto.concepto));
    setError(null);
  };

  const guardar = () => {
    const cant = cantidad.trim() === '' ? null : Number(cantidad.replace(',', '.'));
    startTransition(async () => {
      const r = await editarGastoAction(gasto.id, { dia, concepto, monto: Number(monto || 0), cantidad: cant, proveedor, categoria });
      if (r.error) {
        setError(r.error);
        return;
      }
      setAbierto(false);
    });
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          reiniciar();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Editar ${gasto.concepto}`}>
          <Pencil className="size-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar gasto</DialogTitle>
          <DialogDescription>Corrige lo que quedó mal leído o anotado.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`editar-concepto-${gasto.id}`}>Qué se pagó</Label>
            <Input id={`editar-concepto-${gasto.id}`} value={concepto} onChange={e => setConcepto(e.target.value)} />
          </div>
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`editar-valor-${gasto.id}`}>Valor</Label>
              <Input
                id={`editar-valor-${gasto.id}`}
                inputMode="numeric"
                value={monto ? `$ ${Number(monto).toLocaleString('es-CO')}` : ''}
                onChange={e => setMonto(e.target.value.replace(/\D/g, ''))}
                placeholder="$ 0"
                className="text-right text-lg tabular-nums"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`editar-cantidad-${gasto.id}`}>Cantidad</Label>
              <Input id={`editar-cantidad-${gasto.id}`} inputMode="decimal" value={cantidad} onChange={e => setCantidad(e.target.value)} placeholder="—" className="text-right tabular-nums" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`editar-fecha-${gasto.id}`}>Fecha</Label>
              <Input id={`editar-fecha-${gasto.id}`} type="date" value={dia} max={hoy} onChange={e => setDia(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`editar-proveedor-${gasto.id}`}>Proveedor</Label>
              <Input id={`editar-proveedor-${gasto.id}`} list="lista-proveedores" value={proveedor} onChange={e => setProveedor(e.target.value)} placeholder="(opcional)" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`editar-tipo-${gasto.id}`}>Tipo de gasto</Label>
            <select id={`editar-tipo-${gasto.id}`} value={categoria} onChange={e => setCategoria(e.target.value as CategoriaGasto)} className="h-9 rounded-md border bg-transparent px-2 text-sm">
              {CATEGORIAS_GASTO.map(c => <option key={c.valor} value={c.valor}>{c.nombre}</option>)}
            </select>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" disabled={pendiente} onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pendiente} className="gap-1">
              {pendiente && <Loader2 className="size-4 animate-spin" />}
              Guardar cambios
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
