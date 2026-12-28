'use client';

import type { DiaParaGuardar } from './actions';
import type { Vivo } from './LecturaEnVivo';
import type { CategoriaGasto } from '@/utils/CategoriaGasto';
import type { CierreLeido, PaginaLeida, Revision, TurnoLeido } from '@/utils/LecturaGastos';
import type { PaginaImagen } from '@/utils/PaginasDocumento';
import { AlertTriangle, CheckCircle2, FileUp, ImageIcon, Loader2, Plus, Trash2, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { CATEGORIAS_GASTO, nombreCategoria } from '@/utils/CategoriaGasto';
import { diaTrabajo } from '@/utils/DiaTrabajo';
import { CAMPOS_CIERRE, fechaValida, revisarDia, sumaGastos } from '@/utils/LecturaGastos';
import { formatearPesos } from '@/utils/Moneda';
import { contarPaginas, esPdf, paginasDe } from '@/utils/PaginasDocumento';
import { guardarImportacionAction } from './actions';
import { LecturaEnVivo } from './LecturaEnVivo';

type Renglon = { id: number; concepto: string; monto: number | null; cantidad: number | null; categoria: CategoriaGasto; dudoso: boolean };

type DiaEditable = {
  clave: number;
  tipo: 'libreta' | 'factura';
  pagina: number;
  urlPagina: string;
  leidoCon: string;
  incluir: boolean;
  fecha: string;
  fechaTexto: string;
  proveedor: string;
  totalFactura: number | null;
  gastos: Renglon[];
  cierre: CierreLeido | null;
  personal: TurnoLeido[];
  /** Por qué la IA cree que el día no cuadra (vacío si cuadra) */
  cuadre: string;
};

type Paso = 'elegir' | 'leyendo' | 'revisar' | 'guardando' | 'listo';

const POR_LOTE = 60;
const REINTENTOS = 6;
/** Páginas que se leen al mismo tiempo (cada una tarda casi un minuto) */
const A_LA_VEZ = 3;

let siguienteId = 1;
const nuevoId = () => siguienteId++;

/** El día leído de la libreta no da el total "Gastos" anotado */
function descuadre(d: { tipo: string; gastos: { monto: number | null }[]; cierre: CierreLeido | null }) {
  const anotado = d.cierre?.gastos_anotados;
  return d.tipo === 'libreta' && typeof anotado === 'number' && anotado > 0 && Math.abs(sumaGastos(d.gastos) - anotado) >= 1;
}

function digitos(texto: string): number | null {
  const d = texto.replace(/\D/g, '');
  return d ? Number(d) : null;
}

const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));

export function ImportarGastos({ restauranteId }: { restauranteId: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [paso, setPaso] = useState<Paso>('elegir');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [desde, setDesde] = useState(1);
  const [hasta, setHasta] = useState(1);
  const [dias, setDias] = useState<DiaEditable[]>([]);
  const [progreso, setProgreso] = useState<{ hecho: number; total: number; estado: string }>({ hecho: 0, total: 0, estado: '' });
  const [avisos, setAvisos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ gastos: number; dias: number; reemplazados: number } | null>(null);
  const [vivo, setVivo] = useState<Vivo>({ inicio: 0, modelo: null, pensando: null, gastos: [], gastosAntes: 0 });
  const [paginaActual, setPaginaActual] = useState<number | null>(null);
  const detener = useRef(false);
  const hoy = diaTrabajo(new Date());

  const reiniciar = () => {
    detener.current = true;
    for (const d of dias) {
      URL.revokeObjectURL(d.urlPagina);
    }
    setPaso('elegir');
    setArchivo(null);
    setDias([]);
    setAvisos([]);
    setError(null);
    setResultado(null);
    setProgreso({ hecho: 0, total: 0, estado: '' });
  };

  const elegir = async (f: File | undefined) => {
    if (!f) {
      return;
    }
    setError(null);
    if (!esPdf(f) && !f.type.startsWith('image/')) {
      setError('Sube un PDF o una foto.');
      return;
    }
    setArchivo(f);
    try {
      const n = await contarPaginas(f);
      setTotalPaginas(n);
      setDesde(1);
      setHasta(n);
    } catch {
      setError('No se pudo abrir el archivo. ¿Es un PDF válido?');
      setArchivo(null);
    }
  };

  /** Pide la lectura de una página y va mostrando el avance que manda el servidor. */
  const pedirLectura = async (pagina: PaginaImagen, ultimaFecha: string | null) => {
    const r = await fetch('/api/gastos/leer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restauranteId, imagen: pagina.base64, mime: pagina.mime, ultimaFecha, enVivo: true }),
    }).catch(() => null);
    if (!r?.ok || !r.body) {
      const cuerpo = (await r?.json().catch(() => null)) as { error?: string; reintentarEn?: number | null } | null;
      return { pagina: null, estado: r?.status ?? 0, error: cuerpo?.error, reintentarEn: cuerpo?.reintentarEn };
    }
    const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let pendiente = '';
    for (;;) {
      const { done, value } = await lector.read().catch(() => ({ done: true, value: undefined }));
      pendiente += value ?? '';
      const lineas = pendiente.split('\n');
      pendiente = done ? '' : lineas.pop()!;
      for (const linea of lineas) {
        if (!linea.trim()) {
          continue;
        }
        const e = JSON.parse(linea) as
          | { tipo: 'modelo'; modelo: string }
          | { tipo: 'pensando'; texto: string }
          | { tipo: 'gasto'; concepto: string; monto: number | null }
          | { tipo: 'fin'; pagina: PaginaLeida }
          | { tipo: 'error'; error: string; reintentarEn: number | null };
        if (e.tipo === 'fin') {
          return { pagina: e.pagina };
        }
        if (e.tipo === 'error') {
          return { pagina: null, estado: e.reintentarEn ? 503 : 400, error: e.error, reintentarEn: e.reintentarEn };
        }
        if (e.tipo === 'modelo') {
          // Si un modelo falla y entra otro, se empieza a contar de nuevo lo encontrado
          setVivo(v => ({ ...v, modelo: e.modelo, pensando: null, gastos: [] }));
        } else if (e.tipo === 'pensando') {
          setVivo(v => ({ ...v, pensando: e.texto }));
        } else {
          setVivo(v => ({ ...v, gastos: [...v.gastos, { concepto: e.concepto, monto: e.monto }] }));
        }
      }
      if (done) {
        // Se cortó la conexión antes de terminar (por ejemplo, tiempo máximo del servidor)
        return { pagina: null, estado: 504, error: 'La lectura se cortó.', reintentarEn: 3 };
      }
    }
  };

  const leerPagina = async (pagina: PaginaImagen, ultimaFecha: string | null): Promise<PaginaLeida | null> => {
    for (let intento = 0; intento < REINTENTOS; intento++) {
      setVivo(v => ({ ...v, inicio: Date.now(), modelo: null, pensando: null, gastos: [] }));
      setProgreso(p => ({ ...p, estado: `Leyendo página ${pagina.numero}…` }));
      const r = await pedirLectura(pagina, ultimaFecha);
      if (r.pagina) {
        return r.pagina;
      }
      // Errores que no se arreglan esperando (llave, permiso, modelo); los del servidor (5xx) se reintentan
      if (r.estado && r.estado < 500 && !r.reintentarEn) {
        throw new Error(r.error ?? 'No se pudo leer la página.');
      }
      const espera = Math.min(90, r.reintentarEn ?? 5);
      for (let s = espera; s > 0; s--) {
        if (detener.current) {
          return null;
        }
        setProgreso(p => ({ ...p, estado: `${r.error ?? 'Sin conexión.'} Reintentando en ${s} s…` }));
        await dormir(1000);
      }
    }
    setAvisos(a => [...a, `La página ${pagina.numero} no se pudo leer después de varios intentos.`]);
    return null;
  };

  const leer = async () => {
    if (!archivo) {
      return;
    }
    detener.current = false;
    setPaso('leyendo');
    setError(null);
    const total = hasta - desde + 1;
    setProgreso({ hecho: 0, total, estado: '' });
    setVivo({ inicio: Date.now(), modelo: null, pensando: null, gastos: [], gastosAntes: 0 });
    setPaginaActual(desde);
    let ultimaFecha: string | null = null;
    let hecho = 0;
    let gastosLeidos = 0;
    // Se leen varias páginas a la vez; los resultados se agregan en el orden de las páginas
    const listas = new Map<number, { pagina: PaginaImagen; leida: PaginaLeida | null }>();
    let proxima = desde;
    let libres = A_LA_VEZ;
    const esperando: (() => void)[] = [];
    const enVuelo: Promise<void>[] = [];
    const agregar = (pagina: PaginaImagen, leida: PaginaLeida | null) => {
      hecho++;
      gastosLeidos += leida?.dias.reduce((n, d) => n + d.gastos.length, 0) ?? 0;
      setProgreso(p => ({ ...p, hecho, estado: '' }));
      setVivo({ inicio: Date.now(), modelo: null, pensando: null, gastos: [], gastosAntes: gastosLeidos });
      if (!leida) {
        return;
      }
      if (leida.tipo === 'otro' || leida.dias.length === 0) {
        setAvisos(a => [...a, `La página ${pagina.numero} no parece una libreta de gastos ni una factura.`]);
        return;
      }
      const tipo = leida.tipo;
      const nuevos: DiaEditable[] = leida.dias.map(d => ({
        clave: nuevoId(),
        tipo,
        pagina: pagina.numero,
        urlPagina: pagina.url,
        leidoCon: leida.leidoCon ?? '',
        incluir: true,
        fecha: fechaValida(d.fecha) ? d.fecha : '',
        fechaTexto: d.fecha_texto,
        proveedor: leida.proveedor ?? '',
        totalFactura: leida.total_factura,
        gastos: d.gastos.map(g => ({ id: nuevoId(), ...g })),
        cierre: tipo === 'libreta' ? d.cierre : null,
        personal: d.personal,
        cuadre: d.cuadre ?? '',
      }));
      for (const d of nuevos) {
        if (d.fecha) {
          ultimaFecha = d.fecha;
        }
      }
      // Un día que sigue en la página siguiente se junta con el anterior
      setDias((prev) => {
        const lista = [...prev];
        for (const d of nuevos) {
          const ultimo = lista.at(-1);
          if (ultimo && d.tipo === 'libreta' && ultimo.tipo === 'libreta' && d.fecha && ultimo.fecha === d.fecha) {
            lista[lista.length - 1] = {
              ...ultimo,
              gastos: [...ultimo.gastos, ...d.gastos],
              cierre: ultimo.cierre && d.cierre
                ? Object.fromEntries(CAMPOS_CIERRE.map(({ clave }) => [clave, d.cierre![clave] ?? ultimo.cierre![clave]])) as CierreLeido
                : (d.cierre ?? ultimo.cierre),
              personal: [...ultimo.personal, ...d.personal],
              cuadre: d.cuadre || ultimo.cuadre,
            };
          } else {
            lista.push(d);
          }
        }
        return lista;
      });
    };
    try {
      for await (const pagina of paginasDe(archivo, desde, hasta)) {
        // Un solo productor: al soltarse un cupo queda al menos uno libre
        if (libres === 0) {
          await new Promise<void>(r => esperando.push(r));
        }
        if (detener.current) {
          URL.revokeObjectURL(pagina.url);
          break;
        }
        libres--;
        setPaginaActual(pagina.numero);
        enVuelo.push(leerPagina(pagina, ultimaFecha).then((leida) => {
          listas.set(pagina.numero, { pagina, leida });
          while (listas.has(proxima)) {
            const r = listas.get(proxima)!;
            listas.delete(proxima);
            proxima++;
            agregar(r.pagina, r.leida);
          }
        }).finally(() => {
          libres++;
          esperando.shift()?.();
        }));
      }
      await Promise.all(enVuelo);
      setProgreso(p => ({ ...p, estado: detener.current ? 'Detenido.' : 'Listo.' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el documento.');
    }
    setPaso('revisar');
  };

  const cambiarDia = (clave: number, cambio: (d: DiaEditable) => DiaEditable) => {
    setDias(lista => lista.map(d => (d.clave === clave ? cambio(d) : d)));
  };

  const incluidos = dias.filter(d => d.incluir);
  const revisiones = new Map<number, Revision[]>();
  dias.forEach((d, i) => {
    const anterior = dias.slice(0, i).reverse().find(x => x.tipo === d.tipo && x.fecha)?.fecha ?? null;
    revisiones.set(d.clave, revisarDia(
      { fecha: d.fecha || null, gastos: d.gastos, cierre: d.cierre, cuadre: d.cuadre },
      { tipo: d.tipo, anterior: d.tipo === 'libreta' ? anterior : null, totalFactura: d.totalFactura, hoy },
    ));
  });
  const conError = incluidos.filter(d => revisiones.get(d.clave)?.some(r => r.nivel === 'error')).length;
  const totalIncluido = incluidos.reduce((s, d) => s + sumaGastos(d.gastos), 0);

  const guardar = async () => {
    if (!archivo || conError) {
      return;
    }
    setPaso('guardando');
    setError(null);
    let gastos = 0;
    let n = 0;
    let reemplazados = 0;
    for (const tipo of ['libreta', 'factura'] as const) {
      const delTipo: DiaParaGuardar[] = incluidos.filter(d => d.tipo === tipo).map(d => ({
        dia: d.fecha,
        gastos: d.gastos
          .filter(g => g.concepto.trim() && g.monto !== null)
          .map(g => ({ concepto: g.concepto.trim(), monto: g.monto!, cantidad: g.cantidad, categoria: g.categoria, proveedor: tipo === 'factura' ? d.proveedor.trim() || null : null })),
        // Un día sin totales ni personal (descanso) no guarda cierre
        cierre: (d.cierre && Object.values(d.cierre).some(v => v !== null)) || d.personal.length
          ? {
              ...(d.cierre ?? Object.fromEntries(CAMPOS_CIERRE.map(c => [c.clave, null])) as CierreLeido),
              personal: d.personal,
              // La explicación de la IA solo se guarda si al final el día sigue sin cuadrar
              notas: d.cuadre && descuadre(d) ? d.cuadre : null,
            }
          : null,
      }));
      for (let i = 0; i < delTipo.length; i += POR_LOTE) {
        const lote = delTipo.slice(i, i + POR_LOTE);
        const r = await guardarImportacionAction(restauranteId, tipo, archivo.name, hasta - desde + 1, lote);
        if (r.error) {
          setError(`${r.error} Se guardaron ${n} días antes del error.`);
          setPaso('revisar');
          return;
        }
        gastos += r.gastos ?? 0;
        n += r.dias ?? 0;
        reemplazados += r.reemplazados ?? 0;
      }
    }
    setResultado({ gastos, dias: n, reemplazados });
    setPaso('listo');
    router.refresh();
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        if (!v && (paso === 'leyendo' || paso === 'guardando')) {
          return;
        }
        setAbierto(v);
        if (!v) {
          reiniciar();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button className="gap-2">
          <FileUp className="size-4" />
          Importar libreta o factura
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Importar gastos</DialogTitle>
          <DialogDescription>
            Sube el PDF de la libreta diaria o la foto de una factura. Se leen con IA y tú revisas antes de guardar.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="flex flex-wrap items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-400">
            <XCircle className="mt-0.5 size-4 shrink-0" />
            <span className="flex-1">{error}</span>
            {paso === 'revisar' && dias.length === 0 && (
              <Button variant="outline" size="sm" onClick={reiniciar}>Volver</Button>
            )}
          </div>
        )}

        {paso === 'elegir' && (
          <div className="flex flex-col gap-4">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center hover:bg-muted">
              <FileUp className="size-8 text-muted-foreground" />
              <span className="font-medium">{archivo ? archivo.name : 'Toca para elegir un PDF o una foto'}</span>
              <span className="text-xs text-muted-foreground">El archivo se convierte en este equipo; solo se envía cada página para leerla.</span>
              <input
                type="file"
                accept="application/pdf,image/*"
                className="sr-only"
                onChange={e => void elegir(e.target.files?.[0])}
              />
            </label>
            {archivo && (
              <div className="flex flex-wrap items-end gap-3">
                {totalPaginas > 1 && (
                  <>
                    <label htmlFor="pagina-desde" className="flex flex-col gap-1 text-sm">
                      Desde la página
                      <Input id="pagina-desde" type="number" min={1} max={hasta} value={desde} onChange={e => setDesde(Math.max(1, Math.min(hasta, Number(e.target.value) || 1)))} className="w-24" />
                    </label>
                    <label htmlFor="pagina-hasta" className="flex flex-col gap-1 text-sm">
                      Hasta la página
                      <Input id="pagina-hasta" type="number" min={desde} max={totalPaginas} value={hasta} onChange={e => setHasta(Math.max(desde, Math.min(totalPaginas, Number(e.target.value) || totalPaginas)))} className="w-24" />
                    </label>
                  </>
                )}
                <Button onClick={() => void leer()} className="gap-2">
                  Leer
                  {' '}
                  {hasta - desde + 1}
                  {' '}
                  {hasta - desde + 1 === 1 ? 'página' : 'páginas'}
                </Button>
                <p className="w-full text-xs text-muted-foreground">
                  Cada página tarda unos segundos. Si importas una libreta que ya habías importado, los gastos de la libreta de esos días se reemplazan (no se duplican).
                </p>
              </div>
            )}
          </div>
        )}

        {paso === 'leyendo' && (
          <LecturaEnVivo
            hecho={progreso.hecho}
            total={progreso.total}
            numero={paginaActual}
            estado={progreso.estado}
            vivo={vivo}
            onDetener={() => (detener.current = true)}
          />
        )}

        {paso === 'listo' && resultado && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <CheckCircle2 className="size-10 text-emerald-500" />
            <p className="text-lg font-medium">
              Se guardaron
              {' '}
              {resultado.gastos}
              {' '}
              gastos de
              {' '}
              {resultado.dias}
              {' '}
              {resultado.dias === 1 ? 'día' : 'días'}
              .
            </p>
            {resultado.reemplazados > 0 && (
              <p className="text-sm text-muted-foreground">
                Esta factura ya estaba importada: se reemplazó la anterior, no quedó repetida.
              </p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={reiniciar}>Importar otro</Button>
              <Button onClick={() => {
                setAbierto(false);
                reiniciar();
              }}
              >
                Listo
              </Button>
            </div>
          </div>
        )}

        {avisos.length > 0 && paso !== 'listo' && (
          <ul className="flex flex-col gap-1 text-xs text-amber-700 dark:text-amber-400">
            {avisos.map(a => <li key={a}>{a}</li>)}
          </ul>
        )}

        {(paso === 'leyendo' || paso === 'revisar' || paso === 'guardando') && dias.length > 0 && (
          <>
            <div className="-mx-6 flex-1 overflow-y-auto px-6">
              <div className="flex flex-col gap-3">
                {dias.map(d => (
                  <TarjetaDia
                    key={d.clave}
                    dia={d}
                    revisiones={revisiones.get(d.clave) ?? []}
                    cambiar={cambio => cambiarDia(d.clave, cambio)}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <p className="text-sm">
                {incluidos.length}
                {' '}
                {incluidos.length === 1 ? 'día' : 'días'}
                {' · '}
                <span className="font-semibold tabular-nums">{formatearPesos(totalIncluido)}</span>
                {conError > 0 && (
                  <span className="ml-2 text-red-600 dark:text-red-400">
                    {conError}
                    {' '}
                    con errores por corregir o desmarcar
                  </span>
                )}
              </p>
              <Button
                onClick={() => void guardar()}
                disabled={paso !== 'revisar' || incluidos.length === 0 || conError > 0}
                className="gap-2"
              >
                {paso === 'guardando' && <Loader2 className="size-4 animate-spin" />}
                Guardar
                {' '}
                {incluidos.length}
                {' '}
                {incluidos.length === 1 ? 'día' : 'días'}
              </Button>
            </div>
          </>
        )}
        {paso === 'revisar' && dias.length === 0 && !error && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">No se encontraron gastos en el documento.</p>
            <Button variant="outline" onClick={reiniciar}>Probar con otro archivo</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TarjetaDia({
  dia,
  revisiones,
  cambiar,
}: {
  dia: DiaEditable;
  revisiones: Revision[];
  cambiar: (cambio: (d: DiaEditable) => DiaEditable) => void;
}) {
  const suma = sumaGastos(dia.gastos);
  const totalesTipo = new Map<CategoriaGasto, number>();
  for (const g of dia.gastos) {
    totalesTipo.set(g.categoria, (totalesTipo.get(g.categoria) ?? 0) + (g.monto ?? 0));
  }
  const porTipo = [...totalesTipo.entries()].sort((a, b) => b[1] - a[1]);
  const anotado = dia.tipo === 'factura' ? dia.totalFactura : dia.cierre?.gastos_anotados;
  const cambiarRenglon = (id: number, campo: Partial<Renglon>) =>
    cambiar(d => ({ ...d, gastos: d.gastos.map(g => (g.id === id ? { ...g, ...campo, dudoso: false } : g)) }));

  return (
    <div className={`rounded-lg border p-3 ${dia.incluir ? '' : 'opacity-50'}`}>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <input
          type="checkbox"
          checked={dia.incluir}
          onChange={e => cambiar(d => ({ ...d, incluir: e.target.checked }))}
          className="size-5 accent-primary"
          aria-label="Incluir este día"
        />
        <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">{dia.tipo === 'libreta' ? 'Libreta' : 'Factura'}</span>
        <Input
          type="date"
          value={dia.fecha}
          onChange={e => cambiar(d => ({ ...d, fecha: e.target.value }))}
          className="w-40"
          aria-label="Fecha"
        />
        <span className="text-xs text-muted-foreground">
          Escrito: “
          {dia.fechaTexto || '—'}
          ”
        </span>
        {dia.tipo === 'factura' && (
          <Input
            value={dia.proveedor}
            onChange={e => cambiar(d => ({ ...d, proveedor: e.target.value }))}
            placeholder="Proveedor"
            list="lista-proveedores"
            className="w-48"
          />
        )}
        <a href={dia.urlPagina} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4">
          <ImageIcon className="size-3.5" />
          Ver página
          {' '}
          {dia.pagina}
        </a>
        {dia.leidoCon && <span className="w-full text-right text-[11px] text-muted-foreground">{`Leído con ${dia.leidoCon}`}</span>}
      </div>

      {revisiones.length > 0 && (
        <ul className="mb-2 flex flex-col gap-0.5 text-xs">
          {revisiones.map(r => (
            <li key={r.texto} className={`flex items-center gap-1.5 ${r.nivel === 'error' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {r.nivel === 'error' ? <XCircle className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
              {r.texto}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1">
        {dia.gastos.map(g => (
          <div key={g.id} className="flex items-center gap-2">
            {dia.tipo === 'factura' && (
              <Input
                inputMode="decimal"
                value={g.cantidad ?? ''}
                onChange={e => cambiarRenglon(g.id, { cantidad: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) || null })}
                placeholder="Cant."
                className="w-20"
                aria-label="Cantidad"
              />
            )}
            <Input
              value={g.concepto}
              onChange={e => cambiarRenglon(g.id, { concepto: e.target.value })}
              className={`flex-1 ${g.dudoso ? 'border-amber-500 bg-amber-500/10' : ''}`}
              aria-label="Concepto"
            />
            <Input
              inputMode="numeric"
              value={g.monto === null ? '' : g.monto.toLocaleString('es-CO')}
              onChange={e => cambiarRenglon(g.id, { monto: digitos(e.target.value) })}
              className={`w-36 text-right tabular-nums ${g.monto === null ? 'border-red-500' : g.dudoso ? 'border-amber-500 bg-amber-500/10' : ''}`}
              aria-label="Valor"
            />
            <select
              value={g.categoria}
              onChange={e => cambiarRenglon(g.id, { categoria: e.target.value as CategoriaGasto })}
              className={`h-9 w-44 rounded-md border bg-transparent px-2 text-sm ${g.categoria === 'nomina' ? 'border-sky-500/60' : ''}`}
              aria-label="Tipo de gasto"
              title="Tipo de gasto"
            >
              {CATEGORIAS_GASTO.map(c => <option key={c.valor} value={c.valor}>{c.nombre}</option>)}
            </select>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => cambiar(d => ({ ...d, gastos: d.gastos.filter(x => x.id !== g.id) }))}
              aria-label="Quitar renglón"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1"
            onClick={() => cambiar(d => ({ ...d, gastos: [...d.gastos, { id: nuevoId(), concepto: '', monto: null, cantidad: null, categoria: d.tipo === 'factura' ? 'proveedor' : (d.gastos.at(-1)?.categoria ?? 'proveedor'), dudoso: false }] }))}
          >
            <Plus className="size-4" />
            Renglón
          </Button>
          <span className="text-sm tabular-nums">
            Suma
            {' '}
            <span className="font-semibold">{formatearPesos(suma)}</span>
            {typeof anotado === 'number' && (
              <span className={Math.abs(anotado - suma) >= 1 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600'}>
                {' · anotado '}
                {formatearPesos(anotado)}
              </span>
            )}
          </span>
        </div>
        {porTipo.length > 1 && (
          <p className="text-right text-xs text-muted-foreground">
            {porTipo.map(([tipo, total]) => `${nombreCategoria(tipo)} ${formatearPesos(total)}`).join(' · ')}
          </p>
        )}
      </div>

      {dia.tipo === 'libreta' && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Totales anotados y personal</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CAMPOS_CIERRE.map(({ clave, etiqueta }) => (
              <label key={clave} className="flex flex-col gap-1 text-xs">
                {etiqueta}
                <Input
                  inputMode="numeric"
                  value={dia.cierre?.[clave] == null ? '' : dia.cierre[clave]!.toLocaleString('es-CO')}
                  onChange={e => cambiar(d => ({
                    ...d,
                    cierre: { ...(d.cierre ?? Object.fromEntries(CAMPOS_CIERRE.map(c => [c.clave, null])) as CierreLeido), [clave]: digitos(e.target.value) },
                  }))}
                  className="text-right tabular-nums"
                />
              </label>
            ))}
          </div>
          {dia.personal.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {dia.personal.map(p => `${p.rol}: ${p.nombres.join(', ')}`).join(' · ')}
            </p>
          )}
        </details>
      )}
    </div>
  );
}
