'use client';

import type { MovimientoLeido } from '@/utils/Transacciones';
import { FileUp, Loader2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createClient } from '@/libs/supabase/client';
import { formatearPesos } from '@/utils/Moneda';
import { PdfConClave, textoDePdf } from '@/utils/TextoPdf';
import { conHuellas, saltosDeSaldo } from '@/utils/Transacciones';

export type Cuenta = { id: number; entidad: string; numero: string; titular: string | null; activa: boolean };
export type Transaccion = {
  id: number;
  cuenta_id: number;
  fecha: string;
  hora: string | null;
  descripcion: string;
  contraparte: string | null;
  valor: number;
  saldo: number | null;
  referencia: string | null;
  origen: string;
};

const ENTIDADES = [
  { id: 'nequi', nombre: 'Nequi' },
  { id: 'daviplata', nombre: 'Daviplata' },
  { id: 'bancolombia', nombre: 'Bancolombia' },
  { id: 'davivienda', nombre: 'Davivienda' },
  { id: 'otro', nombre: 'Otro banco' },
];
const nombreEntidad = (id: string) => ENTIDADES.find(e => e.id === id)?.nombre ?? id;
const nombreCuenta = (c: Cuenta) => `${nombreEntidad(c.entidad)} ${c.numero}`;

export function CuentasLocal({ restauranteId, cuentas }: { restauranteId: number; cuentas: Cuenta[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [entidad, setEntidad] = useState('nequi');
  const [numero, setNumero] = useState('');
  const [titular, setTitular] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const limpio = numero.replace(/[^\d-]/g, '');
    if (limpio.length < 6) {
      setError('Escribe el número de la cuenta o el celular de Nequi.');
      return;
    }
    setGuardando(true);
    const { error: e } = await createClient().from('cuenta_bancaria').insert({ restaurante_id: restauranteId, entidad, numero: limpio, titular: titular.trim() || null });
    setGuardando(false);
    if (e) {
      setError(e.code === '23505' ? 'Esa cuenta ya está registrada.' : e.message);
      return;
    }
    setNumero('');
    setTitular('');
    setError(null);
    setAbierto(false);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3">
      {cuentas.length === 0 && <p className="text-sm text-muted-foreground">Este local no tiene cuentas registradas.</p>}
      <ul className="flex flex-wrap gap-2">
        {cuentas.map(c => (
          <li key={c.id} className="rounded-md border px-3 py-2 text-sm">
            <span className="font-medium">{nombreCuenta(c)}</span>
            {c.titular && <span className="text-muted-foreground">{` · ${c.titular}`}</span>}
          </li>
        ))}
      </ul>
      {abierto
        ? (
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-4 sm:items-end">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="entidadCuenta">Entidad</Label>
                <Select value={entidad} onValueChange={setEntidad}>
                  <SelectTrigger id="entidadCuenta" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ENTIDADES.map(e => <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="numeroCuenta">Número o celular</Label>
                <Input id="numeroCuenta" inputMode="numeric" value={numero} onChange={e => setNumero(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="titularCuenta">Titular (opcional)</Label>
                <Input id="titularCuenta" value={titular} onChange={e => setTitular(e.target.value)} />
              </div>
              <Button type="button" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cuenta'}</Button>
              {error && <p role="alert" className="text-sm text-destructive sm:col-span-4">{error}</p>}
            </div>
          )
        : (
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setAbierto(true)}>
              <Plus className="size-4" />
              Agregar cuenta
            </Button>
          )}
    </div>
  );
}

type Vista = { cuentaId: number; movimientos: (MovimientoLeido & { huella: string })[]; malos: number[] };

export function ImportarExtracto({ restauranteId, cuentas }: { restauranteId: number; cuentas: Cuenta[] }) {
  const router = useRouter();
  const [cuentaId, setCuentaId] = useState(String(cuentas[0]?.id ?? ''));
  const [archivo, setArchivo] = useState<File | null>(null);
  const [clave, setClave] = useState('');
  const [pideClave, setPideClave] = useState(false);
  const [anio, setAnio] = useState(String(new Date().getFullYear()));
  const [avance, setAvance] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cuenta = cuentas.find(c => String(c.id) === cuentaId);

  const elegirArchivo = (f: File | null) => {
    setArchivo(f);
    setVista(null);
    setError(null);
  };

  const leer = async () => {
    if (!archivo || !cuenta) {
      return;
    }
    setError(null);
    setOk(null);
    setVista(null);
    setAvance('Abriendo el PDF…');
    try {
      const paginas = await textoDePdf(archivo, clave || undefined);
      setPideClave(false);
      if (paginas.every(p => !p.trim())) {
        throw new Error('El PDF no tiene texto (parece escaneado). Descarga el extracto original desde la app del banco.');
      }
      const todos: MovimientoLeido[] = [];
      for (let i = 0; i < paginas.length; i++) {
        if (!paginas[i]!.trim()) {
          continue;
        }
        setAvance(`Leyendo página ${i + 1} de ${paginas.length}…`);
        const r = await fetch('/api/transacciones/leer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restauranteId, texto: paginas[i], entidad: nombreEntidad(cuenta.entidad), anio }),
        });
        const datos = await r.json().catch(() => ({})) as { movimientos?: MovimientoLeido[]; error?: string };
        if (!r.ok) {
          throw new Error(datos.error ?? `No se pudo leer la página ${i + 1}.`);
        }
        todos.push(...(datos.movimientos ?? []));
      }
      if (todos.length === 0) {
        throw new Error('No se encontraron movimientos en el extracto.');
      }
      setVista({ cuentaId: cuenta.id, movimientos: conHuellas(todos), malos: saltosDeSaldo(todos) });
    } catch (e) {
      if (e instanceof PdfConClave) {
        setPideClave(true);
      }
      setError(e instanceof Error ? e.message : 'No se pudo leer el extracto.');
    } finally {
      setAvance(null);
    }
  };

  const guardar = async () => {
    if (!vista) {
      return;
    }
    setGuardando(true);
    const filas = vista.movimientos.map(m => ({
      cuenta_id: vista.cuentaId,
      restaurante_id: restauranteId,
      fecha: m.fecha,
      hora: m.hora,
      descripcion: m.descripcion,
      contraparte: m.contraparte,
      valor: m.valor,
      saldo: m.saldo,
      referencia: m.referencia,
      origen: 'extracto',
      huella: m.huella,
    }));
    const { data, error: e } = await createClient()
      .from('transaccion_bancaria')
      .upsert(filas, { onConflict: 'cuenta_id,huella', ignoreDuplicates: true })
      .select('id');
    setGuardando(false);
    if (e) {
      setError(`No se pudo guardar: ${e.message}`);
      return;
    }
    const nuevos = data?.length ?? 0;
    setOk(`${nuevos} movimientos nuevos guardados${filas.length > nuevos ? `; ${filas.length - nuevos} ya estaban` : ''}.`);
    setVista(null);
    setArchivo(null);
    setClave('');
    router.refresh();
  };

  const entradas = vista?.movimientos.filter(m => m.valor > 0).reduce((s, m) => s + m.valor, 0) ?? 0;
  const salidas = vista?.movimientos.filter(m => m.valor < 0).reduce((s, m) => s + m.valor, 0) ?? 0;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div>
        <h3 className="text-sm font-semibold">Importar extracto</h3>
        <p className="text-xs text-muted-foreground">
          En Nequi: Inicio → Movimientos → Extractos, y descarga el PDF del mes. La contraseña del PDF (normalmente la cédula del titular) se usa solo en este equipo.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cuentaExtracto">Cuenta</Label>
          <Select value={cuentaId} onValueChange={setCuentaId}>
            <SelectTrigger id="cuentaExtracto" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {cuentas.map(c => <SelectItem key={c.id} value={String(c.id)}>{nombreCuenta(c)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="archivoExtracto">Extracto (PDF)</Label>
          <Input
            id="archivoExtracto"
            type="file"
            accept="application/pdf,.pdf"
            onChange={e => elegirArchivo(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="anioExtracto">Año del extracto</Label>
          <Input id="anioExtracto" inputMode="numeric" value={anio} onChange={e => setAnio(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </div>
        {pideClave && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="claveExtracto">Contraseña del PDF</Label>
            <Input id="claveExtracto" type="password" autoComplete="off" value={clave} onChange={e => setClave(e.target.value)} />
          </div>
        )}
        <Button type="button" onClick={leer} disabled={!archivo || !!avance}>
          {avance ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
          {avance ?? 'Leer extracto'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {ok && <p role="status" className="text-sm text-emerald-600">{ok}</p>}

      {vista && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            {`${vista.movimientos.length} movimientos: entraron ${formatearPesos(entradas)} y salieron ${formatearPesos(Math.abs(salidas))}. Revisa antes de guardar.`}
          </p>
          {vista.malos.length > 0 && (
            <p className="text-sm text-amber-600">
              {`El saldo no cuadra en ${vista.malos.length} renglones (marcados en amarillo). Puede que la IA haya leído mal un valor; compáralos con el PDF.`}
            </p>
          )}
          <div className="max-h-96 overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-2 py-1.5">Fecha</th>
                  <th className="px-2 py-1.5">Descripción</th>
                  <th className="px-2 py-1.5 text-right">Valor</th>
                  <th className="px-2 py-1.5 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {vista.movimientos.map((m, i) => (
                  <tr key={m.huella} className={`border-b last:border-0 ${vista.malos.includes(i) ? 'bg-amber-500/10' : ''}`}>
                    <td className="px-2 py-1.5 whitespace-nowrap">{`${m.fecha}${m.hora ? ` ${m.hora}` : ''}`}</td>
                    <td className="px-2 py-1.5">{m.descripcion}</td>
                    <td className={`px-2 py-1.5 text-right whitespace-nowrap ${m.valor > 0 ? 'text-emerald-600' : ''}`}>{formatearPesos(m.valor)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap text-muted-foreground">{m.saldo == null ? '' : formatearPesos(m.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button type="button" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : `Guardar ${vista.movimientos.length} movimientos`}</Button>
            <Button type="button" variant="ghost" onClick={() => setVista(null)}>Descartar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TablaTransacciones({ transacciones, cuentas }: { transacciones: Transaccion[]; cuentas: Cuenta[] }) {
  const router = useRouter();
  const [borrando, setBorrando] = useState<number | null>(null);
  const porId = new Map(cuentas.map(c => [c.id, c]));

  const borrar = async (t: Transaccion) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`¿Borrar el movimiento «${t.descripcion}» de ${formatearPesos(Number(t.valor))}?`)) {
      return;
    }
    setBorrando(t.id);
    await createClient().from('transaccion_bancaria').delete().eq('id', t.id);
    setBorrando(null);
    router.refresh();
  };

  if (transacciones.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay movimientos en estas fechas. Importa el extracto de la cuenta para verlos.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-3">Fecha</th>
            {cuentas.length > 1 && <th className="py-2 pr-3">Cuenta</th>}
            <th className="py-2 pr-3">Descripción</th>
            <th className="py-2 pr-3 text-right">Valor</th>
            <th className="py-2 pr-3 text-right">Saldo</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {transacciones.map((t) => {
            const c = porId.get(t.cuenta_id);
            return (
              <tr key={t.id} className="border-b last:border-0">
                <td className="py-2 pr-3 whitespace-nowrap">{`${t.fecha}${t.hora ? ` ${t.hora.slice(0, 5)}` : ''}`}</td>
                {cuentas.length > 1 && <td className="py-2 pr-3 whitespace-nowrap">{c ? nombreCuenta(c) : ''}</td>}
                <td className="py-2 pr-3">
                  {t.descripcion}
                  {t.referencia && <span className="block text-xs text-muted-foreground">{`Ref. ${t.referencia}`}</span>}
                </td>
                <td className={`py-2 pr-3 text-right whitespace-nowrap ${Number(t.valor) > 0 ? 'text-emerald-600' : ''}`}>{formatearPesos(Number(t.valor))}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap text-muted-foreground">{t.saldo == null ? '' : formatearPesos(Number(t.saldo))}</td>
                <td className="py-2 text-right">
                  <Button type="button" size="sm" variant="ghost" onClick={() => borrar(t)} disabled={borrando === t.id} aria-label="Borrar movimiento">
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
