'use client';

import type { FacturacionState } from './actions';
import type { Emisor } from '@/libs/facturacion/dian/documentos';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  consultarRangosAction,
  consultarSetPruebasAction,
  enviarSetPruebasAction,
  guardarEmisorAction,
  guardarNumeracionAction,
  guardarProveedorAction,
  marcarHabilitadoAction,
  reintentarPendientesAction,
  subirCertificadoAction,
} from './actions';

const inicial: FacturacionState = {};

function Mensaje({ state }: { state: FacturacionState }) {
  if (!state.error && !state.ok) {
    return null;
  }
  return (
    <div role={state.error ? 'alert' : 'status'} className={`text-sm ${state.error ? 'text-destructive' : 'text-emerald-600'}`}>
      <p>{state.error ?? state.ok}</p>
      {state.detalle && state.detalle.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs break-all text-muted-foreground">
          {state.detalle.map(d => <li key={d}>{d}</li>)}
        </ul>
      )}
    </div>
  );
}

function Campo({ id, label, ayuda, ...props }: { id: string; label: string; ayuda?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} {...props} />
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

export function ProveedorForm({ restauranteId, proveedor, ambiente }: { restauranteId: number; proveedor: string; ambiente: string }) {
  const [state, action, pending] = useActionState(guardarProveedorAction, inicial);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="proveedor">Cómo se factura</Label>
        <Select name="proveedor" defaultValue={proveedor}>
          <SelectTrigger id="proveedor" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="dian">DIAN directo (software propio)</SelectItem>
            <SelectItem value="factus">Factus</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ambiente">Ambiente DIAN</Label>
        <Select name="ambiente" defaultValue={ambiente}>
          <SelectTrigger id="ambiente" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pruebas">Pruebas (habilitación)</SelectItem>
            <SelectItem value="produccion">Producción</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Guardar'}</Button>
      <div className="sm:col-span-3"><Mensaje state={state} /></div>
    </form>
  );
}

export function EmisorForm({ restauranteId, emisor, softwareId, testSetId, tienePin }: { restauranteId: number; emisor: Partial<Emisor>; softwareId: string; testSetId: string; tienePin: boolean }) {
  const [state, action, pending] = useActionState(guardarEmisorAction, inicial);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <Campo id="nit" label="NIT (sin dígito de verificación)" defaultValue={emisor.nit} inputMode="numeric" required />
      <Campo id="dv" label="Dígito de verificación" defaultValue={emisor.dv} inputMode="numeric" maxLength={1} ayuda="Si lo dejas vacío se calcula." />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="tipoPersona">Tipo de persona</Label>
        <Select name="tipoPersona" defaultValue={emisor.tipoPersona ?? '2'}>
          <SelectTrigger id="tipoPersona" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="2">Persona natural</SelectItem>
            <SelectItem value="1">Persona jurídica (empresa)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="tributo">Tributo del emisor</Label>
        <Select name="tributo" defaultValue={emisor.tributo ?? '04'}>
          <SelectTrigger id="tributo" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="04">INC impoconsumo</SelectItem>
            <SelectItem value="01">IVA</SelectItem>
            <SelectItem value="ZZ">No aplica</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Campo id="razonSocial" label="Razón social o nombre del titular (como en el RUT)" defaultValue={emisor.razonSocial} required />
      <Campo id="nombreComercial" label="Nombre comercial" defaultValue={emisor.nombreComercial} />
      <Campo id="responsabilidades" label="Responsabilidades fiscales (RUT casilla 53)" defaultValue={emisor.responsabilidades?.join(';')} placeholder="O-47 o R-99-PN" ayuda="Códigos separados por ; — O-13 gran contribuyente, O-15 autorretenedor, O-23 agente de retención IVA, O-47 régimen simple, R-99-PN no aplica." required />
      <Campo id="correo" label="Correo de facturación" type="email" defaultValue={emisor.correo} required />
      <Campo id="direccion" label="Dirección" defaultValue={emisor.direccion} required />
      <Campo id="telefono" label="Teléfono" defaultValue={emisor.telefono} />
      <Campo id="municipioCodigo" label="Código del municipio (DIVIPOLA)" defaultValue={emisor.municipioCodigo} placeholder="11001" inputMode="numeric" required />
      <Campo id="municipio" label="Municipio" defaultValue={emisor.municipio} placeholder="Bogotá, D.C." required />
      <Campo id="departamento" label="Departamento" defaultValue={emisor.departamento} placeholder="Bogotá" required />
      <div className="mt-2 border-t pt-3 text-sm font-medium sm:col-span-2">Software propio (portal de habilitación de la DIAN)</div>
      <Campo id="softwareId" label="Identificador del software (Software ID)" defaultValue={softwareId} />
      <Campo id="pin" label={tienePin ? 'PIN del software (guardado; escribe uno nuevo para cambiarlo)' : 'PIN del software'} type="password" autoComplete="off" />
      <Campo id="testSetId" label="TestSetId del set de pruebas" defaultValue={testSetId} />
      <div className="sm:col-span-2"><Mensaje state={state} /></div>
      <Button type="submit" disabled={pending} className="sm:col-span-2">{pending ? 'Guardando…' : 'Guardar datos del emisor'}</Button>
    </form>
  );
}

export function CertificadoForm({ restauranteId }: { restauranteId: number }) {
  const [state, action, pending] = useActionState(subirCertificadoAction, inicial);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <Campo id="certificado" label="Certificado (.p12 o .pfx)" type="file" accept=".p12,.pfx,application/x-pkcs12" required />
      <Campo id="clave" label="Contraseña del certificado" type="password" autoComplete="off" />
      <Button type="submit" disabled={pending}>{pending ? 'Subiendo…' : 'Subir certificado'}</Button>
      <p className="text-xs text-muted-foreground sm:col-span-3">Se guarda cifrado; nadie puede descargarlo desde Kuenta.</p>
      <div className="sm:col-span-3"><Mensaje state={state} /></div>
    </form>
  );
}

export function NumeracionForm({ restauranteId }: { restauranteId: number }) {
  const [state, action, pending] = useActionState(guardarNumeracionAction, inicial);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="documento">Documento</Label>
        <Select name="documento" defaultValue="factura">
          <SelectTrigger id="documento" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="factura">Factura</SelectItem>
            <SelectItem value="nota_credito">Nota crédito</SelectItem>
            <SelectItem value="nota_debito">Nota débito</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ambienteNum">Ambiente</Label>
        <Select name="ambiente" defaultValue="pruebas">
          <SelectTrigger id="ambienteNum" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pruebas">Pruebas</SelectItem>
            <SelectItem value="produccion">Producción</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Campo id="prefijo" label="Prefijo" placeholder="SETP" />
      <Campo id="resolucion" label="Número de resolución (facturas)" placeholder="18760000001" />
      <Campo id="desde" label="Desde" inputMode="numeric" placeholder="990000000" required />
      <Campo id="hasta" label="Hasta" inputMode="numeric" placeholder="995000000" required />
      <Campo id="siguiente" label="Siguiente número a usar" inputMode="numeric" ayuda="Vacío = desde. Si ya facturaste con este rango en otro sistema, pon el que sigue." />
      <Campo id="fechaDesde" label="Vigente desde" type="date" />
      <Campo id="fechaHasta" label="Vigente hasta" type="date" />
      <div className="sm:col-span-3">
        <Campo id="claveTecnica" label="Clave técnica (facturas)" placeholder="fc8eac422eba16e22ffd8c6f94b3f40a6e38162c" ayuda="En pruebas, la del set de pruebas del portal. En producción, consúltala abajo con «Rangos en la DIAN»." />
      </div>
      <div className="sm:col-span-3"><Mensaje state={state} /></div>
      <Button type="submit" disabled={pending} className="sm:col-span-3">{pending ? 'Guardando…' : 'Guardar numeración'}</Button>
    </form>
  );
}

function BotonAccion({ restauranteId, accion, texto, variant = 'outline', children }: {
  restauranteId: number;
  accion: (p: FacturacionState, f: FormData) => Promise<FacturacionState>;
  texto: string;
  variant?: 'outline' | 'default';
  children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(accion, inicial);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="restauranteId" value={restauranteId} />
      {children}
      <Button type="submit" variant={variant} disabled={pending}>{pending ? 'Un momento…' : texto}</Button>
      <Mensaje state={state} />
    </form>
  );
}

export function SetPruebas({ restauranteId, habilitado }: { restauranteId: number; habilitado: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <BotonAccion restauranteId={restauranteId} accion={enviarSetPruebasAction} texto="Enviar set de pruebas" variant="default">
        <div className="grid grid-cols-2 gap-2">
          <Campo id="facturas" label="Facturas" type="number" min={1} max={30} defaultValue={10} />
          <Campo id="notas" label="Notas crédito" type="number" min={0} max={10} defaultValue={2} />
        </div>
      </BotonAccion>
      <BotonAccion restauranteId={restauranteId} accion={consultarSetPruebasAction} texto="Consultar resultado del set" />
      <BotonAccion restauranteId={restauranteId} accion={marcarHabilitadoAction} texto={habilitado ? 'Quitar habilitación' : 'La DIAN ya me habilitó'}>
        <input type="hidden" name="habilitado" value={habilitado ? 'no' : 'si'} />
        <p className="text-xs text-muted-foreground">Márcalo cuando el portal de la DIAN muestre el software como «Habilitado».</p>
      </BotonAccion>
      <BotonAccion restauranteId={restauranteId} accion={consultarRangosAction} texto="Rangos en la DIAN">
        <p className="text-xs text-muted-foreground">Trae la resolución, el prefijo y la clave técnica que la DIAN tiene asociados a este software.</p>
      </BotonAccion>
    </div>
  );
}

export function ReintentarPendientes({ restauranteId }: { restauranteId: number }) {
  return <BotonAccion restauranteId={restauranteId} accion={reintentarPendientesAction} texto="Reintentar envíos pendientes" />;
}
