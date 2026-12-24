/** Silueta del POS mientras llegan los datos (en vez de una pantalla negra). */
export function EsqueletoPOS({ mensaje }: { mensaje?: string }) {
  return (
    <div className="flex h-screen bg-background" aria-busy="true">
      <div className="flex flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-4 overflow-hidden p-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-40 animate-pulse rounded bg-muted" />
            <div className="h-8 w-48 animate-pulse rounded bg-muted" />
            {mensaje && <span className="text-sm text-muted-foreground">{mensaje}</span>}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 15 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-lg bg-muted/70" />)}
          </div>
        </div>
        <div className="flex gap-2 border-t px-4 py-2">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-14 w-24 animate-pulse rounded-lg bg-muted/70" />)}
        </div>
      </div>
      <div className="w-100 border-l p-4">
        <div className="h-8 w-32 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
