'use client';

import type { MovimientoLeido } from '@/utils/Transacciones';
import { BellRing, Copy, FileUp, Loader2, Plus, Smartphone, Trash2 } from 'lucide-react';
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
import { conectarCelularAction, desconectarCelularAction } from './actions';

export type Cuenta = {
  id: number;
  entidad: string;
  numero: string;
  titular: string | null;
  activa: boolean;
  aviso_conectado_en: string | null;
  ultimo_aviso_en: string | null;
  ultimo_aviso_texto: string | null;
};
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

export function CuentasLocal({ restauranteId, cuentas, urlAviso }: { restauranteId: number; cuentas: Cuenta[]; urlAviso: string }) {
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
      <ul className="flex flex-col gap-2">
        {cuentas.map(c => <CuentaConAviso key={c.id} cuenta={c} urlAviso={urlAviso} />)}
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
      fecha: m.fecha,
      hora: m.hora,
      descripcion: m.descripcion,
      contraparte: m.contraparte,
      valor: m.valor,
      saldo: m.saldo,
      referencia: m.referencia,
      huella: m.huella,
    }));
    // Los ingresos que ya llegaron como aviso del celular se completan en vez de repetirse
    const { data, error: e } = await createClient().rpc('importar_extracto', { p_cuenta_id: vista.cuentaId, p_filas: filas });
    setGuardando(false);
    if (e) {
      setError(`No se pudo guardar: ${e.message}`);
      return;
    }
    const r = (data as { nuevos: number; cruzados: number; repetidos: number }[] | null)?.[0];
    setOk(`${[
      `${r?.nuevos ?? 0} movimientos nuevos guardados`,
      r?.cruzados ? `${r.cruzados} confirmaron avisos del celular` : '',
      r?.repetidos ? `${r.repetidos} ya estaban` : '',
    ].filter(Boolean).join('; ')}.`);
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
                  {t.origen === 'aviso' && <span className="ml-2 rounded bg-sky-500/15 px-1.5 py-0.5 text-xs text-sky-700 dark:text-sky-300">aviso del celular</span>}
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

function haceCuanto(fecha: string | null) {
  if (!fecha) {
    return 'nunca';
  }
  const min = Math.round((Date.now() - Date.parse(fecha)) / 60000);
  if (min < 1) {
    return 'hace un momento';
  }
  if (min < 60) {
    return `hace ${min} min`;
  }
  if (min < 48 * 60) {
    return `hace ${Math.round(min / 60)} h`;
  }
  return `hace ${Math.round(min / 1440)} días`;
}

function Copiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium">{etiqueta}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 rounded bg-muted px-2 py-1.5 text-xs break-all">{valor}</code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(valor);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
        >
          <Copy className="size-4" />
          {copiado ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}

function CuentaConAviso({ cuenta, urlAviso }: { cuenta: Cuenta; urlAviso: string }) {
  const router = useRouter();
  const [clave, setClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const conectado = !!cuenta.aviso_conectado_en;

  const conectar = async () => {
    if (conectado) {
      // eslint-disable-next-line no-alert
      if (!window.confirm('Se creará una clave nueva y el celular conectado antes dejará de enviar avisos. ¿Seguir?')) {
        return;
      }
    }
    setOcupado(true);
    const r = await conectarCelularAction(cuenta.id);
    setOcupado(false);
    setError(r.error ?? null);
    setClave(r.clave ?? null);
    router.refresh();
  };

  const desconectar = async () => {
    // eslint-disable-next-line no-alert
    if (!window.confirm('El celular dejará de enviar avisos de esta cuenta. ¿Desconectar?')) {
      return;
    }
    setOcupado(true);
    const r = await desconectarCelularAction(cuenta.id);
    setOcupado(false);
    setError(r.error ?? null);
    setClave(null);
    router.refresh();
  };

  const cuerpo = '{"titulo": "[notification_title]", "texto": "[notification]"}';

  return (
    <li className="flex flex-col gap-3 rounded-md border px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span>
            <span className="font-medium">{nombreCuenta(cuenta)}</span>
            {cuenta.titular && <span className="text-muted-foreground">{` · ${cuenta.titular}`}</span>}
          </span>
          {conectado
            ? (
                <span className="flex items-center gap-1 text-xs text-emerald-600">
                  <BellRing className="size-3.5" />
                  {`Avisos del celular activos · último aviso ${haceCuanto(cuenta.ultimo_aviso_en)}`}
                </span>
              )
            : <span className="text-xs text-muted-foreground">Sin avisos en vivo: solo se ven los movimientos del extracto.</span>}
          {conectado && cuenta.ultimo_aviso_texto && (
            <span className="truncate text-xs text-muted-foreground" title={cuenta.ultimo_aviso_texto}>{`Último texto recibido: ${cuenta.ultimo_aviso_texto}`}</span>
          )}
        </div>
        <Button type="button" size="sm" variant={conectado ? 'outline' : 'default'} onClick={conectar} disabled={ocupado}>
          <Smartphone className="size-4" />
          {conectado ? 'Nueva clave' : 'Conectar celular'}
        </Button>
        {conectado && <Button type="button" size="sm" variant="ghost" onClick={desconectar} disabled={ocupado}>Desconectar</Button>}
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {clave && (
        <div className="flex flex-col gap-3 rounded-md bg-muted/40 p-3">
          <p className="font-medium">Configura el celular Android donde está abierto este Nequi</p>
          <p className="text-xs text-amber-600">Copia la clave ahora: no se vuelve a mostrar. Si la pierdes, crea una nueva.</p>
          <Copiable etiqueta="Dirección (URL)" valor={urlAviso} />
          <Copiable etiqueta="Clave (encabezado x-kuenta-clave)" valor={clave} />
          <Copiable etiqueta="Cuerpo (JSON)" valor={cuerpo} />
          <ol className="list-decimal space-y-1.5 pl-5 text-xs">
            <li>
              Instala
              <strong>MacroDroid</strong>
              {' '}
              desde Play Store (la versión gratis alcanza).
            </li>
            <li>
              Crea una macro.
              {' '}
              <strong>Disparador:</strong>
              {' Notificaciones → Notificación recibida → app '}
              <strong>Nequi</strong>
              {' → «Cualquier contenido». Acepta el permiso de acceso a notificaciones.'}
            </li>
            <li>
              <strong>Acción:</strong>
              {' busca «HTTP Request» (Solicitud HTTP). Método '}
              <strong>POST</strong>
              {', pega la URL. En el cuerpo elige tipo '}
              <strong>application/json</strong>
              {' y pega el cuerpo. Si los textos entre corchetes no se reconocen, bórralos y elige con el botón de «texto mágico» el título y el texto de la notificación.'}
            </li>
            <li>
              {'En los encabezados (headers) agrega el nombre '}
              <code>x-kuenta-clave</code>
              {' con la clave como valor.'}
            </li>
            <li>Guarda la macro y déjala activa.</li>
            <li>En los ajustes de Android, quita la optimización de batería a MacroDroid para que no se cierre.</li>
            <li>En Nequi, deja activadas las notificaciones de dinero recibido y que muestren el valor.</li>
            <li>Haz una prueba: envía $1.000 a esta cuenta. Debe aparecer aquí y como aviso en caja en unos segundos.</li>
          </ol>
          <p className="text-xs text-muted-foreground">Solo se guardan los pagos que entran. Lo que sale de la cuenta y la publicidad de Nequi se ignoran.</p>
        </div>
      )}
    </li>
  );
}
